# Agent instructions

## If you are preparing a private repo for this launcher
Read and follow [`docs/private-repo-guide.md`](docs/private-repo-guide.md). It covers `webgame.json`, icons, relative paths, the title screen that shows the commit hash and time (`window.WG_VERSION`), and the validator.

## If you are changing the launcher itself
- It is a static site with no build step, served from GitHub Pages. Keep it dependency-free.
- The launcher is generic and public: never commit tokens, repo names, titles or anything specific to one person. All of that lives on the user's device or in their private repos.
- Layout: `index.html` (list + add), `app.html` (install / share / manage), `play.html` (launch: loading screen, update, offline fallback), `sw.js`, `js/core.js` (pure helpers), `js/store.js` (saved repos), `js/sync.js` (GitHub → Cache API), `js/pwa.js`, `js/ui.js`, `css/base.css`.
- Bump `CACHE` in `sw.js` and add new shell files to `SHELL` whenever the shell changes.
- Tests: `node --test tests/*.test.mjs` and `python3 tests/e2e.py` (needs Playwright + Chromium). Run both before pushing.
- Push to `main` directly. Record architecture or code problems you notice in `tech-debt.md`.
