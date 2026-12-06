// syncApp against a fake GitHub API and an in-memory Cache API.
import test from 'node:test';
import assert from 'node:assert/strict';

const stores = new Map();
globalThis.location = { href: 'https://u.github.io/webgames/play.html' };

globalThis.caches = {
  async open(n) {
    if (!stores.has(n)) stores.set(n, new Map());
    const s = stores.get(n);
    return { async match(k) { const r = s.get(k); return r ? r.clone() : undefined; }, async put(k, r) { s.set(k, r.clone()); }, async delete(k) { return s.delete(k); } };
  },
  async delete(n) { return stores.delete(n); },
};

let repoFiles, commitSha, calls, offline;
const sha = s => 'sha' + [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
globalThis.fetch = async (url, opts = {}) => {
  calls.push(url);
  if (offline) throw new TypeError('network');
  const h = opts.headers || {};
  if (h.Authorization !== 'Bearer tok') return new Response('{}', { status: 404 });
  if (url.includes('/git/trees/')) {
    const etag = 'W/"' + commitSha + '"';
    if (h['If-None-Match'] === etag) return new Response(null, { status: 304 });
    const tree = Object.entries(repoFiles).map(([path, c]) => ({ path, type: 'blob', sha: sha(c), size: c.length }));
    return new Response(JSON.stringify({ tree, truncated: false }), { headers: { ETag: etag } });
  }
  if (url.includes('/git/blobs/')) {
    const want = url.split('/').pop();
    const c = Object.values(repoFiles).find(v => sha(v) === want);
    return new Response(c);
  }
  if (url.includes('/commits/')) return new Response(JSON.stringify({ sha: commitSha, commit: { committer: { date: '2026-12-06T10:00:00Z' }, message: 'Fix things\n\nbody' } }));
  throw new Error('unexpected ' + url);
};
const { syncApp, getMeta, fileKey } = await import('../js/sync.js');
const app = { id: 'me--game', repo: 'me/game', ref: '', token: 'tok' };
const reset = () => { calls = []; };

test('first sync copies files, reads webgame.json and records the commit', async () => {
  repoFiles = { 'webgame.json': JSON.stringify({ title: 'Game', include: ['src/', 'index.html'], icon: 'art/icon.png' }), 'index.html': '<html>', 'src/a.js': 'a', 'art/icon.png': 'png', 'tests/t.js': 't' };
  commitSha = 'c1'; reset();
  const progress = [];
  const r = await syncApp(app, { onProgress: (d, t) => progress.push([d, t]) });
  assert.equal(r.status, 'updated');
  assert.deepEqual(Object.keys(r.meta.files).sort(), ['art/icon.png', 'index.html', 'src/a.js', 'webgame.json']);
  assert.equal(r.meta.descriptor.title, 'Game');
  assert.equal(r.meta.commit.sha, 'c1'); assert.equal(r.meta.commit.message, 'Fix things');
  assert.deepEqual(progress.at(-1), [4, 4]);
  assert.equal(await (await (await caches.open('wg-game-me--game')).match(fileKey(app.id, 'src/a.js'))).text(), 'a');
});
test('unchanged repo costs one request', async () => {
  reset();
  const r = await syncApp(app);
  assert.equal(r.status, 'unchanged'); assert.equal(calls.length, 1);
});
test('changed file downloads only that file', async () => {
  repoFiles['src/a.js'] = 'a2'; commitSha = 'c2'; reset();
  const r = await syncApp(app);
  assert.equal(r.status, 'updated');
  assert.equal(calls.filter(u => u.includes('/git/blobs/')).length, 1);
  assert.equal(r.meta.commit.sha, 'c2');
});
test('offline with an installed copy reports offline and keeps the files', async () => {
  offline = true;
  const r = await syncApp(app, { checkTimeoutMs: 100 });
  assert.equal(r.status, 'offline'); assert.equal(r.meta.commit.sha, 'c2');
  offline = false;
});
test('offline on first run throws', async () => {
  offline = true;
  await assert.rejects(syncApp({ ...app, id: 'x', repo: 'me/x' }), /offline/);
  offline = false;
});
test('bad token gives a readable error and leaves the installed copy', async () => {
  await assert.rejects(syncApp({ ...app, token: 'wrong' }, { force: true }), /Not found/);
  assert.equal((await getMeta(app.id)).commit.sha, 'c2');
});
test('missing entry is reported', async () => {
  repoFiles = { 'webgame.json': JSON.stringify({ entry: 'main.html' }), 'index.html': 'x' }; commitSha = 'c3';
  await assert.rejects(syncApp({ ...app, id: 'y', repo: 'me/y' }), /main\.html/);
});
