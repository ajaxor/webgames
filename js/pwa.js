import { appParams, encodeAppList } from './core.js';
import { appFileUrl } from './sync.js';

export function registerSW() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).catch(() => null);
}
export const isStandalone = () =>
  (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

const here = p => new URL(p, location.href).href;

/** Manifest that makes an app installable as its own Home Screen app; the start URL carries the token to the new install. */
export const appManifestHref = app => 'manifest/' + encodeURIComponent(app.id) + '.webmanifest?' + appParams(app);
/** Manifest for the launcher itself; the start URL carries the app list (an installed iOS app has its own storage). */
export const launcherManifestHref = apps => apps.length ? 'manifest/_launcher.webmanifest?i=' + encodeURIComponent(encodeAppList(apps)) : 'manifest.webmanifest';
export const playHref = app => 'play.html?app=' + encodeURIComponent(app.id);
/** A link that adds the app (with its token) on another device. */
export const shareLink = app => here('./') + '#' + appParams(app);

export function setManifest(href) {
  let l = document.querySelector('link[rel=manifest]');
  if (!l) { l = document.createElement('link'); l.rel = 'manifest'; document.head.appendChild(l); }
  l.href = href;
}

/** Make the current page look like the app (title, icon, colours) so "Add to Home Screen" saves the right thing. */
export function applyAppMeta(app, meta) {
  const d = meta && meta.descriptor;
  if (!d) return;
  document.title = d.title;
  const add = (tag, attrs) => { const el = document.createElement(tag); Object.assign(el, attrs); document.head.appendChild(el); return el; };
  document.querySelectorAll('link[rel=icon],link[rel=apple-touch-icon]').forEach(n => n.remove());
  const icon = d.icon ? appFileUrl(app.id, d.icon) : 'icons/icon-512.png';
  add('link', { rel: 'icon', href: icon });
  add('link', { rel: 'apple-touch-icon', href: d.appleIcon ? appFileUrl(app.id, d.appleIcon) : icon });
  let t = document.querySelector('meta[name=apple-mobile-web-app-title]');
  if (!t) { t = add('meta', {}); t.name = 'apple-mobile-web-app-title'; }
  t.content = d.shortName;
  const c = document.querySelector('meta[name=theme-color]'); if (c) c.content = d.theme;
  const sb = document.querySelector('meta[name=apple-mobile-web-app-status-bar-style]'); if (sb) sb.content = d.statusBar;
  document.body.style.background = d.background;
}

/** GitHub URL of this launcher's own (public) repo, guessed from a github.io address. */
export function sourceRepoUrl() {
  const m = /^([^.]+)\.github\.io$/.exec(location.hostname), seg = location.pathname.split('/')[1];
  return m && seg ? `https://github.com/${m[1]}/${seg}` : null;
}
