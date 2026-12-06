# Guide for coding agents: make a private repo work with the Web Games launcher

You are preparing a **private GitHub repo** (a browser game or small web app) so it can be added to the Web Games launcher and installed on a phone as its own Home Screen app. Follow this guide exactly, then run the validator at the end.

## How it works (read first)

- The launcher is a public static PWA on GitHub Pages. It holds **no app data**. A user adds `owner/repo` plus a GitHub access token in the launcher; both are stored only on that device.
- Opening the app copies the repo's files into the phone (Cache API) using the GitHub API, then runs them from `g/<id>/…` under the launcher's origin.
- **Every launch** checks the repo for changes (one tiny conditional request), downloads only the files that changed, and runs the new version. Pushing to the repo's branch is the whole deployment.
- Launch screens are provided by the launcher, not by your repo:
  - **Loading screen** with a progress bar while files are copied over (first launch and updates).
  - **Offline / failed update fallback**: if GitHub cannot be reached or rejects the token, a notice says why and offers **Continue with installed version**. The previous files are never replaced until a new download is complete.
- Your repo must not implement any of this itself. No updater, no service worker, no manifest.

## Checklist

1. **Make the app run from relative paths.** It is served at `/<launcher-path>/g/<id>/…`, not at a site root. Use `./x.js`, `css/a.css`, `fetch('data/level1.json')`. Never `/x.js` or `url(/img/a.png)`. ES modules, JSON, fonts, audio and images all work.
2. **Pick the entry file.** Default is `index.html` at the repo root. For another location set `entry` in `webgame.json`.
3. **Add `webgame.json` at the repo root** (reference below).
4. **Add icons.** A 512×512 PNG `icon` is required for a good Home Screen icon. Optional: a 512×512 `maskableIcon` (important content inside the centre 80%), a 180×180 `appleIcon`. The launcher's repo has `tools/make-icon.py` for a quick placeholder: `python3 tools/make-icon.py icon-512.png "AB" "#4ea1e8"`.
5. **Limit what is copied.** Set `include` to only what runs on the phone (e.g. `["index.html","src/","data/"]`). Tests, docs, build tooling and source art only waste phone storage. `webgame.json` and the icon files are always copied.
6. **Work offline.** Vendor libraries and fonts into the repo. Do not load anything from a CDN.
7. **Do not register a service worker or add a `<link rel=manifest>`.** The launcher serves its own worker and builds the manifest from `webgame.json`; yours would be ignored or conflict.
8. **Add a title screen that shows the build** (see the next section).
9. **Validate** (last section).

## Title screen with commit hash and time (recommended)

Build the app with a title screen (or an About/settings corner) that shows exactly which version is installed. This is how a user confirms an update arrived.

The launcher injects this into the entry HTML before any of your scripts run:

```js
window.WG_VERSION // { sha, shortSha, date, message } or null
// sha:      full commit hash the installed files came from
// shortSha: first 7 characters
// date:     commit time, ISO 8601 (e.g. "2026-12-06T10:00:00Z")
// message:  first line of the commit message
```

It is also available as JSON at `__wg/version.json`, relative to the app's root folder (for code that is not in the entry HTML).

Suggested implementation (works for any entry location):

```js
const v = window.WG_VERSION;
versionEl.textContent = v
  ? `${v.shortSha} · ${new Date(v.date).toLocaleString()}`
  : 'dev build';            // null when running outside the launcher, e.g. a local server
```

Guidelines:
- Show it on the title screen in small muted text, e.g. `Build 3f9a2c1 · Dec 6, 2026, 10:00 AM`. Optionally tap to expand `v.message`.
- Always handle `window.WG_VERSION` being `undefined` or `null` (local development, or GitHub could not report the commit).
- The time is when the commit was made, not when the phone downloaded it.
- Put game start, continue, settings and the build line on that one screen so players see it every launch.

## `webgame.json` reference

All fields are optional; defaults in brackets.

```json
{
  "title": "My Game",
  "shortName": "MyGame",
  "description": "One line shown on the app page.",
  "entry": "index.html",
  "include": ["index.html", "src/", "data/"],
  "exclude": ["src/tests/"],
  "icon": "icons/icon-512.png",
  "maskableIcon": "icons/icon-maskable-512.png",
  "appleIcon": "icons/apple-touch-icon.png",
  "background": "#10131a",
  "theme": "#10131a",
  "orientation": "any",
  "statusBar": "black"
}
```

| Field | Meaning |
|---|---|
| `title` / `shortName` | Name under the Home Screen icon (`shortName`, ≤ 12 chars looks best) and in the launcher [repo name] |
| `entry` | HTML file the app starts at [`index.html`] |
| `include` | Files or `dir/` prefixes to copy [whole repo] |
| `exclude` | Extra paths to skip. `.git`, `.github/` and `node_modules/` are always skipped [none] |
| `icon`, `maskableIcon`, `appleIcon` | Repo-relative PNG paths [launcher icon] |
| `background` / `theme` | Splash and theme colours as `#rgb`/`#rrggbb` [`#0e0f13`] |
| `orientation` | `any`, `portrait` or `landscape` [`any`] |
| `statusBar` | iOS status bar: `default`, `black`, `black-translucent` [`black`]. Prefer `black`: `black-translucent` mis-sizes the page |

Paths are relative to the repo root with no leading `/` or `..`.

## Runtime facts to design around

- **Storage is namespaced per app.** `localStorage` is transparently prefixed, so saves from different apps never collide. IndexedDB and the Cache API are *not* namespaced: prefix database names with your app name.
- **Same origin as other apps.** All apps run on the launcher's origin, so treat that origin as shared. Never put secrets in your repo files beyond what the player may see.
- **Updates replace files, not saves.** Saved data lives in the phone's storage and survives updates; version your save format.
- **Wrapper apps.** An app may be a tiny shell page that frames a live server (`include` just that page). The launcher then only supplies the icon, full screen and updates for the shell. The server must be https and allow framing.
- **Size.** GitHub's tree listing is capped; very large repos fail with "too large to list". Use `include`.
- **Branch.** The launcher follows the branch the user entered when adding the repo (default branch if blank).

## Access token (tell the user, do not do this for them)

Create a **fine-grained personal access token** at GitHub → Settings → Developer settings → Personal access tokens: *Repository access* → only this repo; *Permissions* → **Contents: Read-only**. Paste it in the launcher with the repo. Anyone holding the token can read that repo, so share links (which embed it) should only go to trusted people.

## Validate before you finish

Clone the public launcher repo next to your project and run its validator against the private repo:

```sh
git clone https://github.com/<launcher-owner>/<launcher-repo> /tmp/webgames
node /tmp/webgames/tools/validate-app.mjs /path/to/private-repo
```

Fix every `ERROR`. Read each `warning` and fix it unless there is a reason not to. It checks `webgame.json`, that the entry and icons exist, root-absolute URLs, service-worker registration, CDN use, total size, and whether anything reads `WG_VERSION`.

To test the game itself, serve the repo folder (`python3 -m http.server`) and open it in a phone-sized browser window; relative-path mistakes show up immediately.

Then commit and push to the branch the launcher will follow. Tell the user to open the launcher, tap **+ Add**, enter `owner/repo` and the token, and install the app from its page.
