// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRepoInput, appId, normalizeDescriptor, pathMatches, encodeAppList, decodeAppList, appParams } from '../js/core.js';

test('parseRepoInput', () => {
  assert.deepEqual(parseRepoInput('me/game'), { repo: 'me/game', ref: '' });
  assert.deepEqual(parseRepoInput('https://github.com/me/game.git'), { repo: 'me/game', ref: '' });
  assert.deepEqual(parseRepoInput('github.com/me/my.game/tree/dev/x'), { repo: 'me/my.game', ref: 'dev/x' });
  assert.equal(parseRepoInput('nonsense'), null);
  assert.equal(parseRepoInput(''), null);
});
test('appId', () => {
  assert.equal(appId('Me/Game', ''), 'me--game');
  assert.equal(appId('me/game', 'feature/x'), 'me--game--feature-x');
  assert.equal(appId('me/game', 'HEAD'), 'me--game');
});
test('normalizeDescriptor defaults and sanitising', () => {
  const d = normalizeDescriptor(null, 'me/game');
  assert.equal(d.title, 'game'); assert.equal(d.entry, 'index.html'); assert.equal(d.include, null); assert.equal(d.theme, '#0e0f13');
  const e = normalizeDescriptor({ title: 'T', entry: '../etc', icon: '/icons/a.png', background: 'red', orientation: 'sideways', include: ['a/', '../b'] }, 'me/game');
  assert.equal(e.entry, 'index.html'); assert.equal(e.icon, 'icons/a.png'); assert.equal(e.background, '#0e0f13');
  assert.equal(e.orientation, 'any'); assert.deepEqual(e.include, ['a/']);
});
test('pathMatches', () => {
  assert.ok(pathMatches('src/a.js', ['src/'])); assert.ok(pathMatches('index.html', ['index.html'])); assert.ok(!pathMatches('srcx/a.js', ['src/']));
});
test('app list round trip', () => {
  const apps = [{ repo: 'me/a', ref: '', token: 'tok_1' }, { repo: 'me/b', ref: 'dev', token: '' }];
  assert.deepEqual(decodeAppList(encodeAppList(apps)), apps);
  assert.deepEqual(decodeAppList('%%%'), []);
  assert.equal(new URLSearchParams(appParams(apps[0])).get('k'), 'tok_1');
});
