# Web Games launcher

A public, static PWA for installing apps and games that live in **private GitHub repos**. Nothing about your apps or tokens is in this repo: the list of repos and their access tokens are saved only on each device.

## Host your own copy

Fork or copy this repo, then GitHub → Settings → Pages → deploy from `main` / root. Open `https://<user>.github.io/<repo>/` on your phone.

## Use it

1. Open the launcher → **+ Add** → enter `owner/repo` (or paste its github.com link), an optional branch, and a GitHub access token. The settings persist on the device.
2. Tap the repo to open its page. There you can:
   - **Install** it on your Home Screen (iOS: open in Safari → Share → Add to Home Screen; Android/desktop: Install app).
   - **Copy share link**: opening it on another device adds the repo and token to that device's launcher.
3. Add the launcher itself to your Home Screen too; the installed launcher starts with your list.

The token should be a fine-grained, **Contents: read-only** token limited to the repo(s) you add. A share link contains the token, so only send it to people who may read the repo.

## What happens when you launch an installed app

- First launch: a loading screen copies the repo's files onto the phone.
- Every later launch: one small request checks for a newer commit; changed files are downloaded behind a progress bar and the new version starts.
- No connection, rate limit or bad token: the screen says what failed and offers **Continue with installed version**. Files are never replaced until a full update has arrived, so the installed copy always works offline.

## Setting up a private repo

Give your coding agent [`docs/private-repo-guide.md`](docs/private-repo-guide.md) (the launcher's **Copy a prompt…** button copies a ready-made instruction). It adds a `webgame.json`, icons and a title screen showing the commit hash and time, then validates the repo with `tools/validate-app.mjs`.

## How apps are served

- Files are read through the GitHub API and kept in the Cache API (one cache per app). `sw.js` serves them at `g/<id>/<path>`, so relative imports and `fetch`es work offline.
- `sw.js` rewrites the entry HTML to namespace `localStorage` per app, expose `window.WG_VERSION` (commit hash, time, message), and use the manifest, icon and title from the repo's `webgame.json`.
- An app's own service worker and manifest are ignored.
- All apps share the launcher's origin. Only add repos you trust.

## Development

No build step. Tests: `node --test tests/*.test.mjs` and `python3 tests/e2e.py` (Playwright + Chromium). Bump `CACHE` in `sw.js` when the shell changes. See [`AGENTS.md`](AGENTS.md) and [`tech-debt.md`](tech-debt.md).
