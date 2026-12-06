// Service worker for the launcher.
//  1. Caches the launcher shell so it opens offline.
//  2. Serves each downloaded app's files at  g/<id>/<path>  from the Cache API (filled by js/sync.js), injecting a per-app
//     localStorage namespace, the app's commit info (window.WG_VERSION) and its own PWA manifest/icon into its HTML.
//  3. Generates manifest/<id>.webmanifest from the app's cached webgame.json, so every app installs as its own app.
// (encPath/fileKey duplicate js/sync.js: a classic worker cannot import ES modules in every browser.)
const CACHE = 'webgames-shell-v13';
const SHELL = [
  './', 'index.html', 'app.html', 'play.html', 'css/base.css',
  'js/core.js', 'js/store.js', 'js/sync.js', 'js/pwa.js', 'js/ui.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
const SCOPE = self.registration.scope;
const META_PATH = '__wg/meta.json';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('webgames-shell-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const abs = p => new URL(p, SCOPE).href;
const fileUrl = (id, path) => abs('g/' + encodeURIComponent(id) + '/' + encPath(path));
const json = (o, status = 200, type = 'application/json') => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': type } });

async function readMeta(id) {
  const hit = await (await caches.open('wg-game-' + id)).match(fileUrl(id, META_PATH));
  return hit ? hit.json() : null;
}

/* ---- manifests ---- */
async function launcherManifest(i) {
  const r = (await caches.match(abs('manifest.webmanifest'))) || (await fetch(abs('manifest.webmanifest')));
  const m = await r.json();
  m.id = abs('./'); m.scope = SCOPE;
  m.start_url = i ? abs('./?i=' + encodeURIComponent(i)) : abs('./'); // an installed launcher gets the app list from its start URL
  m.icons = m.icons.map(x => ({ ...x, src: abs(x.src) }));
  return json(m, 200, 'application/manifest+json');
}

async function appManifest(id, q) {
  if (id === '_launcher') return launcherManifest(q.get('i'));
  const meta = await readMeta(id);
  const d = (meta && meta.descriptor) || {};
  const repo = q.get('repo') || (meta && meta.repo);
  if (!repo) return json({}, 404);
  const ref = q.get('ref') || (meta && meta.ref) || '';
  const start = new URLSearchParams({ repo });
  if (ref) start.set('ref', ref);
  if (q.get('k')) start.set('k', q.get('k')); // handed to the installed app on its first launch (see play.html)
  const icon = d.icon ? fileUrl(id, d.icon) : abs('icons/icon-512.png');
  const name = d.title || repo.split('/')[1];
  return json({
    id: abs('play.html?app=' + encodeURIComponent(id)),
    name, short_name: d.shortName || name, description: d.description || '',
    start_url: abs('play.html?' + start), scope: SCOPE, display: 'standalone',
    orientation: d.orientation || 'any',
    background_color: d.background || '#0e0f13', theme_color: d.theme || d.background || '#0e0f13',
    icons: [
      { src: icon, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: d.maskableIcon ? fileUrl(id, d.maskableIcon) : icon, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, 200, 'application/manifest+json');
}

/* ---- HTML rewriting for app pages ---- */
function storageShim(id) {
  return '<script>(function(){try{var P=' + JSON.stringify('wg:' + id + ':') + ',real=window.localStorage;' +
    'function mk(){var api={getItem:function(k){return real.getItem(P+k)},setItem:function(k,v){real.setItem(P+k,String(v))},' +
    'removeItem:function(k){real.removeItem(P+k)},clear:function(){for(var i=real.length-1;i>=0;i--){var k=real.key(i);if(k&&k.indexOf(P)===0)real.removeItem(k)}},' +
    'key:function(n){var a=[];for(var i=0;i<real.length;i++){var k=real.key(i);if(k&&k.indexOf(P)===0)a.push(k.slice(P.length))}return a[n]===undefined?null:a[n]}};' +
    'return new Proxy(api,{get:function(t,p){if(p==="length"){var n=0;for(var i=0;i<real.length;i++){var k=real.key(i);if(k&&k.indexOf(P)===0)n++}return n}' +
    'if(p in t)return t[p];if(typeof p==="string")return t.getItem(p)===null?undefined:t.getItem(p)},' +
    'set:function(t,p,v){t.setItem(p,v);return true},deleteProperty:function(t,p){t.removeItem(p);return true},' +
    'has:function(t,p){return p in t||t.getItem(p)!==null},' +
    'ownKeys:function(t){var a=[],n=t.length;for(var i=0;i<n;i++)a.push(t.key(i));return a},' +
    'getOwnPropertyDescriptor:function(t,p){if(typeof p==="string"&&t.getItem(p)!==null)return{value:t.getItem(p),writable:true,enumerable:true,configurable:true}}})}' +
    'var s=mk();Object.defineProperty(window,"localStorage",{configurable:true,get:function(){return s}})}catch(e){}})();</' + 'script>';
}

// window.WG_VERSION = { sha, shortSha, date (ISO commit time), message } of the commit the installed files came from, or null.
const versionOf = meta => {
  const c = meta && meta.commit;
  return c ? { sha: c.sha, shortSha: c.sha.slice(0, 7), date: c.date, message: c.message || '' } : null;
};
const versionShim = meta => '<script>window.WG_VERSION=' + JSON.stringify(versionOf(meta)).replace(/</g, '\\u003c') + ';</' + 'script>';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function pwaTags(id, d) {
  const icon = abs(d.appleIcon ? 'g/' + encodeURIComponent(id) + '/' + encPath(d.appleIcon) : d.icon ? 'g/' + encodeURIComponent(id) + '/' + encPath(d.icon) : 'icons/icon-512.png');
  return '<link rel="manifest" href="' + abs('manifest/' + encodeURIComponent(id) + '.webmanifest') + '">' +
    '<link rel="apple-touch-icon" href="' + icon + '">' +
    '<meta name="apple-mobile-web-app-title" content="' + esc(d.shortName || d.title) + '">' +
    // Opaque status bar: with black-translucent iOS draws the page under the bar but sizes it as if it started below.
    '<meta name="apple-mobile-web-app-status-bar-style" content="' + esc(d.statusBar || 'black') + '">';
}

function rewriteHtml(html, id, meta, isEntry) {
  const d = meta && meta.descriptor;
  if (d && isEntry) {
    html = html
      .replace(/<link\b[^>]*\brel=["']?(?:manifest|apple-touch-icon(?:-precomposed)?)["']?[^>]*>/gi, '')
      .replace(/<meta\b[^>]*\bname=["']apple-mobile-web-app-(?:title|status-bar-style)["'][^>]*>/gi, '');
  }
  const inject = storageShim(id) + versionShim(meta) + (d && isEntry ? pwaTags(id, d) : '');
  let m;
  if ((m = /<head[^>]*>/i.exec(html)) || (m = /<html[^>]*>/i.exec(html)) || (m = /<!doctype[^>]*>/i.exec(html))) {
    const at = m.index + m[0].length;
    return html.slice(0, at) + inject + html.slice(at);
  }
  return inject + html;
}

async function serveApp(id, rawPath) {
  const cache = await caches.open('wg-game-' + id);
  let path;
  try { path = decodeURIComponent(rawPath); } catch { path = rawPath; }
  const meta = await readMeta(id);
  const entry = meta && meta.entry;
  if (path === '__wg/version.json') return json(versionOf(meta)); // same data as window.WG_VERSION, for non-HTML consumers
  if (path === '') path = entry || 'index.html';
  else if (path.endsWith('/')) path += 'index.html';
  if (path.startsWith('__wg/')) return new Response('Not found', { status: 404 });

  const hit = await cache.match(fileUrl(id, path));
  if (!hit) return new Response('Not found in the downloaded app files: ' + path, { status: 404, headers: { 'Content-Type': 'text/plain' } });
  if (!(hit.headers.get('Content-Type') || '').startsWith('text/html')) return hit;
  return new Response(rewriteHtml(await hit.text(), id, meta, path === entry), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

/* ---- routing ---- */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return; // never touch api.github.com
  const rel = url.pathname.slice(new URL(SCOPE).pathname.length);

  let m = /^manifest\/([^/]+)\.webmanifest$/.exec(rel);
  if (m) { e.respondWith(appManifest(decodeURIComponent(m[1]), url.searchParams)); return; }
  m = /^g\/([^/]+)\/(.*)$/.exec(rel);
  if (m) { e.respondWith(serveApp(decodeURIComponent(m[1]), m[2])); return; }

  // Stale-while-revalidate for the launcher shell. Pages are keyed without their query/hash, which can hold tokens.
  const key = req.mode === 'navigate' ? url.origin + url.pathname : req;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    const net = fetch(req).then(r => { if (r.ok) cache.put(key, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Offline', { status: 503 });
  })());
});
