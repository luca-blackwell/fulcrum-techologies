# Fulcrum Technologies website

Static one-page site, no build step. Everything served lives in `public/`: `index.html` is the page, `style.css` the styles, `img/` the logo, photo and glass artwork.

## Deploy

Cloudflare Workers Builds deploys this repo with `wrangler.jsonc`, which serves `public/` as static assets. Every push to `main` redeploys.

`public/_redirects` sends the old `/about` and `/work` URLs to the matching sections of the home page.

## Adding a finished project

Copy one `<article class="demo">` block inside `#work` and change the picture, the tag, the text and the links.

The Corva card's moving picture is made from the real app by `tools/previews/corva.cjs`, then `save.py`. Run both again when its Leads or Receptionist page changes.

## Visitor numbers

The site counts daily totals and nothing about the visitor: no cookie, no id. `public/js/tally.js` sends "Corva was opened" to `/api/count`, and `src/counts.js` adds one to today's total in a Durable Object (`Counter`). `public/js/kinds.js` lists everything that may be counted; a new demo goes there too. `/numbers/` shows the totals to whoever has the private link, which its button emails to `CONTACT_TO` and nowhere else. If you count or store anything new, `public/privacy/` has to say so.

## Live demo server

`src/worker.js` serves the static site and one API route, `/api/room/:id`, a WebSocket backed by a Durable Object (`Room`) that holds one live demo session. It lets a visitor's phone and desktop share the demo. Sessions delete themselves after 24 hours. `/api/live` answers 204 when sessions work at that address. Corva shows its "On your phone" button only then, so preview addresses don't have it. Run it locally with `npx wrangler dev`.

## The guide

`public/guide/` is the character who explains the demos. She is the same everywhere: six steps (Sentinel has six of its own), one box with subtitles, a fine line around what she talks about and an "Under the hood" tab. Each demo adds only a `guide/script.json` (what she says) and a stage object (what happens meanwhile, see the comment at the top of `guide.js`). The stages are in `demo/js/app.js`, `sentinel/js/main.js`, `lineshaft/js/story.js` and `atlas/js/guide.js`.

While she talks, the page can't be clicked, except its top bar (`header.top`): links leave, buttons end the guide and then do their work.

Her name is Sophie. Her picture is a still, `public/guide/sophie-glass.webp`.

Her voice is recorded in advance with [Kokoro](https://github.com/hexgrad/kokoro) (Apache 2.0). After changing a line in `script.json`, run `tools/guide-voice/record.py`; only the changed lines are recorded again, and the tests fail if you forget. Add `?debug` to the URL to expose `window.__guide`.

## Corva demo

`public/corva/` is one made-up company, Corva Facilities, with its office, workshop, field app and client portal. `js/company.js` holds its services, parts and customers, `js/data.js` the seed and the change log, `js/guard.js` the rules every change must pass (the server imports the same file), and `js/seed-more.js` the calls, leads, posts and bills it starts with.

- `js/ai/`: the assistants. `brain.js` answers calls and chats, `talks.js` holds the example conversations visitors watch (nobody types to an assistant in Corva, on purpose: there is no language model behind it), `kb.js` is what it may quote, `evals.js` the practice conversations it must pass, `team.js` the limits (`propose()` runs an action or stops it for a person), `predict.js` the forecasts, `reader.js` the supplier bills. Pages start with `p-` and load when opened.
- `js/shop/`: Lineshaft inside Corva. `engine.js` simulates the workshop week and searches for plans, `w-shop.js` is the trained planner.
- `js/sales/`: company search, emails, posts, promos and the sales video. The companies and data providers are made up and nothing is sent.
- `js/ai/deal.js`: the negotiator (particle filter over hidden suppliers, then a search over ways to continue). `p-buy.js` is its page. `TUNE` was chosen on practice seeds 50000 and up; tests use other seeds.
- `js/map/`: the live map. `net.js` holds the streets and shortest paths, `plan.js` the route planner, `clock.js` says where every van is at any minute, `scene.js` draws it, `p-map.js` is the page, `mini.js` the small map in the client portal. `map/*.gz` and `js/map/today.js`, `drives.js`, `js/places.js` are made by `tools/corva-map/`: `fetch.py` (Overture Maps), `build.py`, `places.py`, then `node tools/corva-map/day.mjs`, which plans the fixed day. Today's jobs in the seed come from the same day. The streets are from OpenStreetMap (ODbL), so keep the credit on the map. The ground is real aerial photos from the USGS (public domain), put together by `tools/corva-map/aerial.py`; phones get a smaller one.
- `js/climate/`: the building monitor, one hotel floor with a temperature and wifi speed per room. `model.js` is the heat model, the planted fault (one stuck valve on the roof), the search for the cause (Bayes; it only sees which rooms are warm) and the booking, `unit.js` shows the air conditioner and draws its air, `p-climate.js` is the page. `/corva/#monitor` opens it directly.
- `photos/`, `film/` and `shop/`: the pictures. Nothing in Corva is drawn by hand any more, because drawings never look real. They were made with Z-Image-Turbo (Apache 2.0, run on an ordinary computer), and the rain and sparks in the film are the photo's own, moved. No real person, place or brand is in them, and the page says they are made with AI. `tools/corva-film/`: `photo.py` makes a photo from a sentence, `move.py` moves the rain and sparks inside a photo, `clip.py` lets a video model (FastWan 2.2) move a photo, not used because it made the hotel look like a game, `map-clip.cjs` films the live map, `floor.py` puts the machine photos on the workshop's floor. `prompts.json` has the sentences. Describe a photo that was really taken (place, light, lens, wear, dirt) and never name camera tools, the model puts them in the picture.
- `voice/`: recorded voices, made with `tools/corva-voice/record.py`.

The models run in the browser and never call an AI service. `tools/corva-models/` trains them: make the data with the `.mjs` files, then run the `train_` files (PyTorch, and Node for the workshop). They write the `w-*.js` files. The photo reader is different: `train_photo.py` learns from folders of pictures (label = the file name up to the first dash) and writes `js/ai/photo.bin`, which `js/ai/vision.js` runs. After training, put its score on the page How it's built; a test compares them. Run `node --test "test/corva/*.test.mjs"` after changing any of this.

## Sentinel demo

`public/sentinel/` is a film of about two and a half minutes for a made-up power company. It opens on the live Earth (real storm warnings, hot spots, clouds and satellites), dives to one site, and plays one fixed night there to show how each technology works. It makes no decisions. Visitors watch, they don't choose anything: Sophie tells the story, the map shows it, and a card beside it shows how each part works (picture, live numbers, some code, how it is trained). Vanilla JS modules, three.js vendored in `js/vendor/` (no CDN, CSP-safe), no build step.

- `js/main.js` plays the night along `guide/script.json`; `js/engine.js` works out the whole night in advance, always the same.
- The live part: `src/world.js` serves `/api/world` and `/api/world/clouds` (free public sources, cached, last good copy kept for a week). `js/read.js` turns the answers into a few numbers, `js/live.js` checks them against `js/sites.js`, and `js/globe.js` draws the Earth in one shader. `data/earth/` has the pictures, the outlines of the 8,400 warning areas (`areas.json`) and `saved.json`, a copy for when a source is down. Its age is always shown.
- The drone that follows the person: `js/drone.js` is one simulation (yard, walk, steering, laser), `js/flightview.js` draws it as a night camera and a laser map, `js/charts.js` as charts. It is a film, not flight software: the drone only films, keeps its distance and never leaves the site.
- `js/screens.js` switches between the globe, the dive, the map and the two camera screens. `js/outcome.js` works out which power line the fire reaches first.
- `js/how.js` holds the cards. The code on a card is the real function (`fn.toString()`), so it can't drift from what runs. `js/tex.js` turns a small part of LaTeX into MathML. `how-its-built/` shows the same cards with the longer math and code from `deep.js`.
- The computation: `physics.js` (radar, satellite heat, roads, power flow, fingerprints), `fusion.js` (Kalman filter and Hungarian assignment), `tdoa.js` (radio timing), `sat.js` (orbits), `fire.js` (Rothermel 1972 and minimum travel time), `ensemble.js` + `ensemble-worker.js` (100 forecasts on a Web Worker), `evac.js` (traffic, and the eight AI-written evacuation programs), `net.js` (radio over the hills), `intruder.js` (walking score), `faces.js` (a real head or a photo) and `helpers.js` (rotor sound, smoke, camera choice, weakest way in).
- The other models are small files of their own: `bus.js` (event time ordering), `doppler.js` (range, speed, CFAR, angle), `pixels.js` (NOAA's night fire test, Dozier), `watch.js` (evidence over time), `geo.js` (pixel to map), `correct.js` (particle filter on the forecast), `survey.js` (mapping flight and mission file), `hover.js` (Kalman filter for late GPS), `follow.js` (camera motor) and `merkle.js` (log proofs). `test/sentinel/models.test.mjs` checks what Sophie says about them.
- Sophie's film is about two and a half minutes: what each part does, how it is built and the outcome, in easy words. The card beside the map is for developers: some code and how the network is trained, no equations. So it has no "Under the hood" tab (`hood: false`).
- Three big trained networks read pictures: `eye.js` runs them on its own WebAssembly engine (`data/eye.wasm`, built from `tools/sentinel-models/engine/eye.c`), `vision-worker.js` keeps that off the page, and `vision.js` turns the answers into drones, smoke and faces. They learned from real thermal video, real watchtower pictures and computer-made people. The film shows answers they gave once (`data/answers.json`, made by `tools/sentinel-models/answers.mjs`; run it again after changing a network or its pictures), so a phone stays cool. On the page How it works they really run.
- Three small ones: `flicker.js` (drone or bird, from a radar echo), `sky.js` (a new fire in real GOES-18 pictures), `windread.js` (the wind, from the shape of the fire, plus the AI's fix for a stuck sensor and its test). `nn.js` is the small engine that runs them. `tools/sentinel-models/` says how each was trained.
- The two people (`js/people.js`, `data/walkers.bin`) are realistic bodies from Microsoft Rocketbox with movements recorded from real people (CMU, 100STYLE). `tools/sentinel-people/`: `fetch.sh`, then `build.py`. Both the map and the night camera use them, and the feet follow the distance walked. The head on the card "a person or a photo" is made by `tools/sentinel-models/face/turn.py` with LivePortrait: eyes first, a blink, soft start and stop. Don't draw people or faces by hand, it never looks real.
- The 3D map is lit like a film shot at night. `js/ground.js` draws real aerial photos (USGS) on the real hills in moonlight, the sea, the haze and the sky, `js/plant.js` the made-up power plant, the pylons and the drones, `js/blaze.js` the flames and the smoke, and `js/post.js` adds the glow of bright things and develops the picture. `M.aim()` in `map.js` moves the camera. The shadows are worked out beforehand (`tools/sentinel-ground/`: `fetch.py`, then `build.py`), so a weak laptop only looks them up. The ground is about 4 MB, about 1.6 MB on phones.
- `data/elev.bin` is 512×512 Int16 elevation (decimeters) from public terrain tiles.

`public/_headers` allows `worker-src 'self'` and `'wasm-unsafe-eval'` for `/sentinel/*`. Add `?debug` to the URL to expose `window.__sentinel` for tests.

`map.js` picks a graphics tier from the device and GPU name. Behind the loading screen it draws every scene once and measures how sharp the picture can be (`rehearse`). Later changes wait for the next cut (`settle`). To keep the film smooth: anything that moves reads `frameAt(t)`, which blends between two moments, and nothing is made anew for every picture (`dline` reuses its lines); add `?q=1`, `?q=2` or `?q=3` to force a tier when testing.

## Hidden demos

Lineshaft and Atlas are off the site since December 24, 2026, but nothing was deleted. `HIDDEN` in `src/address.js` sends their pages to the homepage. To bring one back: take it out of `HIDDEN`, put its card back on the homepage, its pages in `sitemap.xml` and, under `run_worker_first` in `wrangler.jsonc`, keep the lines for its pages.

## Atlas demo

`public/atlas/` is another demo: a visitor puts a 40,000-seat stadium anywhere in central Atlanta, Denver or Chicago and sees what one game night does to the city: buildings that have to go, how fans travel, traffic hour by hour, who loses the most time, five fixes, the best of 100 or more places, and every single car around the stadium. `/atlas/report/#<code>` is the same night as a report to print or download. The report page is `noindex`. Streets, buildings, train stations, car parks and hospitals are real; traffic is simulated.

Engine (`engine/`, Rust, no dependencies, compiled to `public/atlas/engine.wasm`):

- `evening.rs` is the game night, and every invented number sits at its top. `roads.rs` settles traffic. `street.rs` drives single cars through the lights around the stadium. `places.rs` reads stations, car parks, hospitals, lights and water. `wasm.rs` is what the page calls. `bytes.rs` checks every map file.
- After a change, rebuild and reseal, or the browser and the tests will refuse the file:
  `cd engine && cargo build --release --lib --target wasm32-unknown-unknown && cp target/wasm32-unknown-unknown/release/atlas_engine.wasm ../public/atlas/engine.wasm && node ../tools/atlas/seal.mjs`
- If answers change on purpose, update `public/atlas/js/receipts.js` with the values the failing test prints.
- `cargo run --release --example calibrate -- ../public/atlas/data/<city> /tmp/atlas-data/<city>/counts.bin <rush>` changes who drives where until the streets carry the official counts, and writes `check.json` with the roads it was never shown. It also learns street speeds and adds short local trips. Run it once more on a copy of the folder with `streets` at the end for `streets.json`, the harder test that hides whole streets; both start from a fresh `roads.bin`.
- `cargo run --release --example study -- ../public/atlas/data/<city>` works out ordinary Friday traffic and saves `evening.bin` (under a minute). Needed after changing `roads.bin`, `roads.rs` or `EVERYDAY`.
- Real numbers anchor it, each with a test: official traffic counts (US DOT, HPMS 2024), how much longer the evening rush takes than empty roads in each city (TomTom), and 20 to 30% of fans reach the real stadium by train (its owner, via the AJC).

Page (`public/atlas/js/`): `main.js` starts everything, `story.js` tells the story, `say.js` puts words on screen, `city.js` draws the city and moves the camera, `layers.js` draws what goes on top, `engine.js` shares work between a few copies of `worker.js`, which run the engine through `core.js`. `facts.js` turns answers into streets, neighborhoods, dollars and carbon, for the story and the report. `/atlas/#stadium-841--4393` puts the stadium at those metres; `-s70` after it means 70,000 seats, `-f3` adds up fixes `-c845` closes a road and `-t90` is 90% of the usual traffic (`code.js`). `denver-…` and `chicago-…` are the other cities (`cities.js`).

- Tests: `cd engine && cargo test --release`, and `node --test tools/atlas/test/*.test.mjs`. Both run on GitHub for every change to Atlas.
- `tools/atlas/` rebuilds a city: `fetch.py` and `counts.py` download, then `build_city.py`, `build_places.py` and `build_roads.py`, then `calibrate` and `study` above, then `seal.mjs`. All take a data folder and a city from `cities.py`. To add a city, add it there and in `public/atlas/js/cities.js`, and only keep it if `check.json` explains at least 70% (a test checks).
- `src/atlas.js` serves `/api/atlas/weather` (National Weather Service, no key) and `/api/atlas/traffic` (TomTom). Live traffic stays off until a free TomTom key is saved in Cloudflare as the secret `TOMTOM_KEY`; never put the key in this repository. `js/live.js` asks for both.
- `?q=1..3` forces a graphics tier. `?debug` exposes `window.__atlas` and stops the clock so tests can step it.

`public/atlas/data/` is derived from [Overture Maps](https://overturemaps.org) and [OpenStreetMap](https://www.openstreetmap.org/copyright) and is available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

## Lineshaft demo

`public/lineshaft/` is a third demo: a pump factory you can break. Vanilla JS modules, no build step; it uses the three.js copy in `public/sentinel/js/vendor/`. `js/session.js` is the week as a list of acts (what broke, what was picked): pure, so the server can replay it. `js/engine.js` simulates the factory (machines, people, lots, calendar), `planner.js` searches for the cheapest plan and computes a lower bound, `plan-pool.js` + `plan-worker.js` run one option per Web Worker, `trace.js` does recalls, `policy.js` is the approval gate and `ledger.js` the signed log. `audit.js` checks any plan against the factory's rules. `scene.js` draws the floor from `(plan, time)`. Models and the floor texture are built in code; `bake()` merges whatever never moves. `own.js` loads a visitor's own orders: `csv.js` reads the rows (any column names, European numbers, title and total rows), `xlsx.js` opens Excel files, and the week is fitted so it starts on time with little slack. Those orders never leave the browser. `events.js` defines everything that can happen (`clean()` checks it, `happen()` applies it, `describe()` words it). `read.js` turns a written message into such an event, `inbox.js` writes the week's messages, `messages.js` shows them and `notes.js` drafts the replies after a decision. New modules the first screen needs also get a `modulepreload` line in `index.html`. The screens in the menu (`p-*.js`) are loaded when they are opened, and their slow sums go through `bench.js` to `bench-worker.js`: `quote.js` (dates for a new order), `whatif.js` (a copy of the factory with changes), `service.js` (when to repair) and `lists.js` (moving jobs by hand, odds, safer plans). `health.js` holds the wear, the readings and the forecast; the forecast must only ever use the readings. `numbers.js` adds up machine time and explains waits, `export.js` writes the CSV and calendar files. `orders.js` holds the order book and the starting plan; if you change orders, routes or run times, search for a new `PRIO`.

On screen, `state.js` holds what is showing, `cards.js`, `sheet.js` and `panels.js` draw the interface, `risk.js` finds the weak spots, `storm.js` runs the worst week, `story.js` is what the floor does while the guide talks, and `main.js` ties them together.

Signing on a phone: `js/desk.js` holds the rules (replay the week, compare the price, check signatures) and `src/approvals.js` runs them in a Durable Object at `/api/lineshaft/:id`. `approve/` is the phone page. Orders a visitor loads themselves are never sent, so those can only be signed on the same device. To try it locally run `npx wrangler dev`.

Run `node --test "test/**/*.test.mjs"` after any change; GitHub runs it on every pull request. Add `?debug` to expose `window.__lineshaft`, `?skip` to skip the opening card and `?q=1`, `2` or `3` to force a graphics tier.

## How it's built pages

`public/corva/how-its-built/`, `public/sentinel/how-its-built/`, `public/lineshaft/how-its-built/` and `public/atlas/how-its-built/` explain each demo in plain words and engineering detail. They share `public/build.css` and `public/js/build.js`. Each has a `lab.js` module that imports the demo's real code (`guard.js`, `fusion.js`, `fire.js`, `engine.js`, …) and runs it on visitor input. No inline scripts, so they keep the strict CSP.
