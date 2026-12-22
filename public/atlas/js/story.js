// The story: you break something, Atlas finds it. One sentence on screen at a time.
import { sideways } from './city.js';
import { newSeed, writeCode } from './code.js';

const HEARING = 300; // metres; must match engine/src/search.rs
const START = { x: 2150, y: -3500, dist: 3700, pitch: 0.46, az: -0.3 };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const num = (n) => n.toLocaleString('en-US');

const WORDS = [
  { yours: 'You burst this pipe.', theirs: 'This pipe just burst.', effect: '', thing: 'The burst', where: 'Where did the pipe burst?', crew: 'It sends a crew here.', pick: 'any street', tests: '1,200 test bursts' },
  { yours: 'You blocked this road.', theirs: 'This road is blocked.', effect: 'Red roads get busier. Blue roads empty out.', thing: 'The block', where: 'Which road is blocked?', crew: 'It sends a patrol here.', pick: 'any main road', tests: '500 test blocks' },
];

export function distance(m) {
  const ft = m * 3.28084;
  return ft < 1000 ? `${Math.max(10, Math.round(ft / 10) * 10)} feet` : `${(m / 1609.34).toFixed(1)} miles`;
}

export class Story {
  busy = true;
  kind = 0;
  untouched = true;
  #guess = null;

  constructor({ city, say, engine, maps, wait }) {
    Object.assign(this, { city, say, engine, wait });
    this.maps = maps.map((m) => ({ ...m, count: m.places.length / 2, barred: new Set(m.barred) }));
  }

  at(i, kind = this.kind) { const p = this.maps[kind].places; return [p[2 * i], p[2 * i + 1]]; }
  sensor(i) { const p = this.maps[this.kind].sensors; return [p[2 * i], p[2 * i + 1]]; }
  valid({ kind, place }) { const m = this.maps[kind]; return Boolean(m) && place < m.count && !m.barred.has(place); }
  #fly(to, ms) { this.city.fly(to, calm ? 1 : ms); }

  #use(kind) {
    this.kind = kind;
    this.city.useMap(this.maps[kind]);
  }

  #clear() {
    this.city.rays();
    this.city.burst.set(null, 0);
    this.city.glow([]);
    this.city.dots.show([], 0, 300);
    this.city.traffic(null);
    this.city.dimTo = 0;
    this.city.drift = false;
    this.city.canvas.classList.remove('pick');
    this.say.labels([]);
    this.say.buttons();
  }

  /** Waiting for the visitor to break something. */
  ask(first = true) {
    this.busy = false;
    this.lastTouch = this.city.now;
    this.city.canvas.classList.add('pick');
    this.city.drift = !calm;
    const tap = touch ? 'tap' : 'click';
    if (!first) this.say.tell(`${touch ? 'Tap' : 'Click'} ${WORDS[this.kind].pick}.`, 'Try somewhere hard to find.');
    this.say.buttons([['Burst a pipe', () => this.random(0)], ['Block a road', () => this.random(1)]], [], first ? `or ${tap} any street` : '');
  }

  restart() {
    this.#clear();
    this.#fly(START, 1500);
    this.ask(false);
  }

  random(kind, yours = true) {
    this.#use(kind);
    this.play({ kind, place: this.#somewhere(), seed: newSeed() }, yours);
  }

  /** A place that is comfortably on screen. */
  #somewhere() {
    const ok = [];
    for (let i = 0; i < this.maps[this.kind].count; i++) {
      const [x, y, front] = this.city.screen(this.at(i));
      if (this.valid({ kind: this.kind, place: i }) && front && x > innerWidth * 0.2 && x < innerWidth * 0.8 && y > innerHeight * 0.36 && y < innerHeight * 0.78) ok.push(i);
    }
    return ok.length ? ok[newSeed() % ok.length] : 1;
  }

  nearest(p, within = Infinity) {
    let best = -1, bd = within;
    for (let i = 0; i < this.maps[this.kind].count; i++) {
      const d = far(this.at(i), p);
      if (d < bd && this.valid({ kind: this.kind, place: i })) { bd = d; best = i; }
    }
    return best;
  }

  /** A click on the ground. */
  touchGround(p) {
    if (this.#guess) { this.#guess(p); return; }
    if (this.busy) return;
    const place = this.nearest(p, 450);
    if (place >= 0) this.play({ kind: this.kind, place, seed: newSeed() }, true);
  }

  /** Nobody has touched anything for a while: show them. */
  idle() {
    if (!this.busy && this.untouched && this.city.now - this.lastTouch > 9000) this.random(0, false);
  }

  async play(brk, yours) {
    if (this.busy) return;
    this.busy = true;
    this.untouched = false;
    this.#use(brk.kind);
    this.#clear();
    const w = WORDS[brk.kind], city = this.city, spot = this.at(brk.place);
    const found = this.engine.solve(brk);
    found.catch(() => {}); // reported where it is awaited

    this.say.tell(yours ? w.yours : w.theirs, w.effect);
    city.burst.set(spot, 1, brk.kind);
    this.#fly({ x: spot[0], y: spot[1], dist: brk.kind ? 2000 : 1250, pitch: brk.kind ? 0.8 : 0.62 }, 1700);
    await this.wait(1200);
    const c = await found;
    if (brk.kind) city.traffic(c.shift);
    await this.wait(brk.kind ? 3600 : 2400);

    // The marker disappears before Atlas starts.
    city.burst.set(null, 0);
    city.traffic(null);
    city.dimTo = 1;
    const map = this.maps[brk.kind];
    const suspects = [...Array(map.count).keys()].filter((i) => !map.barred.has(i));
    this.say.tell("Atlas can't see it.", `${num(suspects.length)} places it could be`);
    this.#fly({ ...START, y: -2900, dist: 6000, pitch: 0.82 }, 2000);
    await this.wait(500);
    city.dots.show(suspects, 0, 1100);
    await this.wait(3100);

    await this.#clues(c, suspects.length);
    let hit = -1;
    for (let k = 0; k < c.stops.length && hit < 0; k++) {
      const stop = this.at(c.stops[k]);
      city.dots.show([c.stops[k]], 1, 500);
      this.#fly({ x: stop[0], y: stop[1], dist: 1500, pitch: 0.7 }, k ? 1300 : 1900);
      this.say.labels([[stop, 'Crew']]);
      this.say.tell(k ? 'Not there. Trying the next spot.' : w.crew);
      await this.wait(k ? 2300 : 2900);
      if (far(stop, spot) <= HEARING) hit = k;
    }
    this.#finish(c, hit);
  }

  async #clues(c, left) {
    let heard = 0;
    this.say.tell('It reads the clues.', `${num(left)} places left`);
    await this.wait(500);
    for (const [k, beat] of c.beats.entries()) {
      for (let i = heard; i < beat.heard; i++) this.city.ping(i, (i - heard) / (beat.heard - heard) * 550);
      heard = beat.heard;
      await this.wait(600);
      const last = k === c.beats.length - 1, n = beat.likely.length;
      // An early clue can widen the search again; only show it when it narrows.
      if (n < left || last) {
        left = n;
        this.city.dots.show(beat.likely, last || n < 120 ? 1 : 0, 450);
        this.say.sub(`${num(n)} ${n === 1 ? 'place' : 'places'} left`);
      }
      await this.wait(450);
    }
    await this.wait(700);
  }

  #finish(c, hit) {
    const pick = c.stops[Math.max(0, hit)], guess = this.at(pick), spot = this.at(c.place), off = far(guess, spot);
    const w = WORDS[c.kind], city = this.city;
    city.dimTo = 0.55;
    city.burst.set(spot, 1, c.kind);
    city.dots.show([pick], 1, 400);
    if (c.kind) city.traffic(c.shift);
    this.#fly({ x: (guess[0] + spot[0]) / 2, y: (guess[1] + spot[1]) / 2, dist: Math.max(1150, off * 2.6), pitch: 0.8 }, 1300);
    const above = spot[1] >= guess[1];
    this.say.labels(off < 5 ? [[spot, w.thing]] : [[guess, "Atlas's guess", above], [spot, w.thing, !above]]);
    if (hit < 0) this.say.tell('Atlas missed this one.', `Its best guess was ${distance(off)} away.`);
    else this.say.tell('Found it.', off < 5 ? 'Atlas picked the exact spot.' : `Atlas's ${['first', 'second', 'third'][hit]} guess was ${distance(off)} away.`);
    city.drift = !calm;
    this.#rest(c, [['How did it know?', () => this.#explain(c, guess)]]);
  }

  #rest(c, more = [], main = [['Break another', () => this.restart()], ['Can you beat it?', () => this.duel(this.#hide())]]) {
    this.say.buttons(main, [...more, ['Copy link to this break', (b) => this.#share(c, b)]]);
  }

  async #share(c, button) {
    const link = `${location.origin}${location.pathname}#${writeCode(c)}`;
    try {
      await navigator.clipboard.writeText(link);
      button.textContent = 'Copied';
    } catch {
      button.replaceWith(Object.assign(document.createElement('input'), { value: link, readOnly: true, ariaLabel: 'Link to this break' }));
    }
  }

  #strongest(c, n) {
    return [...c.surprise.keys()].sort((a, b) => Math.abs(c.surprise[b]) - Math.abs(c.surprise[a])).slice(0, n);
  }

  #explain(c, guess) {
    const pts = this.#strongest(c, 5).map((i) => this.sensor(i));
    this.city.burst.set(this.at(c.place), 0.35, c.kind);
    this.city.traffic(null);
    this.city.dimTo = 1;
    this.city.rays(pts, guess);
    this.say.labels(pts.map((p, k) => [p, `Sensor ${k + 1}`]));
    this.say.tell('These 5 sensors changed the most.', `Atlas picks the place that best fits all 80. In ${WORDS[c.kind].tests}, it got there within three guesses 9 times out of 10.`);
    this.#rest(c, [['See how it works', () => { location.href = 'how-its-built/'; }]]);
    this.wait(300).then(() => this.#fly(this.city.frame([...pts, guess], this.say.room(), 2200), 1500));
  }

  // ---- your turn: same clues, no maths

  #hide() {
    const map = this.maps[this.kind];
    let place;
    do place = newSeed() % map.count; while (map.barred.has(place));
    return { kind: this.kind, place, seed: newSeed(), beat: true };
  }

  async duel(brk) {
    this.busy = true;
    this.untouched = false;
    this.#use(brk.kind);
    this.#clear();
    const city = this.city, w = WORDS[brk.kind];
    this.say.tell('Your turn.', 'Something just broke. Atlas gets the same clues.');
    city.dimTo = 1;
    const az = sideways();
    this.#fly({ ...START, y: -2850, dist: 7600, pitch: 1.15, az }, 1800);
    const c = await this.engine.solve(brk);
    await this.wait(2000);
    const top = this.#strongest(c, 10), most = Math.abs(c.surprise[top[0]]);
    city.glow(top.map((i) => [this.sensor(i), Math.abs(c.surprise[i]) / most]));
    this.say.tell(w.where, `Bigger circles changed more. ${touch ? 'Tap' : 'Click'} your guess.`);
    await this.wait(400); // the words are up, so the free space is known
    this.#fly(city.frame(top.map((i) => this.sensor(i)), this.say.room(false)), 1200);
    city.canvas.classList.add('pick');
    const mine = await new Promise((ok) => { this.#guess = ok; });
    this.#guess = null;
    city.canvas.classList.remove('pick');

    const spot = this.at(brk.place), its = this.at(c.stops[0]);
    const [you, atlas] = [far(mine, spot), far(its, spot)];
    city.dots.show([c.stops[0]], 1, 400);
    city.burst.set(spot, 1, brk.kind);
    city.glow([]);
    city.dimTo = 0.7;
    const high = (p) => p[1] * Math.cos(az) - p[0] * Math.sin(az); // up the screen
    this.say.labels([[mine, 'You', high(mine) < high(spot), 'you'], [its, 'Atlas', high(its) <= high(spot)], [spot, w.thing, high(spot) < Math.min(high(mine), high(its))]]);
    const tie = Math.abs(you - atlas) < 5;
    this.say.tell(tie ? "It's a tie." : you < atlas ? 'You beat Atlas.' : 'Atlas wins.', `You were ${distance(you)} away. Atlas was ${atlas < 5 ? 'exactly right' : `${distance(atlas)} away`}.`);
    this.#rest(brk, [], [['Go again', () => this.duel(this.#hide())], ['Break something', () => this.restart()]]);
    await this.wait(400);
    this.#fly(city.frame([mine, its, spot], this.say.room()), 1400);
  }
}
