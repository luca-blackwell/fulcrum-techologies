# Fulcrum Technologies website

Static one-page site, no build step. Everything served lives in `public/`: `index.html` is the page, `style.css` the styles, `img/` the logo, photo and glass artwork.

## Deploy

Cloudflare Workers Builds deploys this repo with `wrangler.jsonc`, which serves `public/` as static assets. Every push to `main` redeploys.

`public/_redirects` sends the old `/about` and `/work` URLs to the matching sections of the home page.

## Adding a finished project

Copy one `<article class="project">` block inside `#work`, swap the mock for a screenshot (`<img>` inside `.shot`), and change the tag from "In progress".

## Live demo server

`src/worker.js` serves the static site and one API route, `/api/room/:id`, a WebSocket backed by a Durable Object (`Room`) that holds one live demo session. It lets a visitor's phone and desktop share the demo. Sessions delete themselves after 24 hours. Run it locally with `npx wrangler dev`.

## Sentinel demo

`public/sentinel/` is a second, standalone demo: a security and emergency operations center for a fictional coastal county. Vanilla JS modules, three.js vendored in `js/vendor/` (no CDN, CSP-safe), no build step. `data/elev.bin` is 512×512 Int16 elevation (decimetres) from public terrain tiles. `js/engine.js` re-runs the whole scenario from the action log, so every decision changes what follows; `fusion.js` (Kalman filter + Hungarian assignment), `tdoa.js` (radio multilateration), `sat.js` (Kepler + J2 orbits), `fire.js` + `ensemble.js`/`ensemble-worker.js` (fire model, 100-run ensemble on a Web Worker), `evac.js` (point-queue traffic model), `net.js` and `analysis.js` hold the computation. `story.js` is the guided chapter story. `public/_headers` allows `worker-src 'self'` for `/sentinel/*` only. Add `?debug` to the URL to expose `window.__sentinel` for tests.
