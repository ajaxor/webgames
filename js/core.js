// Pure helpers (no DOM, no storage) shared by the pages and the Node tools/tests.
export const DEFAULT_EXCLUDE = ['.git', '.github/', 'node_modules/'];
export const DESCRIPTOR_PATH = 'webgame.json';
export const META_PATH = '__wg/meta.json';
export const DEFAULT_COLOR = '#0e0f13';

/** "owner/name", a github.com URL, or ".../tree/<branch>" -> { repo, ref } or null. */
export function parseRepoInput(input) {
  let s = String(input || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  s = s.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '');
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]*))\/([A-Za-z0-9._-]+?)(?:\.git)?(?:\/tree\/(.+))?$/.exec(s);
  if (!m) return null;
  return { repo: m[1] + '/' + m[2], ref: m[3] || '' };
}

/** Stable id for an app (used in URLs and cache names). */
export function appId(repo, ref) {
  const base = repo.toLowerCase().replace('/', '--');
  return ref && ref !== 'HEAD' ? base + '--' + ref.toLowerCase().replace(/[^a-z0-9._-]+/g, '-') : base;
}

export function pathMatches(path, list) {
  return list.some(p => path === p || path.startsWith(p.endsWith('/') ? p : p + '/'));
}

/** A safe repo-relative path, or null. */
export function cleanPath(p) {
  if (typeof p !== 'string') return null;
  const s = p.trim().replace(/^(\.\/|\/)+/, '');
  if (!s || s.split('/').includes('..')) return null;
  return s;
}

const color = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim()) ? v.trim() : d);
const list = v => (Array.isArray(v) ? v.map(cleanPath).filter(Boolean) : null);

/** Turn a repo's webgame.json (or nothing) into the fully-defaulted, sanitised descriptor the launcher stores. */
export function normalizeDescriptor(raw, repo) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const name = String(repo || '').split('/').pop() || 'App';
  const title = String(r.title || r.name || name).trim().slice(0, 80) || name;
  const background = color(r.background, DEFAULT_COLOR);
  const inc = list(r.include);
  return {
    title,
    shortName: String(r.shortName || title).trim().slice(0, 30) || title,
    description: String(r.description || '').slice(0, 300),
    entry: cleanPath(r.entry) || 'index.html',
    include: inc && inc.length ? inc : null,
    exclude: list(r.exclude) || [],
    icon: cleanPath(r.icon),
    maskableIcon: cleanPath(r.maskableIcon),
    appleIcon: cleanPath(r.appleIcon),
    background,
    theme: color(r.theme, background),
    orientation: ['any', 'portrait', 'landscape'].includes(r.orientation) ? r.orientation : 'any',
    statusBar: ['default', 'black', 'black-translucent'].includes(r.statusBar) ? r.statusBar : 'black',
  };
}

/* ---- share / import encoding ---- */
export function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
/** "repo=owner/name&ref=..&k=.." (used after # in share links, after ? in an installed app's start URL). */
export function appParams({ repo, ref, token }) {
  const p = new URLSearchParams({ repo });
  if (ref) p.set('ref', ref);
  if (token) p.set('k', token);
  return p.toString();
}
export const encodeAppList = apps => b64urlEncode(JSON.stringify(apps.map(a => ({ r: a.repo, b: a.ref || '', k: a.token || '' }))));
export function decodeAppList(s) {
  try {
    const arr = JSON.parse(b64urlDecode(s));
    return Array.isArray(arr) ? arr.map(a => ({ repo: a.r, ref: a.b || '', token: a.k || '' })) : [];
  } catch { return []; }
}

/* ---- formatting ---- */
export function ago(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}
export const fmtBytes = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
