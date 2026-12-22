// The story: you burst a pipe, Atlas finds it. One sentence on screen at a time.
import { City, loadCity } from './city.js';

const $ = (id) => document.getElementById(id);
const say = document.querySelector('.say');
const HEARING = 300; // metres; must match engine/src/lib.rs
const START = { x: 2150, y: -3500, dist: 3700, pitch: 0.46, az: -0.3 };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const debug = new URLSearchParams(location.search).has('debug');

let city, xy, inlets, sensors, busy = true, lastTouch = 0, labels = [], timers = [];
const at = (i) => [xy[2 * i], xy[2 * i + 1]];
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wait = (ms) => new Promise((done) => timers.push({ t: city.now + ms, done }));

function distance(m) {
  const ft = m * 3.28084;
  return ft < 1000 ? `${Math.max(10, Math.round(ft / 10) * 10)} feet` : `${(m / 1609.34).toFixed(1)} miles`;
}

let words = 0;
function tell(title, sub = '') {
  const mine = ++words;
  const put = () => { if (mine === words) { $('title').textContent = title; $('sub').textContent = sub; say.classList.remove('swap'); } };
  if (calm || $('title').textContent === title) return put();
  say.classList.add('swap');
  wait(260).then(put);
}

function actions(list, hint) {
  $('acts').replaceChildren(...list.map(([text, run, main]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (main) b.className = 'go';
    b.addEventListener('click', run);
    return b;
  }));
  if (hint) { const s = document.createElement('span'); s.textContent = hint; $('acts').append(s); }
}

function label(list) {
  $('labels').replaceChildren();
  labels = list.map(([p, text, below]) => {
    const el = document.createElement('div');
    el.textContent = text;
    $('labels').append(el);
    return { p, el, below };
  });
}

function placeLabels() {
  for (const { p, el, below } of labels) {
    const [x, y, front] = city.screen(p), w = el.offsetWidth / 2;
    el.hidden = !front;
    const cx = Math.min(innerWidth - w - 8, Math.max(w + 8, x));
    el.style.transform = `translate(${cx}px,${y}px) translate(-50%,${below ? '22px' : 'calc(-100% - 22px)'})`;
  }
}

const fly = (to, ms) => city.fly(to, calm ? 1 : ms);

// ---- the engine, on its own thread
const engine = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let answer;
const engineReady = new Promise((ok, no) => {
  engine.onmessage = ({ data }) => {
    if (data.type === 'ready') ok(data);
    else if (data.type === 'case') answer(data);
    else no(new Error(data.message));
  };
  engine.onerror = (e) => no(new Error(e.message || 'engine'));
});
const investigate = (node, seed) => new Promise((ok) => { answer = ok; engine.postMessage({ node, seed }); });

// ---- the story
function ask() {
  busy = false;
  lastTouch = city.now;
  city.canvas.classList.add('pick');
  city.drift = !calm;
  actions([['Burst a pipe', () => play(), true]], `or ${touch ? 'tap' : 'click'} any street`);
}

function somewhere() {
  // A random junction that is comfortably on screen.
  for (let k = 0; k < 4000; k++) {
    const i = Math.random() * (xy.length / 2) | 0, [x, y, front] = city.screen(at(i));
    if (!inlets.has(i) && front && x > innerWidth * 0.2 && x < innerWidth * 0.8 && y > innerHeight * 0.38 && y < innerHeight * 0.78) return i;
  }
  return [...Array(xy.length / 2).keys()].find((i) => !inlets.has(i));
}

async function play(node = somewhere(), yours = true, seed = Math.random() * 2 ** 31 | 0) {
  if (busy) return;
  busy = true;
  firstVisit = false;
  city.canvas.classList.remove('pick');
  city.drift = false;
  city.rays();
  city.dots.show([], 0, 300);
  city.dimTo = 0;
  label([]);
  actions([]);
  const leak = at(node), found = investigate(node, seed);

  tell(yours ? 'You burst this pipe.' : 'This pipe just burst.');
  city.burst.set(leak, 1);
  fly({ x: leak[0], y: leak[1], dist: 1250, pitch: 0.62 }, 1700);
  await wait(3600);

  // The marker disappears before Atlas starts.
  const c = await found;
  city.burst.set(null, 0);
  city.dimTo = 1;
  const suspects = [...Array(xy.length / 2).keys()].filter((i) => !inlets.has(i));
  tell("Atlas can't see it.", `${suspects.length.toLocaleString('en-US')} places it could be`);
  fly({ ...START, y: -2900, dist: 6000, pitch: 0.82 }, 2000);
  await wait(500);
  city.dots.show(suspects, 0, 1100);
  await wait(3100);

  let heard = 0, left = suspects.length;
  tell('It reads the clues.', `${left.toLocaleString('en-US')} places left`);
  await wait(500);
  for (const [k, beat] of c.beats.entries()) {
    const fresh = beat.heard - heard;
    for (let i = heard; i < beat.heard; i++) city.ping(i, (i - heard) / fresh * 550);
    heard = beat.heard;
    await wait(600);
    const last = k === c.beats.length - 1;
    // An early clue can widen the search again; only show it when it narrows.
    if (beat.likely.length < left || last) {
      left = beat.likely.length;
      city.dots.show(beat.likely, last || left < 120 ? 1 : 0, 450);
      $('sub').textContent = `${left.toLocaleString('en-US')} ${left === 1 ? 'place' : 'places'} left`;
    }
    await wait(450);
  }
  await wait(700);

  let hit = -1;
  for (let k = 0; k < c.stops.length && hit < 0; k++) {
    const spot = at(c.stops[k]);
    city.dots.show([c.stops[k]], 1, 500);
    fly({ x: spot[0], y: spot[1], dist: 1500, pitch: 0.7 }, k ? 1300 : 1900);
    label([[spot, 'Crew']]);
    tell(k ? 'Not there. Trying the next spot.' : 'It sends a crew here.');
    await wait(k ? 2300 : 2900);
    if (far(spot, leak) <= HEARING) hit = k;
  }
  finish(c, leak, hit);
}

function finish(c, leak, hit) {
  const guess = at(c.stops[Math.max(0, hit)]), off = far(guess, leak);
  city.dimTo = 0.55;
  city.burst.set(leak, 1);
  city.dots.show([c.stops[Math.max(0, hit)]], 1, 400);
  const mid = { x: (guess[0] + leak[0]) / 2, y: (guess[1] + leak[1]) / 2 };
  fly({ ...mid, dist: Math.max(1150, off * 2.6), pitch: 0.8 }, 1300);
  const exact = off < 5;
  const above = leak[1] >= guess[1];
  label(exact ? [[leak, 'The burst']] : [[guess, "Atlas's guess", above], [leak, 'The burst', !above]]);
  if (hit < 0) tell('Atlas missed this one.', `Its best guess was ${distance(off)} away.`);
  else tell('Found it.', exact ? 'Atlas picked the exact spot.' : `Atlas's ${['first', 'second', 'third'][hit]} guess was ${distance(off)} away.`);
  city.drift = !calm;
  const again = ['Break another', restart, true];
  actions(hit < 0 ? [again] : [again, ['How did it know?', () => explain(c, leak, guess)]]);
}

function explain(c, leak, guess) {
  const top = [...c.surprise.keys()].sort((a, b) => Math.abs(c.surprise[b]) - Math.abs(c.surprise[a])).slice(0, 5);
  const pts = top.map((i) => [sensors[2 * i], sensors[2 * i + 1]]);
  const reach = Math.max(...pts.map((p) => far(p, guess)));
  city.burst.set(leak, 0.35);
  city.dimTo = 1;
  city.rays(pts, guess);
  fly({ x: guess[0], y: guess[1], dist: Math.max(2200, reach * 2.7), pitch: 0.95 }, 1500);
  label(pts.map((p, k) => [p, `Sensor ${k + 1}`]));
  tell('These 5 sensors changed the most.', 'Atlas looked for the one place that explains all 80 sensors at once. In 1,200 test bursts, it got there within three guesses 9 times out of 10.');
  actions([['Break another', restart, true]]);
}

function restart() {
  city.rays();
  label([]);
  city.burst.set(null, 0);
  city.dots.show([], 0, 400);
  city.dimTo = 0;
  fly(START, 1500);
  tell(`${touch ? 'Tap' : 'Click'} any street.`, 'Try to beat it.');
  ask();
}

// ---- pointer: a click picks a street, a drag turns the city
function pointer() {
  const c = city.canvas;
  let down = null;
  c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => {
    lastTouch = city.now;
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 7) return;
    down = { x: e.clientX, y: e.clientY, moved: true };
    if (!city.flight && (!busy || $('acts').childElementCount)) {
      city.view.az -= dx * 0.004;
      city.view.pitch = Math.min(1.35, Math.max(0.3, city.view.pitch + dy * 0.003));
    }
  });
  c.addEventListener('pointerup', (e) => {
    const click = down && !down.moved;
    down = null;
    if (!click || busy) return;
    const p = city.pick(e.clientX, e.clientY);
    if (!p) return;
    let best = -1, bd = 450;
    for (let i = 0; i < xy.length / 2; i++) { const d = far(at(i), p); if (d < bd && !inlets.has(i)) { bd = d; best = i; } }
    if (best >= 0) play(best);
  });
  c.addEventListener('pointercancel', () => { down = null; });
  c.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!city.flight && (!busy || $('acts').childElementCount)) city.view.dist = Math.min(6500, Math.max(700, city.view.dist * Math.exp(e.deltaY * 0.001)));
  }, { passive: false });
}

let firstVisit = true;
function advance(dt) {
  city.draw(dt);
  for (const t of timers.filter((t) => t.t <= city.now)) t.done();
  timers = timers.filter((t) => t.t > city.now);
  placeLabels();
  // Nobody has touched anything: show them.
  if (!busy && firstVisit && city.now - lastTouch > 9000) play(undefined, false);
}

async function main() {
  const [data, pipes] = await Promise.all([loadCity('data/city.bin'), fetch('data/pipes.bin').then((r) => r.arrayBuffer())]);
  xy = new Float32Array(pipes, 8, new DataView(pipes).getUint32(0, true) * 2);
  city = new City($('city'), data);
  city.addDots(xy);
  city.addBurst();
  addEventListener('resize', () => city.resize());
  if (debug) window.__atlas = { city, advance, play, somewhere, near: (x, y) => [...Array(xy.length / 2).keys()].sort((a, b) => far(at(a), [x, y]) - far(at(b), [x, y]))[0], investigate, state: () => ({ busy, tier: city.tier, dpr: city.dpr, tris: city.r.info.render.triangles }) };
  else {
    let last = performance.now();
    city.r.setAnimationLoop((t) => {
      const ms = t - last;
      last = t;
      if (ms < 1000) city.adapt(ms);
      advance(Math.min(250, Math.max(0, ms)));
    });
  }
  const e = await engineReady;
  inlets = new Set(e.inlets);
  sensors = e.sensors;
  city.addSensors(sensors);
  pointer();
  ask();
  if (debug) window.__atlas.ready = true;
}

main().catch((err) => {
  console.error(err);
  $('title').textContent = "Atlas couldn't start.";
  $('sub').textContent = 'It needs a recent browser with 3D graphics turned on.';
  $('acts').replaceChildren();
});
