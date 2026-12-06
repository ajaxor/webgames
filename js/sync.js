// Copies an app's files from its (private) GitHub repo into the Cache API (one cache per app).
// sw.js serves them back at  g/<id>/<path>, so multi-file apps (ES modules, JSON, fonts...) just work offline.
import { DEFAULT_EXCLUDE, DESCRIPTOR_PATH, META_PATH, normalizeDescriptor, pathMatches } from './core.js';

const API = 'https://api.github.com/repos/';
export const cacheName = id => 'wg-game-' + id;
const stageName = id => 'wg-stage-' + id;
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const root = () => new URL('./', location.href).href;
export const fileKey = (id, path) => new URL('g/' + encodeURIComponent(id) + '/' + encPath(path), root()).href;
export const appFileUrl = (id, path) => 'g/' + encodeURIComponent(id) + '/' + encPath(path);

export async function getMeta(id) {
  try {
    const r = await (await caches.open(cacheName(id))).match(fileKey(id, META_PATH));
    return r ? await r.json() : null;
  } catch { return null; }
}
export const removeAppData = async id => { await caches.delete(cacheName(id)); await caches.delete(stageName(id)); };
export function persistStorage() {
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
}

const MIME = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
  wasm: 'application/wasm', glb: 'model/gltf-binary', map: 'application/json',
};
const mimeOf = p => MIME[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

function ghHeaders(app, accept, extra) {
  const h = { Accept: accept, ...extra };
  if (app.token) h.Authorization = 'Bearer ' + app.token;
  return h;
}
function httpError(status, res, app) {
  let msg;
  if (status === 401) msg = 'GitHub rejected the access token (expired or mistyped).';
  else if (status === 403 || status === 429) {
    const reset = res && +res.headers.get('x-ratelimit-reset');
    if (res && res.headers.get('x-ratelimit-remaining') === '0' && reset) {
      msg = 'GitHub rate limit reached' + (app.token ? '' : ' (without a token GitHub allows only 60 requests an hour)') +
        '. It resets at ' + new Date(reset * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.';
    } else msg = 'GitHub refused the request (rate limit, or the token lacks access).';
  } else if (status === 404) msg = app.token
    ? 'Not found. Check the repo name and branch, and that the token can read it (a fine-grained token needs Contents: read on that repo).'
    : 'Not found. Private repos need an access token.';
  else msg = 'GitHub returned HTTP ' + status + '.';
  const e = new Error(msg); e.status = status; return e;
}

async function pool(items, n, fn) {
  let i = 0, stop = false;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !stop) {
      const k = i++;
      try { await fn(items[k], k); } catch (e) { stop = true; throw e; }
    }
  }));
}

async function fetchBlob(app, sha) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${API}${app.repo}/git/blobs/${sha}`, { headers: ghHeaders(app, 'application/vnd.github.raw+json'), cache: 'no-store' });
      if (!r.ok) throw httpError(r.status, r, app);
      return await r.arrayBuffer();
    } catch (e) {
      if (e.status) throw e;
      last = e;
    }
  }
  throw new Error('Network error while downloading (' + (last && last.message) + ').');
}

/** Latest commit of the ref: { sha, date, message }. Best effort: never fails a sync. */
async function fetchCommit(app) {
  try {
    const r = await fetch(`${API}${app.repo}/commits/${encodeURIComponent(app.ref || 'HEAD')}`, { headers: ghHeaders(app, 'application/vnd.github+json'), cache: 'no-store' });
    if (!r.ok) return null;
    const c = await r.json();
    return { sha: c.sha, date: (c.commit.committer || c.commit.author || {}).date || '', message: String(c.commit.message || '').split('\n')[0].slice(0, 120) };
  } catch { return null; }
}

/** Quick access check used when adding an app. Throws a readable error. */
export async function probeApp(app) {
  let r;
  try { r = await fetch(`${API}${app.repo}/commits/${encodeURIComponent(app.ref || 'HEAD')}`, { headers: ghHeaders(app, 'application/vnd.github+json'), cache: 'no-store' }); }
  catch { throw new Error('Could not reach GitHub. Check your connection.'); }
  if (!r.ok) throw httpError(r.status, r, app);
}

/**
 * Bring an app's cached files up to date with its repo. app = { id, repo, ref, token }.
 * Resolves { status: 'updated' | 'unchanged' | 'offline', meta }.
 *  - onProgress(done, total)   while files download
 *  - checkTimeoutMs            give up on the "has anything changed?" request after this long (reported as 'offline')
 * The change check is conditional (ETag), so an unchanged app costs one tiny request. New files are downloaded fully
 * (staged by git SHA) before the live cache is touched, so a failed update leaves the installed version intact.
 */
export async function syncApp(app, { force = false, onProgress, checkTimeoutMs } = {}) {
  const meta = await getMeta(app.id);
  const headers = ghHeaders(app, 'application/vnd.github+json');
  if (meta && meta.etag && !force) headers['If-None-Match'] = meta.etag;

  let r;
  try {
    const signal = checkTimeoutMs && AbortSignal.timeout ? AbortSignal.timeout(checkTimeoutMs) : undefined;
    r = await fetch(`${API}${app.repo}/git/trees/${encodeURIComponent(app.ref || 'HEAD')}?recursive=1`, { headers, cache: 'no-store', signal });
  } catch {
    if (meta) return { status: 'offline', meta };
    throw new Error('You appear to be offline and this app has not been downloaded yet.');
  }
  if (r.status === 304 && meta) return { status: 'unchanged', meta };
  if (!r.ok) throw httpError(r.status, r, app);

  const etag = r.headers.get('ETag') || '';
  const data = await r.json();
  if (data.truncated) throw new Error('That repo is too large to list. Narrow it with "include" in webgame.json.');
  const blobs = Object.fromEntries(data.tree.filter(e => e.type === 'blob').map(e => [e.path, e]));

  // The repo describes itself in webgame.json (optional).
  let raw = null;
  const dEntry = blobs[DESCRIPTOR_PATH];
  if (dEntry) {
    if (meta && meta.files && meta.files[DESCRIPTOR_PATH] === dEntry.sha && meta.descriptor) raw = meta.descriptor;
    else {
      try { raw = JSON.parse(new TextDecoder().decode(await fetchBlob(app, dEntry.sha))); }
      catch (e) { if (e.status) throw e; throw new Error('webgame.json is not valid JSON.'); }
    }
  }
  const d = normalizeDescriptor(raw, app.repo);

  const include = d.include;
  const exclude = DEFAULT_EXCLUDE.concat(d.exclude);
  const must = [DESCRIPTOR_PATH, d.icon, d.maskableIcon, d.appleIcon].filter(Boolean);
  const want = {};
  let bytes = 0;
  for (const [path, e] of Object.entries(blobs)) {
    const forced = must.includes(path);
    if (!forced && ((include && !pathMatches(path, include)) || pathMatches(path, exclude))) continue;
    want[path] = e.sha; bytes += e.size || 0;
  }
  if (!want[d.entry]) throw new Error(`"${d.entry}" was not found in ${app.repo}. Check "entry" / "include" in webgame.json.`);

  const commit = (await fetchCommit(app)) || (meta && meta.commit) || null;
  const have = (meta && meta.files) || {};
  const toFetch = Object.keys(want).filter(p => force || have[p] !== want[p]);
  const toDelete = Object.keys(have).filter(p => !(p in want));

  const cache = await caches.open(cacheName(app.id));
  const next = { id: app.id, repo: app.repo, ref: app.ref, etag, files: want, count: Object.keys(want).length, bytes, entry: d.entry, descriptor: d, commit, fetchedAt: Date.now() };
  const putMeta = () => cache.put(fileKey(app.id, META_PATH), new Response(JSON.stringify(next), { headers: { 'Content-Type': 'application/json' } }));

  if (!toFetch.length && !toDelete.length) { await putMeta(); return { status: 'unchanged', meta: next }; }

  const stage = await caches.open(stageName(app.id));
  const skey = sha => new URL('stage/' + sha, root()).href;
  const missing = [];
  for (const p of toFetch) if (!(await stage.match(skey(want[p])))) missing.push(p);

  if (!app.token && missing.length > 40) {
    const e = new Error(`This app needs ${missing.length} downloads, but without an access token GitHub allows only 60 requests an hour. Add a token to continue.`);
    e.status = 401; throw e;
  }

  let done = toFetch.length - missing.length;
  let failed = false;
  if (onProgress) onProgress(done, toFetch.length);
  try {
    await pool(missing, 8, async path => {
      const sha = want[path];
      await stage.put(skey(sha), new Response(await fetchBlob(app, sha)));
      done++;
      if (onProgress && !failed) onProgress(done, toFetch.length);
    });
  } catch (e) { failed = true; throw e; }

  for (const path of toFetch) {
    const buf = await (await stage.match(skey(want[path]))).arrayBuffer();
    await cache.put(fileKey(app.id, path), new Response(buf, { headers: { 'Content-Type': mimeOf(path) } }));
  }
  for (const path of toDelete) await cache.delete(fileKey(app.id, path));
  await putMeta();
  await caches.delete(stageName(app.id));
  persistStorage();
  return { status: 'updated', meta: next };
}
