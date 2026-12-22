// The story: you put a stadium somewhere and watch one Friday night. One thing on screen at a time.
import { readCode, writeCode } from './code.js';
import { SEATS, SIZE } from './core.js';

const START = { x: 2150, y: -3500, dist: 3700, pitch: 0.46, az: -0.3 };
const NIGHTS = 12; // other versions of the same night
const FINALISTS = 3; // places checked hour by hour after the quick search
const ARRIVAL = 2; // 6 PM, the hour before kickoff
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const EVENING = [
  [1, 'The first fans drive in. Red roads get busier.'],
  [2, 'Everyone arrives at once.'],
  [3, 'Kickoff is at 7:30.'],
  [4, 'The game is on. The roads calm down.'],
  [6, 'The game is over. Everyone leaves at once.'],
  [7, 'The last cars go home.'],
];

const num = (n) => Math.round(n).toLocaleString('en-US');
/** Two figures is as exact as a simulation like this can honestly be. */
export const round = (n) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return Math.round(n / k) * k; };
const hours = (n) => { const v = round(n); return `${num(v)} ${v === 1 ? 'hour' : 'hours'}`; };
const total = (list) => list.reduce((s, h) => s + h.lost, 0);
const pairs = (xy) => Array.from({ length: xy.length / 2 }, (_, i) => [xy[2 * i], xy[2 * i + 1]]);
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const miles = (a, b) => { const m = far(a, b) / 1609.34; return m < 0.15 ? `${num(round(far(a, b) * 3.281))} feet` : `${m.toFixed(1)} miles`; };

export class Story {
  busy = true;
  untouched = true;
  #run = 0; // goes up when the visitor starts something new, so the old scene stops
  #found = null; // the search over the whole city, once done

  constructor({ city, say, engine, map, transit, wait }) {
    Object.assign(this, { city, say, engine, wait });
    this.names = transit.stations;
    this.corners = pairs(map.corners);
    this.spots = pairs(map.spots);
    const all = pairs(map.places);
    this.stations = all.slice(0, this.names.length);
    this.parks = all.slice(this.names.length, -3);
    this.hospitals = all.slice(-3);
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
    c.dimTo = 0;
    c.drift = false;
    c.canvas.classList.remove('pick');
    this.say.labels([]);
    this.say.buttons();
  }

  /** Waiting for the visitor to choose a place. */
  ask(first = true) {
    this.#run++;
    this.#clear();
    this.city.build(null);
    this.busy = false;
    this.lastTouch = this.city.now;
    this.city.canvas.classList.add('pick');
    this.city.drift = !calm;
    if (!first) {
      this.#fly(START, 1500);
      this.say.tell(`${touch ? 'Tap' : 'Click'} a new place.`, 'The same stadium, the same night.');
    }
    this.say.buttons([['Pick a place for me', () => this.play(this.#somewhere())]], [], first ? `or ${touch ? 'tap' : 'click'} anywhere on the map` : '');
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
    const p = readCode(hash), at = p && await this.engine.snap(p);
    if (at) this.play([...at]);
    return Boolean(at);
  }

  async play(at) {
    const run = ++this.#run, city = this.city;
    this.busy = true;
    this.untouched = false;
    this.#clear();
    const choice = { at };
    const plan = await this.engine.plan(choice);
    const evening = this.engine.evening(choice);
    if (run !== this.#run) return;

    const gone = city.build(at, SIZE);
    this.#fly({ x: at[0], y: at[1], dist: 1350, pitch: 0.82, az: -0.3 }, 1600);
    this.say.tell('You built it here.', gone ? `${num(gone)} ${gone === 1 ? 'building has' : 'buildings have'} to go.` : 'Nothing has to be knocked down.');
    if (!await this.#still(run, 3300)) return;

    const station = this.stations[plan.station], byTrain = SEATS * plan.train;
    const parked = [];
    for (let i = 0; i < plan.parked.length; i += 2) parked.push([this.parks[plan.parked[i]], plan.parked[i + 1]]);
    const trainShown = plan.train >= 0.02;
    this.say.tell(`${num(SEATS)} fans are coming.`, trainShown ? `${Math.round(plan.train * 100)}% take the train. The rest drive and walk ${Math.round(plan.parkWalk)} minutes.` : `The train is too far, so they drive and walk ${Math.round(plan.parkWalk)} minutes.`);
    city.dimTo = 0.55;
    city.rails.show(true);
    city.marks.show(parked.map(([p, n]) => [p, Math.min(1, n / 400)]));
    city.streams.show([...(trainShown ? [[station, byTrain, true]] : []), ...parked.map(([p, n]) => [p, n * 2.5, false])], at);
    this.say.labels(trainShown ? [[station, `${this.names[plan.station]} station`]] : []);
    const reach = Math.max(500, trainShown ? far(station, at) : 0, ...parked.slice(0, Math.ceil(parked.length / 2)).map(([p]) => far(p, at)));
    this.#fly({ x: at[0], y: at[1] - 100, dist: Math.min(4600, reach * 3.4), pitch: 0.85 }, 1700);
    if (!await this.#still(run, 5200)) return;

    city.rails.show(false);
    city.marks.show(null);
    city.streams.show(null);
    this.say.labels([]);
    this.#fly({ x: at[0], y: at[1] - 150, dist: 4300, pitch: 0.8 }, 1600);
    let lost = 0, next = 0;
    for (const [h, what] of EVENING) {
      for (; next <= h; next++) lost += (await evening[next]).lost;
      if (run !== this.#run) return;
      this.#traffic(await evening[h]);
      this.say.tell(`${h + 4} PM`, what);
      if (!await this.#still(run, h === 2 || h === 6 ? 3200 : 2200)) return;
    }
    const result = { at, choice, evening: await Promise.all(evening), gone };
    result.lost = total(result.evening);
    this.#result(result, run);
  }

  #traffic(h) {
    this.city.shift.show(h.with.map((x, i) => x - h.without[i]), this.city.now);
  }

  async #result(r, run) {
    this.#clear();
    this.city.dimTo = 0.4;
    this.#traffic(r.evening[ARRIVAL]);
    this.#fly({ x: r.at[0], y: r.at[1] - 100, dist: 3000, pitch: 0.72 }, 1400);
    this.city.drift = !calm;
    this.say.tell(`Other drivers lose ${hours(r.lost)}.`, 'That is one game night, for people who are not even going.');
    this.#rest(r);
    r.nights ??= this.#nights(r);
    const [low, high] = await r.nights;
    if (run === this.#run && this.on === 'result') this.say.sub(`That is one game night. Rain or a smaller crowd can make it ${num(round(low))} to ${num(round(high))}.`);
  }

  /** The same place on nights with other weather, crowds and traffic. The most unusual one at each end is left out. */
  async #nights(r) {
    const all = await Promise.all(Array.from({ length: NIGHTS + 1 }, (_, n) => this.engine.estimate(r.choice, n)));
    const each = all.slice(1).map((v) => v / all[0] * r.lost).sort((a, b) => a - b);
    return [each[1], each.at(-2)];
  }

  /** Where the visitor can go from here. The scene on screen is left out. */
  #rest(r, on = 'result') {
    this.on = on;
    this.busy = true;
    const go = (scene) => () => { const run = ++this.#run; scene.call(this, r, run); };
    const main = on === 'best' ? [['Put it there', () => this.play([...this.#found.best])]] : [['Find the best place', go(this.#search)]];
    const more = [
      on !== 'result' && ['Back to the result', go(this.#result)],
      on !== 'hospital' && ['What about ambulances?', go(this.#hospital)],
      on !== 'fix' && ['What would help?', go(this.#fix)],
      on === 'result' ? ['Copy link', (b) => this.#share(r.at, b)] : ['How it works', () => { location.href = 'how-its-built/'; }],
    ].filter(Boolean);
    this.say.buttons([...main, ['Move it', () => this.ask(false)]], more);
  }

  async #share(at, button) {
    const link = `${location.origin}${location.pathname}#${writeCode(at)}`;
    try {
      await navigator.clipboard.writeText(link);
      button.textContent = 'Copied';
    } catch {
      button.replaceWith(Object.assign(document.createElement('input'), { value: link, readOnly: true, ariaLabel: 'Link to this stadium' }));
    }
  }

  async #hospital(r, run) {
    this.#clear();
    const t = await this.engine.ambulance(r.choice, ARRIVAL);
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
      homes ? `At 6 PM, ${num(round(homes))} buildings wait up to ${worst < 1.5 ? 'a minute' : `${Math.round(worst)} minutes`} longer for one.` : 'At 6 PM, no building waits even half a minute longer.');
    this.say.labels(this.hospitals.map((h) => [h, 'Hospital']));
    this.#rest(r, 'hospital');
    await this.wait(300);
    if (run === this.#run) this.#fly(this.city.frame([...marks.map((m) => m[0]), r.at], this.say.room(), 2600), 1500);
  }

  async #fix(r, run) {
    this.#clear();
    this.city.dimTo = 0.4;
    this.#traffic(r.evening[ARRIVAL]);
    this.say.tell('Trying two fixes.', 'More trains, and food and music after the game.');
    const cost = async (change) => total(await Promise.all(this.engine.evening({ ...r.choice, ...change })));
    const [trains, linger, now, then] = await Promise.all([cost({ moreTrains: true }), cost({ linger: true }), this.engine.plan(r.choice), this.engine.plan({ ...r.choice, moreTrains: true }), this.wait(1800)]);
    if (run !== this.#run) return;
    const a = Math.max(0, r.lost - trains), b = Math.max(0, r.lost - linger), share = (p) => `${Math.round(p.train * 100)}%`;
    if (a >= b) this.say.tell('Run more trains.', `If ${share(then)} of fans took one instead of ${share(now)}, drivers would save ${hours(a)}. Food and music after the game would save ${num(round(b))}.`);
    else this.say.tell('Give fans a reason to stay.', `With food and music after the game, they leave over two hours. Drivers save ${hours(b)}. More trains ${a < 10 ? "wouldn't help here" : `would save ${num(round(a))}`}.`);
    this.#rest(r, 'fix');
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
    this.#found ??= { tries: this.spots.map((at) => this.engine.estimate({ at }).then((v) => [at, v])) };
    const done = [];
    // Tiles keep their colour as more come in, so the scale is fixed: best is near 1,400, bad is 2,800 or more.
    const bad = (v) => Math.min(1, Math.max(0, (v - 1400) / 1400));
    await Promise.all(this.#found.tries.map((t) => t.then((one) => {
      done.push(one);
      if (run !== this.#run) return;
      city.heat.show(done.map(([p, v]) => [p, bad(v)]));
      this.say.sub(`${done.length} of ${this.spots.length} places`);
    })));
    if (!this.#found.best) {
      // The quick look finds the finalists; the whole evening decides between them.
      const finalists = done.sort((a, b) => a[1] - b[1]).slice(0, FINALISTS).map(([at]) => at);
      const full = await Promise.all(finalists.map(async (at) => [at, total(await Promise.all(this.engine.evening({ at })))]));
      [this.#found.best, this.#found.lost] = full.sort((a, b) => a[1] - b[1])[0];
    }
    if (!await this.#still(run, 600)) return;
    const { best, lost } = this.#found;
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
}
