# Tech debt

- `sw.js` duplicates `encPath`/`fileKey` from `js/sync.js`; a classic service worker cannot import ES modules in every browser. Fix: bundle or `importScripts` a UMD build of the shared bits.
- Apps run on the launcher's origin, so any app's code can read the other apps' tokens from `localStorage` (the per-app `localStorage` shim only hides them from honest code). Fix: encrypt tokens with a per-device key, or serve each app from its own origin.
- Share links and installed-app start URLs carry the token in the URL. The hash form never reaches the server, but the installed-app start URL must be a query string. Fix: a one-time exchange code instead of the raw token.
- `app.html` and `index.html` carry inline page scripts; moving them to `js/pages/*.js` would let them be unit-tested.
- Old `games.json` catalogs and `play.html?game=` home-screen icons are no longer supported; there is no automatic migration.
- No automated check that `x-safari-https://` and Add to Home Screen behave on a real iOS device; the e2e test only covers Chromium.
