// The story: you put a stadium somewhere and watch one Friday night. One thing on screen at a time.
import { CITIES, HOME } from './cities.js';
import { readCode, writeCode } from './code.js';
import { forecast, traffic } from './live.js';
import { SEATS, SIZE } from './core.js';
import { FIXES, MPH, clock, dollars, far, hours, miles, minutes, num, pairs, payers, plans, roadAt, round, rush, slowest, slowness, streetOf, total, trip, withFixes } from './facts.js';

const START = { x: 2150, y: -3500, dist: 3700, pitch: 0.46, az: -0.3 };
const NIGHTS = 12; // other versions of the same night
const FAST = 3; // single cars move this many times faster than life
const FINALISTS = 5; // places checked hour by hour after the quick search
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
/** What to say in each hour of a game that starts at 7:30. A later one moves it all by an hour. */
const EVENING = [
  [1, 'The first fans drive in. Red roads get busier.'],
  [2, 'Everyone arrives at once.'],
  [3, 'Kickoff is at 7:30.'],
  [4, 'The game is on. The roads calm down.'],
  [6, 'The game is over. Everyone leaves at once.'],
  [7, 'The last cars go home.'],
];
const both = ([a, b]) => `${a} and ${b}`;
const upper = (s) => s[0].toUpperCase() + s.slice(1);
/** How big to draw a stadium with this many seats. */
const bulk = (seats = SEATS) => Math.sqrt(seats / SEATS);

export class Story {
  busy = true;
  untouched = true;
  #run = 0; // goes up when the visitor starts something new, so the old scene stops
  #found = new Map(); // finished searches over the whole city, by kind of game
  #last = null; // the result before this one
  game = {}; // crowd and kickoff, kept from place to place

  constructor({ where, city, say, engine, map, roads, transit, names, wait }) {
    Object.assign(this, { where, city, say, engine, roads, names, wait });
    this.home = where === HOME ? {} : { city: where };
    this.game = this.home;
    this.stops = transit.stations;
    this.corners = pairs(map.corners);
    this.spots = pairs(map.spots);
    this.zones = pairs(map.zones);
    [this.stations, this.parks, this.hospitals] = map.places.map(pairs);
    this.homes = this.#homes();
  }

  /** How many buildings stand nearest to each street corner. */
  #homes() {
    const cell = 400, grid = new Map(), key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    this.corners.forEach((p, i) => { const k = key(...p); grid.set(k, [...(grid.get(k) || []), i]); });
    const count = new Uint32Array(this.corners.length), c = this.city.centres;
    for (let i = 0; i < c.length; i += 2) {
      let best = -1, bd = 900;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of grid.get(key(c[i] + dx * cell, c[i + 1] + dy * cell)) || []) {
        const d = far(this.corners[j], [c[i], c[i + 1]]);
        if (d < bd) { bd = d; best = j; }
      }
      if (best >= 0) count[best]++;
    }
    return count;
  }

  #fly(to, ms) { this.city.fly(to, calm ? 1 : ms); }

  /** Wait, and say whether this scene is still the one on screen. */
  async #still(run, ms) { await this.wait(ms); return run === this.#run; }

  #clear() {
    const c = this.city;
    c.shift.show(null);
    c.heat.show(null);
    c.marks.show(null);
    c.streams.show(null);
    c.rails.show(false);
    c.ghost.show(null);
    c.cars.show(null);
    c.runTo = 1;
    c.dimTo = 0;
    c.drift = false;
    c.canvas.classList.remove('pick');
    this.say.labels([]);
    this.say.buttons();
  }

  /** Waiting for the visitor to choose a place. */
  ask(first = true) {
    this.#run++;
    this.closing = null;
    this.#clear();
    this.city.build(null);
    this.busy = false;
    this.lastTouch = this.city.now;
    this.city.canvas.classList.add('pick');
    this.city.drift = !calm;
    if (!first) {
      this.#fly(START, 1500);
      this.say.tell(`${touch ? 'Tap' : 'Click'} a new place.`, 'The same game, the same night.');
    }
    this.say.buttons([['Pick a place for me', () => this.play(this.#somewhere())]], first ? Object.entries(CITIES).filter(([k]) => k !== this.where).map(([, c]) => [c.name, () => { location.hash = c.code; }]) : [], first ? `or ${touch ? 'tap' : 'click'} anywhere on the map` : '');
  }

  /** A place that is comfortably on screen. */
  #somewhere() {
    const ok = this.spots.filter((p) => { const [x, y, front] = this.city.screen(p); return front && x > innerWidth * 0.2 && x < innerWidth * 0.8 && y > innerHeight * 0.36 && y < innerHeight * 0.75; });
    const from = ok.length ? ok : this.spots;
    return from[crypto.getRandomValues(new Uint32Array(1))[0] % from.length];
  }

  /** The see-through stadium follows the pointer, held to places where it fits. */
  async hover(p) {
    if (this.busy || this.asking) return;
    this.asking = true;
    const at = p && await this.engine.snap(p).catch(() => null);
    this.asking = false;
    if (!this.busy) this.city.ghost.show(at && far(at, p) < 500 ? at : null);
  }

  async touchGround(p) {
    if (this.closing) { this.closing(p); return; }
    if (this.busy) return;
    const at = await this.engine.snap(p);
    if (at && far(at, p) < 1500 && !this.busy) this.play([...at]);
  }

  /** Nobody has touched anything for a while: show them. */
  idle() {
    if (!this.busy && this.untouched && this.city.now - this.lastTouch > 12000) this.play(this.#somewhere());
  }

  /** From a link. */
  async replay(hash) {
    const c = readCode(hash), at = c && await this.engine.snap(c.at);
    if (!at || (c.closed !== undefined && !await this.engine.canClose(c.closed))) return false;
    this.game = { ...this.home, ...(c.seats && { seats: c.seats }), ...(c.later && { later: true }) };
    this.play([...at], c);
    return true;
  }

  async play(at, change = this.game) {
    const run = ++this.#run, city = this.city;
    this.busy = true;
    this.untouched = false;
    this.#clear();
    const choice = { ...change, at }, seats = choice.seats ?? SEATS, late = choice.later ? 1 : 0;
    const plan = await this.engine.plan(choice);
    const evening = this.engine.evening(choice);
    if (run !== this.#run) return;

    const gone = city.build(at, SIZE, bulk(seats));
    this.#fly({ x: at[0], y: at[1], dist: 1350, pitch: 0.82, az: -0.3 }, 1600);
    this.say.tell('You built it here.', gone ? `${num(gone)} ${gone === 1 ? 'building has' : 'buildings have'} to go.` : 'Nothing has to be knocked down.');
    if (!await this.#still(run, 3300)) return;

    const station = this.stations[plan.station], byTrain = seats * plan.train;
    const parked = [];
    for (let i = 0; i < plan.parked.length; i += 2) parked.push([this.parks[plan.parked[i]], plan.parked[i + 1]]);
    const trainShown = plan.train >= 0.02;
    this.say.tell(`${num(seats)} fans are coming.`, trainShown ? `${Math.round(plan.train * 100)}% take the train. The rest drive and walk ${Math.round(plan.parkWalk)} minutes.` : `The train is too far, so they drive and walk ${Math.round(plan.parkWalk)} minutes.`);
    city.dimTo = 0.55;
    city.rails.show(true);
    city.marks.show(parked.map(([p, n]) => [p, Math.min(1, n / 400)]));
    city.streams.show([...(trainShown ? [[station, byTrain, true]] : []), ...parked.map(([p, n]) => [p, n * 2.5, false])], at);
    this.say.labels(trainShown ? [[station, `${this.stops[plan.station]} station`]] : []);
    const reach = Math.max(500, trainShown ? far(station, at) : 0, ...parked.slice(0, Math.ceil(parked.length / 2)).map(([p]) => far(p, at)));
    this.#fly({ x: at[0], y: at[1] - 100, dist: Math.min(4600, reach * 3.4), pitch: 0.85 }, 1700);
    if (!await this.#still(run, 5200)) return;

    city.rails.show(false);
    city.marks.show(null);
    city.streams.show(null);
    this.say.labels([]);
    this.#fly({ x: at[0], y: at[1] - 150, dist: 4300, pitch: 0.8 }, 1600);
    let lost = 0, next = 0;
    for (const [usual, words] of EVENING) {
      const h = usual + late, what = late ? words.replace('7:30', '8:30') : words;
      for (; next <= h; next++) lost += (await evening[next]).lost;
      if (run !== this.#run) return;
      this.#traffic(await evening[h]);
      this.say.tell(clock(h), what);
      if (!await this.#still(run, usual === 2 || usual === 6 ? 3200 : 2200)) return;
    }
    const result = { at, choice, plan, evening: await Promise.all(evening), gone };
    result.lost = total(result.evening);
    if (run !== this.#run) return;
    if (this.#last) result.versus = [this.#last.lost, 'your last one'];
    this.#keep(result);
    this.#result(result, run);
  }

  #traffic(h) {
    this.city.shift.show(h.with.map((x, i) => x - h.without[i]), this.city.now);
  }

  /** Remember what was tried, for comparing and for the report. */
  #keep(r) {
    this.#last = r;
    try {
      const old = JSON.parse(sessionStorage.getItem('atlas-tried') || '[]'), code = writeCode(r.choice);
      sessionStorage.setItem('atlas-tried', JSON.stringify([...old.filter((c) => c !== code), code].slice(-6)));
    } catch { /* private windows may refuse; the report then shows this place alone */ }
  }

  async #result(r, run) {
    const { choice } = r;
    this.#clear();
    this.city.dimTo = 0.4;
    this.#traffic(r.evening[rush(choice)]);
    this.#fly({ x: r.at[0], y: r.at[1] - 100, dist: 3000, pitch: 0.72 }, 1400);
    this.city.drift = !calm;
    this.say.tell(`Other drivers lose ${hours(r.lost)}.`, r.versus ? this.#versus(r) : 'That is one game night, for people who are not even going.');
    if (choice.closed !== undefined) this.say.labels([[this.#road(choice.closed), 'Closed']]);
    this.#rest(r);
    r.nights ??= this.#nights(r);
    const [low, high] = await r.nights;
    if (run === this.#run && this.on === 'result' && !r.versus) this.say.sub(`That is one game night. Rain or a smaller crowd can make it ${num(round(low))} to ${num(round(high))}.`);
  }

  #versus({ lost, versus: [was, what] }) {
    const d = lost - was;
    return Math.abs(d) < 0.03 * was ? `About the same as ${what}.` : `That is ${num(round(Math.abs(d)))} ${d > 0 ? 'more' : 'less'} than ${what}.`;
  }

  /** The middle of a road. */
  #road(i) { const { line } = this.roads[i]; return line[line.length >> 1]; }

  /** The same place with something changed, straight to the result. */
  async #again(r, change, what) {
    const run = ++this.#run, choice = { ...r.choice, ...change };
    this.closing = null;
    this.say.tell('Running the night again.');
    this.say.buttons();
    const [plan, evening] = await Promise.all([this.engine.plan(choice), Promise.all(this.engine.evening(choice)), this.wait(700)]);
    if (run !== this.#run) return;
    const gone = this.city.build(r.at, SIZE, bulk(choice.seats));
    const next = { at: r.at, choice, plan, evening, gone, lost: total(evening), versus: [r.lost, what] };
    this.#keep(next);
    this.#result(next, run);
  }

  /** The same place on nights with other weather, crowds and traffic. The most unusual one at each end is left out. */
  async #nights(r) {
    const all = await Promise.all(Array.from({ length: NIGHTS + 1 }, (_, n) => this.engine.estimate(r.choice, n)));
    const each = all.slice(1).map((v) => v / all[0] * r.lost).sort((a, b) => a - b);
    return [each[1], each.at(-2)];
  }

  /** Where the visitor can go from here. The scene on screen is left out. */
  #rest(r, on = 'result', picks = []) {
    this.on = on;
    this.busy = true;
    const go = (scene) => () => { const run = ++this.#run; this.closing = null; scene.call(this, r, run); };
    const back = ['Back to the result', go(this.#result)];
    const costs = [['pays', 'Who pays for it?', this.#pays], ['streets', 'Which streets?', this.#streets], ['hospital', 'Ambulances?', this.#hospital], ['fans', 'And the fans?', this.#fans]];
    const best = ['Find the best place', go(this.#search)], move = ['Move it', () => this.ask(false)];
    if (costs.some(([k]) => k === on)) {
      this.say.buttons([], [...costs.filter(([k]) => k !== on).map(([, text, scene]) => [text, go(scene)]), back]);
    } else if (on === 'result') {
      this.say.buttons([best, move], [
        [costs[0][1], go(this.#pays)],
        ['Down on the street', go(this.#down)],
        ['What would help?', go(this.#fix)],
        ['Change the game', go(this.#change)],
        ['Full report', () => { location.href = `report/#${writeCode(r.choice)}`; }],
      ]);
    } else {
      const main = on === 'best' ? [['Put it there', () => (this.guiding ? this.choose() : this.play([...this.#found.get(this.#kind(r)).best]))], move] : [];
      this.say.buttons(main, [back, ...(on === 'change' ? [['Copy link', (b) => this.#share(r.choice, b)]] : []), ['How it works', () => { location.href = 'how-its-built/'; }]], '', picks);
    }
  }

  async #share(choice, button) {
    const link = `${location.origin}${location.pathname}#${writeCode(choice)}`;
    try {
      await navigator.clipboard.writeText(link);
      button.textContent = 'Copied';
    } catch {
      button.replaceWith(Object.assign(document.createElement('input'), { value: link, readOnly: true, ariaLabel: 'Link to this stadium' }));
    }
  }

  async #pays(r, run) {
    this.#clear();
    const list = payers(r.evening, this.zones, this.names), top = list.slice(0, 3);
    this.city.dimTo = 0.9;
    this.city.marks.show(list.map((h) => [h.at, h.lost / list[0].lost]), 0xff5a4a);
    this.say.tell(`${list[0].name} pays the most.`, `People there lose ${hours(list[0].lost)}. In the whole city, the time lost is worth ${dollars(r.lost)}.`);
    this.say.labels(top.map((h, i) => [h.at, i ? `${h.name}: ${num(round(h.lost))}` : `${h.name}: ${hours(h.lost)}`]));
    this.#rest(r, 'pays');
    await this.#frame(run, [...top.map((h) => h.at), r.at]);
  }

  async #streets(r, run) {
    this.#clear();
    const h = rush(r.choice), list = slowest(r.evening[h], this.roads, this.names).slice(0, 3);
    this.city.dimTo = 0.7;
    if (!list.length) {
      this.say.tell('No street slows down much.', `At ${clock(h)}, traffic moves almost as fast as on any Friday.`);
    } else {
      const show = new Float32Array(this.roads.length);
      for (const s of list) for (const i of s.roads) show[i] = 900;
      this.city.shift.show(show, this.city.now);
      this.say.tell(`${list[0].name} gets hit the hardest.`, `At ${clock(h)} it slows from ${Math.round(list[0].was)} to ${Math.round(list[0].is)} miles an hour.`);
      this.say.labels(list.map((s, i) => [s.at, `${s.name}: ${Math.round(s.is)} mph`]));
    }
    this.#rest(r, 'streets');
    await this.#frame(run, [...list.map((s) => s.at), r.at]);
  }

  async #fans(r, run) {
    this.#clear();
    const t = trip(r.evening, r.plan, r.choice), station = this.stations[r.plan.station], name = this.stops[r.plan.station], rides = r.plan.train >= 0.02;
    this.city.dimTo = 0.6;
    this.#traffic(r.evening[rush(r.choice) + 4]);
    this.city.rails.show(rides);
    const slow = `Drivers need ${minutes(t.drive)} to get out of the center instead of ${Math.round(t.empty)}.`;
    if (rides) this.say.tell(`The last train rider waits ${minutes(t.queue)}.`, `That is how long it takes to clear ${name} station. ${slow}`);
    else this.say.tell('Everyone has to drive.', `No train station is close enough to help. ${slow}`);
    this.say.labels(rides ? [[station, `${name} station`]] : []);
    this.#rest(r, 'fans');
    await this.#frame(run, [...(rides ? [station] : []), r.at, [r.at[0] - 900, r.at[1] - 900], [r.at[0] + 900, r.at[1] + 900]]);
  }

  /** Single cars on the streets around the stadium, before or after the game. */
  async #down(r, run, late = true, smart = false) {
    this.#clear();
    const h = rush(r.choice) + (late ? 4 : 0), city = this.city, ms = 1000 / FAST;
    city.dimTo = 0.75;
    city.runTo = 0;
    city.cars.clear();
    this.#fly({ x: r.at[0], y: r.at[1], dist: 900, pitch: 1.05, az: city.view.az }, 1800);
    this.say.tell('Down on the street.', 'Working out where every car goes.');
    const picks = [['When', ['Before the game', !late, () => this.#down(r, ++this.#run, false, smart)], ['After the game', late, () => this.#down(r, ++this.#run, true, smart)]],
      ['Traffic lights', ['Usual lights', !smart, () => this.#down(r, ++this.#run, late, false)], ['Lights that react', smart, () => this.#down(r, ++this.#run, late, true)]]];
    this.#rest(r, 'down', picks);
    r.streets ??= new Map();
    const ask = async (game, react) => {
      const id = `${h}${game}${react}`;
      if (!r.streets.has(id)) r.streets.set(id, await this.engine.street(r.choice, h, game, react));
      return r.streets.get(id).speed * MPH;
    };
    const quiet = await ask(false, false), usual = await ask(true, false);
    if (run !== this.#run) return;
    // The last one asked for is the one that drives on, so ask for it again even if we know the answer.
    r.streets.delete(`${h}true${smart}`);
    const now = await ask(true, smart), [a, b, q] = [now, usual, quiet].map((v) => Math.round(v));
    if (run !== this.#run) return;
    if (smart) this.say.tell(`Lights that react: ${a} miles an hour.`, a > b ? `Green goes to the longer line. With the usual lights it was ${b}.` : `Green goes to the longer line. It doesn't help here: it was ${b} before.`);
    else this.say.tell(a < q ? `Cars ${a < 12 ? 'crawl' : 'move'} at ${a} miles an hour.` : `Cars still move at ${a} miles an hour.`, `That is ${clock(h)}, around the stadium. On an ordinary Friday it is ${q}.`);
    const first = await this.engine.drive(1);
    if (run !== this.#run) return;
    city.cars.show(first, city.now, ms);
    r.jams ??= new Map(); // the same corner for both kinds of lights, to compare
    if (!r.jams.has(h)) r.jams.set(h, this.#jam(first.cars, r));
    const [x, y] = r.jams.get(h);
    this.#fly({ x, y, dist: 470, pitch: 0.95 }, 1800);
    while (run === this.#run) {
      const [next] = await Promise.all([this.engine.drive(1), this.wait(ms)]);
      if (run === this.#run) city.cars.show(next, city.now, ms);
    }
  }

  /** Where most cars are standing, close to the stadium but not under it. */
  #jam(cars, r) {
    const count = new Map(), size = bulk(r.choice.seats) * SIZE[0];
    let best = null;
    for (let i = 0; i < cars.length; i += 4) {
      const p = [cars[i], cars[i + 1]], d = far(p, r.at);
      if (cars[i + 3] < 0 || d < size + 40 || d > 520) continue;
      const k = p.map((v) => Math.floor(v / 90)).join(), c = count.get(k) || { n: 0, x: 0, y: 0 };
      count.set(k, c);
      c.n += cars[i + 3] < 2 ? 1 : 0.2;
      c.x = p[0];
      c.y = p[1];
      if (!best || c.n > best.n) best = c;
    }
    return best ? [best.x, best.y] : r.at;
  }

  /** Once the buttons are up, fit these points in the space that is left. */
  async #frame(run, points) {
    await this.wait(300);
    if (run === this.#run) this.#fly(this.city.frame(points, this.say.room(), 2600), 1500);
  }

  async #hospital(r, run) {
    this.#clear();
    const t = await this.engine.ambulance(r.choice, rush(r.choice));
    if (run !== this.#run) return;
    const slower = t.with.map((v, i) => v - t.without[i]);
    let homes = 0, worst = 0;
    const marks = [];
    slower.forEach((d, i) => {
      if (d >= 0.5 && this.homes[i]) { homes += this.homes[i]; worst = Math.max(worst, d); marks.push([this.corners[i], Math.min(1, d / 2)]); }
    });
    this.city.dimTo = 0.9;
    this.city.marks.show(marks, 0xff5a4a);
    this.say.tell(homes ? 'Ambulances get slower too.' : 'Ambulances still get through.',
      homes ? `At ${clock(rush(r.choice))}, ${num(round(homes))} buildings wait up to ${worst < 1.5 ? 'a minute' : `${Math.round(worst)} minutes`} longer for one.` : `At ${clock(rush(r.choice))}, no building waits even half a minute longer.`);
    this.say.labels(this.hospitals.map((h) => [h, 'Hospital']));
    this.#rest(r, 'hospital');
    await this.#frame(run, [...marks.map((m) => m[0]), r.at]);
  }

  /** The whole evening with some fixes switched on. Each combination is worked out once. */
  #with(r, keys) {
    r.fixed ??= new Map();
    const id = [...keys].sort().join();
    if (!keys.length) return Promise.resolve(r.evening);
    if (!r.fixed.has(id)) r.fixed.set(id, Promise.all(this.engine.evening(withFixes(r.choice, keys))));
    return r.fixed.get(id);
  }

  async #fix(r, run) {
    this.#clear();
    this.city.dimTo = 0.4;
    this.#traffic(r.evening[rush(r.choice)]);
    const list = plans(r.choice), all = list.at(-1);
    let done = 0;
    this.say.tell('Trying ways to help.', `0 of ${list.length} plans`);
    const costs = await Promise.all([...list.map((keys) => this.#with(r, keys).then((e) => {
      done++;
      if (run === this.#run) this.say.sub(`${done} of ${list.length} plans`);
      return total(e);
    })), this.wait(1200)]);
    if (run !== this.#run) return;
    const two = list.map((keys, i) => [keys, costs[i]]).filter(([keys]) => keys.length === 2).sort((a, b) => a[1] - b[1])[0];
    if (!two || r.lost - two[1] < r.lost * 0.03) {
      this.say.tell('Nothing helps much here.', 'This place already works about as well as it can.');
      this.#rest(r, 'fix');
      return;
    }
    const words = two[0].map((k) => FIXES.find((f) => f[0] === k)[2]);
    this.say.tell(`Two changes save ${hours(r.lost - two[1])}.`, `${upper(both(words))}. Everything together would save ${num(round(r.lost - costs[list.indexOf(all)]))}.`);
    this.#switches(r, new Set(two[0]));
  }

  /** One switch for each fix. */
  async #switches(r, on) {
    const rows = FIXES.filter(([k]) => !r.choice[k]).map(([k, text]) => [text, on.has(k), async () => {
      const run = ++this.#run;
      if (on.has(k)) on.delete(k); else on.add(k);
      this.#switches(r, on);
      this.say.sub('Working it out.');
      const lost = total(await this.#with(r, [...on]));
      if (run !== this.#run) return;
      const saved = r.lost - lost;
      this.say.tell(`Other drivers lose ${hours(lost)}.`, on.size ? `That is ${num(round(Math.abs(saved)))} ${saved >= 0 ? 'less' : 'more'} than without ${on.size > 1 ? 'these changes' : 'it'}.` : 'That is with nothing changed.');
    }]);
    this.#rest(r, 'fix', [['Ways to help', ...rows]]);
    const evening = await this.#with(r, [...on]);
    if (this.on === 'fix') this.#traffic(evening[rush(withFixes(r.choice, [...on]))]);
  }

  async #change(r, run) {
    this.#clear();
    this.city.dimTo = 0.4;
    this.#traffic(r.evening[rush(r.choice)]);
    this.#fly({ x: r.at[0], y: r.at[1] - 100, dist: 3000, pitch: 0.72 }, 1000);
    this.say.tell('Change the game.', 'Pick something and the night runs again.');
    const seats = r.choice.seats ?? SEATS, set = (change, what) => () => { this.game = { ...this.game, ...change }; this.#again(r, change, what); };
    const row = [20000, 40000, 70000].map((n) => [`${num(n)} seats`, n === seats, n === seats ? () => {} : set({ seats: n }, `with ${num(seats)} seats`)]);
    const times = [[false, '7:30'], [true, '8:30']].map(([later, text]) => [`Starts at ${text}`, Boolean(r.choice.later) === later, Boolean(r.choice.later) === later ? () => {} : set({ later }, `starting at ${later ? '7:30' : '8:30'}`)]);
    const shut = r.choice.closed !== undefined;
    times.push([shut ? 'Open the street again' : 'Close a street', false, shut ? () => this.#again(r, { closed: undefined }, 'with it closed') : () => this.#shut(r)]);
    const wet = Boolean(r.choice.rain), sky = [[false, 'Dry roads'], [true, 'Rain']].map(([rain, text]) => [text, wet === rain, wet === rain ? () => {} : () => this.#again(r, { rain }, wet ? 'in the rain' : 'on dry roads')]);
    if (r.choice.busy) sky.push(['Usual traffic', false, () => this.#again(r, { busy: undefined }, 'with live traffic')]);
    const show = () => this.#rest(r, 'change', [['Crowd', ...row], ['Start and streets', ...times], ['Weather and traffic', ...sky]]);
    show();
    const [weather, live] = await Promise.all([forecast(this.where), traffic(this.where)]);
    if (run !== this.#run) return;
    if (weather) {
      this.say.sub(`Tonight in ${CITIES[this.where].name}: ${weather.text}, ${weather.degrees}°F.`);
      sky[weather.rain ? 1 : 0][0] += ', like tonight';
    }
    if (live) {
      const usual = slowness(await this.engine.hour(r.choice, live.hour), this.roads, live.at);
      if (run !== this.#run) return;
      // Roads slow with about the fourth power of the traffic on them.
      const busy = Math.round(100 * Math.min(1.3, Math.max(0.7, (Math.max(0.01, live.slow - 1) / Math.max(0.01, usual - 1)) ** 0.25))) / 100;
      sky.push(['Traffic like right now', r.choice.busy === busy, () => this.#again(r, { busy: busy === 1 ? undefined : busy }, 'with the usual traffic')]);
    }
    if (weather || live) show();
  }

  /** Waiting for the visitor to choose a street. */
  #shut(r) {
    this.#run++;
    this.say.labels([]);
    this.city.canvas.classList.add('pick');
    this.say.tell(`${touch ? 'Tap' : 'Click'} a street to close it.`, 'Nobody can use that block all evening.');
    this.#rest(r, 'shut');
    this.closing = async (p) => {
      const road = roadAt(this.roads, p), run = this.#run;
      if (road < 0) { this.say.sub(`That isn't a main road. ${touch ? 'Tap' : 'Click'} one of the lit ones.`); return; }
      const ok = await this.engine.canClose(road);
      if (run !== this.#run) return;
      if (!ok) { this.say.sub('Closing that would cut people off. Try another.'); return; }
      this.city.canvas.classList.remove('pick');
      const name = streetOf(this.names, road);
      this.#again(r, { closed: road }, name ? `with ${name} open` : 'with it open');
    };
  }

  /** Games that share a search: the best place depends on the crowd and the kickoff. */
  #kind(r) { return JSON.stringify([r.choice.seats ?? SEATS, Boolean(r.choice.later), Boolean(r.choice.rain), r.choice.busy ?? 1]); }

  /** The same game in every place on the map, or the search that is already on its way. */
  #everywhere(r) {
    const { seats, later, rain, busy } = r.choice, kind = this.#kind(r);
    if (!this.#found.has(kind)) {
      const game = { ...this.home, ...(seats && { seats }), ...(later && { later }), ...(rain && { rain }), ...(busy && { busy }) };
      this.#found.set(kind, { game, tries: this.spots.map((at) => this.engine.estimate({ ...game, at }).then((v) => [at, v])) });
    }
    return this.#found.get(kind);
  }

  async #search(r, run) {
    this.#clear();
    const city = this.city;
    city.dimTo = 1;
    this.say.tell('Trying it everywhere.', `0 of ${this.spots.length} places`);
    this.say.buttons();
    await this.wait(300);
    if (run !== this.#run) return;
    this.#fly(city.frame(this.spots, this.say.room(), 2600), 1700);
    const { rain, busy } = r.choice, found = this.#everywhere(r), { game } = found;
    const done = [];
    // Tiles keep their colour as more come in, so the scale is fixed: a very good place is green
    // and one twice as bad is red. Bigger crowds cost more than their share.
    const usual = CITIES[this.where].best * (rain ? 1.8 : 1) * (busy ?? 1) ** 4 * ((r.choice.seats ?? SEATS) / SEATS) ** 1.3 * (r.choice.later ? 0.6 : 1);
    const bad = (v) => Math.min(1, Math.max(0, v / usual - 1));
    await Promise.all(found.tries.map((t) => t.then((one) => {
      done.push(one);
      if (run !== this.#run) return;
      city.heat.show(done.map(([p, v]) => [p, bad(v)]));
      this.say.sub(`${done.length} of ${this.spots.length} places`);
    })));
    if (!found.best) {
      // The quick look finds the finalists; the whole evening decides between them.
      const finalists = done.sort((a, b) => a[1] - b[1]).slice(0, FINALISTS).map(([at]) => at);
      const full = await Promise.all(finalists.map(async (at) => [at, total(await Promise.all(this.engine.evening({ ...game, at })))]));
      [found.best, found.lost] = full.sort((a, b) => a[1] - b[1])[0];
    }
    if (!await this.#still(run, 600)) return;
    const { best, lost } = found;
    if (lost > r.lost * 0.97) {
      this.say.tell('You found one of the best places.', `Nowhere we tried does much better than ${hours(r.lost)}.`);
      this.say.labels([[r.at, 'Yours']]);
    } else {
      this.say.tell(`The best place costs ${hours(lost)}.`, `Yours costs ${num(round(r.lost))}. It is ${miles(best, r.at)} away.`);
      this.say.labels([[best, 'Best place', false, 'you'], [r.at, 'Yours', far(best, r.at) < 900]]);
      city.ghost.show(best);
    }
    this.#rest(r, 'best');
    await this.wait(300);
    if (run === this.#run) this.#fly(city.frame(this.spots, this.say.room(), 2600), 1200);
  }

  // ---------- for the guide ----------

  /** One game night, ready to show. Nights are kept, so going back a step is instant. */
  #night(at) {
    const choice = { ...this.home, at };
    this.nights ??= new Map();
    if (!this.nights.has(String(at))) {
      this.nights.set(String(at), Promise.all([this.engine.plan(choice), Promise.all(this.engine.evening(choice))])
        .then(([plan, evening]) => ({ at, choice, plan, evening, lost: total(evening) })));
    }
    return this.nights.get(String(at));
  }

  async #first() { return this.#night([...await this.engine.snap(CITIES[this.where].guide)]); }

  /** The same scenes as the story, one at a time and from a fixed first place. The guide does the talking. */
  async show(scene) {
    const run = ++this.#run, city = this.city;
    this.guiding = this.busy = true;
    this.untouched = false;
    this.closing = null;
    if (scene === 'city') {
      this.#clear();
      city.build(null);
      this.#fly(START, 1500);
      this.#first().then((r) => this.#everywhere(r)); // so the search is nearly done when she gets to it
      return;
    }
    const r = await this.#first();
    if (run !== this.#run) return;
    if (scene === 'build') {
      this.#clear();
      city.build(r.at, SIZE, bulk());
      this.say.labels([[r.at, 'The stadium']]);
      this.#traffic(r.evening[rush(r.choice)]);
      this.#fly({ x: r.at[0], y: r.at[1] - 100, dist: 3000, pitch: 0.75, az: -0.3 }, 1800);
    } else if (scene === 'lost') {
      city.build(r.at, SIZE, bulk());
      this.#result(r, run);
    } else if (scene === 'search') {
      await this.#search(r, run);
    } else {
      const best = await this.#night([...this.#found.get(this.#kind(r)).best]);
      if (run !== this.#run) return;
      city.build(best.at, SIZE, bulk());
      best.versus = [r.lost, 'the first place'];
      if (scene === 'best') this.#result(best, run); else await this.#pays(best, run);
    }
    this.shown = r;
  }

  /** Over to the visitor. */
  begin() {
    this.guiding = false;
    this.ask(false);
    this.say.tell(`Put a stadium anywhere in ${CITIES[this.where].name}.`, 'See what one game night does to the city.');
  }
}
