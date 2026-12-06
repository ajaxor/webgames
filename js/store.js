// The list of added apps, kept in localStorage: [{ id, repo, ref, token, addedAt }].
import { appId, parseRepoInput, decodeAppList } from './core.js';

const KEY = 'wg_apps';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const write = apps => { try { localStorage.setItem(KEY, JSON.stringify(apps)); } catch {} };

export const listApps = () => read();
export const getApp = id => read().find(a => a.id === id) || null;
// Most recently saved token, to pre-fill the add form. Falls back to the token an older launcher kept (wg_token).
export const lastToken = () => {
  const t = (read().filter(a => a.token).pop() || {}).token;
  if (t) return t;
  try { return localStorage.getItem('wg_token') || ''; } catch { return ''; }
};

/** Add or update an app. An empty token never overwrites a saved one. */
export function saveApp({ repo, ref = '', token = '' }) {
  const apps = read();
  const id = appId(repo, ref);
  const old = apps.find(a => a.id === id);
  const app = { id, repo, ref, token: token.trim() || (old && old.token) || '', addedAt: (old && old.addedAt) || Date.now() };
  write(old ? apps.map(a => (a.id === id ? app : a)) : apps.concat(app));
  return app;
}
export const removeApp = id => write(read().filter(a => a.id !== id));

/**
 * Pick up apps handed over in the address: a share link (#repo=..&ref=..&k=..), an installed app's start URL
 * (?repo=..&k=..) or an installed launcher's start URL (?i=<list>). Saves them, removes the secrets from the address
 * and returns the saved apps.
 */
export function importFromLocation() {
  const found = [];
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  const take = p => {
    const parsed = parseRepoInput(p.get('repo'));
    if (parsed) found.push(saveApp({ repo: parsed.repo, ref: p.get('ref') || parsed.ref, token: p.get('k') || '' }));
  };
  take(h); take(q);
  if (q.get('i')) for (const a of decodeAppList(q.get('i'))) {
    const parsed = parseRepoInput(a.repo);
    if (parsed) found.push(saveApp({ repo: parsed.repo, ref: a.ref || parsed.ref, token: a.token }));
  }
  if (found.length || q.has('i')) {
    for (const k of ['repo', 'ref', 'k', 'i']) q.delete(k);
    if (found.length === 1 && !q.get('app')) q.set('app', found[0].id);
    try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '')); } catch {}
  }
  return found;
}
