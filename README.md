# Fulcrum Technologies website

Static one-page site, no build step. Everything served lives in `public/`: `index.html` is the page, `style.css` the styles, `img/` the logo, photo and glass artwork.

## Deploy

Cloudflare Workers Builds deploys this repo with `wrangler.jsonc`, which serves `public/` as static assets. Every push to `main` redeploys.

`public/_redirects` sends the old `/about` and `/work` URLs to the matching sections of the home page.

## Adding a finished project

Copy one `<article class="project">` block inside `#work`, swap the mock for a screenshot (`<img>` inside `.shot`), and change the tag from "In progress".

## Live demo server

`src/worker.js` serves the static site and one API route, `/api/room/:id`, a WebSocket backed by a Durable Object (`Room`) that holds one live demo session. It lets a visitor's phone and desktop share the demo. Sessions delete themselves after 24 hours. Run it locally with `npx wrangler dev`.

## The guide

`public/guide/` is the character who explains the demos. She is the same everywhere: six steps, one box with subtitles, a light that points at the screen and an "Under the hood" tab. Each demo adds only a `guide/script.json` (what she says) and a stage object (what happens meanwhile, see the comment at the top of `guide.js`; Corva's is in `demo/js/app.js`).

Her voice is recorded in advance with [Kokoro](https://github.com/hexgrad/kokoro) (Apache 2.0). After changing a line in `script.json`, run `tools/guide-voice/record.py`; only the changed lines are recorded again, and the tests fail if you forget. Add `?voices` to the URL for a menu to compare voices, and `?debug` to expose `window.__guide`.

## Sentinel demo

`public/sentinel/` is a second, standalone demo: a security and emergency operations center for a fictional coastal county. Vanilla JS modules, three.js vendored in `js/vendor/` (no CDN, CSP-safe), no build step. `data/elev.bin` is 512×512 Int16 elevation (decimetres) from public terrain tiles. `js/engine.js` re-runs the whole scenario from the action log, so every decision changes what follows; `fusion.js` (Kalman filter + Hungarian assignment), `tdoa.js` (radio multilateration), `sat.js` (Kepler + J2 orbits), `fire.js` + `ensemble.js`/`ensemble-worker.js` (fire model, 100-run ensemble on a Web Worker), `evac.js` (point-queue traffic model), `net.js` and `analysis.js` hold the computation. `story.js` is the guided chapter story. `public/_headers` allows `worker-src 'self'` for `/sentinel/*` only. Add `?debug` to the URL to expose `window.__sentinel` for tests.

`map.js` picks a graphics tier from the device and GPU name, then adapts the pixel ratio to measured frame times; add `?q=1`, `?q=2` or `?q=3` to force a tier when testing.

## Lineshaft demo

`public/lineshaft/` is a third demo: a pump factory you can break. Vanilla JS modules, no build step; it uses the three.js copy in `public/sentinel/js/vendor/`. `js/session.js` is the week as a list of acts (what broke, what was picked): pure, so the server can replay it. `js/engine.js` simulates the factory (machines, people, lots, calendar), `planner.js` searches for the cheapest plan and computes a lower bound, `plan-pool.js` + `plan-worker.js` run one option per Web Worker, `trace.js` does recalls, `policy.js` is the approval gate and `ledger.js` the signed log. `audit.js` checks any plan against the factory's rules. `scene.js` draws the floor from `(plan, time)`. Models and the floor texture are built in code; `bake()` merges whatever never moves. `own.js` loads a visitor's own orders: `csv.js` reads the rows (any column names, European numbers, title and total rows), `xlsx.js` opens Excel files, and the week is fitted so it starts on time with little slack. Those orders never leave the browser. `events.js` defines everything that can happen (`clean()` checks it, `happen()` applies it, `describe()` words it). `read.js` turns a written message into such an event, `inbox.js` writes the week's messages, `messages.js` shows them and `notes.js` drafts the replies after a decision. New modules the first screen needs also get a `modulepreload` line in `index.html`. The screens in the menu (`p-*.js`) are loaded when they are opened, and their slow sums go through `bench.js` to `bench-worker.js`: `quote.js` (dates for a new order), `whatif.js` (a copy of the factory with changes), `service.js` (when to repair) and `lists.js` (moving jobs by hand, odds, safer plans). `health.js` holds the wear, the readings and the forecast; the forecast must only ever use the readings. `numbers.js` adds up machine time and explains waits, `export.js` writes the CSV and calendar files. `orders.js` holds the order book and the starting plan; if you change orders, routes or run times, search for a new `PRIO`.

On screen, `state.js` holds what is showing, `cards.js`, `sheet.js` and `panels.js` draw the interface, `risk.js` finds the weak spots, `storm.js` runs the worst week, `story.js` + `tour.js` are the tour, and `main.js` ties them together.

Signing on a phone: `js/desk.js` holds the rules (replay the week, compare the price, check signatures) and `src/approvals.js` runs them in a Durable Object at `/api/lineshaft/:id`. `approve/` is the phone page. Orders a visitor loads themselves are never sent, so those can only be signed on the same device. To try it locally run `npx wrangler dev`.

Run `node --test "test/**/*.test.mjs"` after any change; GitHub runs it on every pull request. Add `?debug` to expose `window.__lineshaft`, `?skip` to skip the opening card and `?q=1`, `2` or `3` to force a graphics tier.

## How it's built pages

`public/demo/how-its-built/`, `public/sentinel/how-its-built/` and `public/lineshaft/how-its-built/` explain each demo in plain words and engineering detail. They share `public/build.css` and `public/js/build.js`. Each has a `lab.js` module that imports the demo's real code (`guard.js`, `fusion.js`, `fire.js`, `engine.js`, …) and runs it on visitor input. No inline scripts, so they keep the strict CSP.
