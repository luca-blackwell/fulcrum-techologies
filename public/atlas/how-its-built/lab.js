// The labs on this page run the same engine as the demo.
import { fingerprint, newSeed, readCode } from '../js/code.js';
import { Engine } from '../js/engine.js';
import { RECEIPTS } from '../js/receipts.js';

const $ = (id) => document.getElementById(id);
const HEARING = 300; // metres; must match engine/src/search.rs
const WORDS = [['burst', 'bursts'], ['blocked road', 'blocked roads']];
const pct = (n, of) => `${Math.round((100 * n) / of)}%`;
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

function rows(el, list, note = '') {
  el.replaceChildren(...list.map(([name, value, cls]) => {
    const row = document.createElement('div'), a = document.createElement('span'), b = document.createElement('span');
    row.className = 'row';
    a.textContent = name;
    b.textContent = value;
    if (cls) b.className = cls;
    row.append(a, b);
    return row;
  }));
  if (note) el.append(Object.assign(document.createElement('p'), { textContent: note, className: 'ms' }));
}

/** Only one lab at a time: they share the engine. */
function lab(buttons, run, out) {
  for (const [id, arg] of buttons) $(id).addEventListener('click', async () => {
    document.querySelectorAll('.lbtn').forEach((b) => { b.disabled = true; });
    try { await run(arg); } catch (err) {
      console.error(err);
      rows($(out), [['Stopped', 'Reload the page to try again', 'bad']]);
    }
    document.querySelectorAll('.lbtn').forEach((b) => { b.disabled = false; });
  });
}

let engine, maps;
const ready = () => (maps ? null : (engine = new Engine()).open().then((r) => { maps = r.maps; }));
const at = (list, i) => [list[2 * i], list[2 * i + 1]];
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---- hide and seek

const seen = [[], []];
let kind = 0;

function draw() {
  const c = $('f-map'), w = c.clientWidth, h = c.clientHeight, px = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d');
  c.width = w * px;
  c.height = h * px;
  g.scale(px, px);
  if (!maps) return;
  const { places, sensors } = maps[kind];
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < places.length; i += 2) {
    x0 = Math.min(x0, places[i]); x1 = Math.max(x1, places[i]);
    y0 = Math.min(y0, places[i + 1]); y1 = Math.max(y1, places[i + 1]);
  }
  const k = Math.min((w - 40) / (x1 - x0), (h - 40) / (y1 - y0));
  const to = ([x, y]) => [w / 2 + (x - (x0 + x1) / 2) * k, h / 2 - (y - (y0 + y1) / 2) * k];
  const dot = (p, r, fill) => { const [x, y] = to(p); g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  for (let i = 0; i < places.length / 2; i++) dot(at(places, i), 1, '#262d40');
  for (let i = 0; i < sensors.length / 2; i++) dot(at(sensors, i), 2.4, '#4d5f8f');
  for (const r of seen[kind]) {
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.beginPath(); g.moveTo(...to(r.spot)); g.lineTo(...to(r.guess)); g.stroke();
    dot(r.spot, 4.5, '#ff6b6b');
    dot(r.guess, 2.5, '#fff');
  }
}

function tally(left) {
  const s = seen[kind], n = s.length, [one, many] = WORDS[kind];
  const count = (f) => s.filter(f).length;
  rows($('f-out'), [
    [`${n === 1 ? one : many} hidden so far`, String(n)],
    ['Found within three guesses', `${count((r) => r.hit >= 0)} of ${n}`, 'good'],
    ['Found on the first guess', `${count((r) => r.hit === 0)} of ${n}`],
    ['Right when 90% sure', pct(count((r) => r.sure), n)],
    ['Places left after 5 sensors', String(Math.round(mean(s.map((r) => r.left[0]))))],
    ['Places left after all 80', String(Math.round(mean(s.map((r) => r.left[1]))))],
    ['Time to make each break', `${Math.round(mean(s.map((r) => r.city)))} ms`],
    ['Time to think, per step', `${mean(s.map((r) => r.think)).toFixed(1)} ms`],
  ], left ? `${left} to go` : 'With this few tests the scores jump around. Press again to add more.');
}

lab([['f-pipe', [0, 20]], ['f-road', [1, 10]]], async ([k, n]) => {
  kind = k;
  rows($('f-out'), [['Loading the engine', '…']]);
  await ready();
  const map = maps[kind], barred = new Set(map.barred), count = map.places.length / 2;
  for (let i = 1; i <= n; i++) {
    let place;
    do place = newSeed() % count; while (barred.has(place));
    const a = await engine.solve({ kind, place, seed: newSeed() });
    const spot = at(map.places, place), last = a.beats.at(-1).likely;
    seen[kind].push({
      spot, guess: at(map.places, a.stops[0]),
      hit: [...a.stops].findIndex((v) => far(at(map.places, v), spot) <= HEARING),
      sure: last.includes(place), left: [a.beats[0].likely.length, last.length], city: a.cityMs, think: a.thinkMs,
    });
    draw();
    tally(n - i);
  }
}, 'f-out');
rows($('f-out'), [['Press a button to start', '']]);
addEventListener('resize', draw);

// ---- check our answers

lab([['p-run', null]], async () => {
  const list = RECEIPTS.map((r) => [r.code, `ours ${r.print}`]);
  const show = (note) => rows($('p-out'), list, note);
  show('Working…');
  await ready();
  let same = 0;
  for (const [i, r] of RECEIPTS.entries()) {
    const mine = await fingerprint(await engine.solve(readCode(r.code)));
    const ok = mine === r.print;
    same += ok;
    list[i] = [r.code, `ours ${r.print} · yours ${mine} · ${ok ? 'same' : 'different'}`, ok ? 'good' : 'bad'];
    show('Working…');
  }
  show(`${same} of ${RECEIPTS.length} match on this device.`);
}, 'p-out');
rows($('p-out'), RECEIPTS.map((r) => [r.code, `ours ${r.print}`]));

// ---- damaged maps

const sent = { refused: 0, safe: 0, stopped: 0 };
function report(last) {
  rows($('s-out'), [
    ['Damaged files sent', String(sent.refused + sent.safe + sent.stopped)],
    ['Refused', String(sent.refused), 'good'],
    ['Accepted, because the damage left every number in range. The search still ran', String(sent.safe)],
    ['Engine crashed', String(sent.stopped), sent.stopped ? 'bad' : 'good'],
  ], last);
}
lab([['s-run', null]], async () => {
  await ready();
  for (let i = 0; i < 50; i++) {
    const { how, result } = await engine.attack(newSeed());
    sent[result]++;
    report(`Last one: ${how}`);
  }
}, 's-out');
report();
