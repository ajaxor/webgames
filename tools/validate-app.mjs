#!/usr/bin/env node
// Checks that a repo folder is ready for the Web Games launcher:  node tools/validate-app.mjs <path-to-private-repo>
import fs from 'node:fs';
import path from 'node:path';
import { normalizeDescriptor, DESCRIPTOR_PATH, DEFAULT_EXCLUDE, pathMatches } from '../js/core.js';

const dir = path.resolve(process.argv[2] || '.');
const errors = [], warnings = [];
const exists = p => fs.existsSync(path.join(dir, p));

let raw = null;
if (exists(DESCRIPTOR_PATH)) {
  try { raw = JSON.parse(fs.readFileSync(path.join(dir, DESCRIPTOR_PATH), 'utf8')); }
  catch (e) { errors.push(`${DESCRIPTOR_PATH} is not valid JSON: ${e.message}`); }
} else warnings.push(`No ${DESCRIPTOR_PATH}: the app will get the repo name as its title, the default icon and the whole repo as its files.`);

const d = normalizeDescriptor(raw, path.basename(dir));
if (!exists(d.entry)) errors.push(`entry "${d.entry}" does not exist.`);
for (const k of ['icon', 'maskableIcon', 'appleIcon']) if (d[k] && !exists(d[k])) errors.push(`${k} "${d[k]}" does not exist.`);
if (!d.icon) warnings.push('No "icon": the app will use the launcher icon on the Home Screen. Add a 512x512 PNG.');
if (raw && raw.background == null) warnings.push('No "background" colour: the loading screen and splash use the default dark colour.');

// Files the launcher would copy, and what runs from them.
const files = [];
(function walk(rel) {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const p = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!pathMatches(p + '/x', DEFAULT_EXCLUDE.concat(d.exclude))) walk(p); }
    else if (!pathMatches(p, DEFAULT_EXCLUDE.concat(d.exclude)) && (!d.include || pathMatches(p, d.include))) files.push(p);
  }
})('');
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
console.log(`${files.length} files, ${(bytes / 1048576).toFixed(2)} MB will be copied to the phone.`);
if (bytes > 50 * 1048576) warnings.push('Over 50 MB: narrow "include" so tests, docs and source art are not copied.');

for (const f of files.filter(f => /\.(html?|js|mjs|css)$/i.test(f))) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/\b(?:src|href)=["']\/(?!\/)/i.test(text) || /url\(\s*["']?\/(?!\/)/i.test(text)) errors.push(`${f}: root-absolute URL ("/...") breaks when served from a subfolder. Use relative paths.`);
  if (/serviceWorker\s*\.\s*register/.test(text)) errors.push(`${f}: registers its own service worker. The launcher owns caching; remove it.`);
  if (/<link[^>]+rel=["']manifest["']/i.test(text)) warnings.push(`${f}: has its own manifest link. The launcher replaces it with one built from webgame.json.`);
  if (/https?:\/\/(?:cdn|unpkg|fonts)\./i.test(text)) warnings.push(`${f}: loads files from a CDN, which will fail offline. Vendor them into the repo.`);
}
if (d.entry && files.includes(d.entry) && !/WG_VERSION/.test(files.map(f => (/\.(html?|js|mjs)$/i.test(f) ? fs.readFileSync(path.join(dir, f), 'utf8') : '')).join('\n')))
  warnings.push('Nothing reads window.WG_VERSION: consider a title screen showing the commit hash and time (see the guide).');

for (const w of warnings) console.log('warning: ' + w);
for (const e of errors) console.log('ERROR:   ' + e);
console.log(errors.length ? `\n${errors.length} problem(s) to fix.` : '\nReady for the launcher.');
process.exit(errors.length ? 1 : 0);
