// The labs on this page run the same engine as the demo.
import { fingerprint, readCode } from '../js/code.js';
import { HOURS } from '../js/core.js';
import { Engine } from '../js/engine.js';
import { clock, num, total } from '../js/facts.js';
import { RECEIPTS } from '../js/receipts.js';

const $ = (id) => document.getElementById(id);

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

/** values = [height, label under the bar, label above it]. */
function bars(canvas, values, top) {
  const w = canvas.clientWidth, h = canvas.clientHeight, px = Math.min(2, devicePixelRatio || 1), g = canvas.getContext('2d');
  canvas.width = w * px;
  canvas.height = h * px;
  g.scale(px, px);
  g.textAlign = 'center';
  const step = w / values.length, high = h - 52;
  values.forEach(([v, below, above], i) => {
    const x = step * (i + 0.5), tall = v === null ? 0 : Math.max(2, v / top * high), bar = Math.min(44, step * 0.62);
    g.fillStyle = v === null ? '#1a1e2a' : '#ff6b6b';
    g.beginPath();
    g.roundRect(x - bar / 2, h - 26 - (tall || 2), bar, tall || 2, Math.min(5, bar / 3));
    g.fill();
    g.font = '12px Inter, system-ui, sans-serif';
    g.fillStyle = '#8b90a0';
    if (below) g.fillText(below, x, h - 8);
    g.fillStyle = '#f2f3f5';
    if (above && v !== null) g.fillText(above, x, h - 33 - tall);
  });
}

const engine = new Engine();
let opened = null;
const ready = () => (opened ??= engine.open());

function fail(out, err) {
  console.error(err);
  rows($(out), [['Stopped', 'Reload the page to try again', 'bad']]);
}

/** A button that runs one lab and can't be pressed twice. */
const button = (id, out, run) => $(id).addEventListener('click', async () => {
  $(id).disabled = true;
  try { await ready(); await run(); } catch (err) { fail(out, err); }
  $(id).disabled = false;
});

// ---- one game night

const PLACES = [['Midtown', [2560, -900]], ['Near Georgia State', [2000, -4770]], ["Next to the real one", [880, -4210]], ['West side', [-240, 270]]];
const SWITCH = { 'e-trains': 'moreTrains', 'e-linger': 'linger', 'e-full': 'fullCars', 'e-signs': 'signs', 'e-later': 'later' };
let place = PLACES[0][1], run = 0, waiting = 0;
const choice = () => ({ at: place, seats: +$('e-seats').value, ...Object.fromEntries(Object.entries(SWITCH).filter(([id]) => $(id).checked).map(([id, k]) => [k, true])) });

async function evening() {
  const mine = ++run, want = choice(), lost = Array(HOURS).fill(null);
  $('e-seatsv').textContent = num(want.seats);
  const draw = () => {
    const top = Math.max(300, ...lost.map((v) => v || 0));
    bars($('e-chart'), lost.map((v, h) => [v, clock(h).replace('Midnight', '12 AM'), v === null ? '' : num(v)]), top);
  };
  await ready();
  want.at = [...await engine.snap(want.at)];
  const plan = await engine.plan(want);
  if (mine !== run) return;
  const list = await Promise.all(engine.evening(want).map((p, h) => p.then((v) => { lost[h] = v.lost; if (mine === run) draw(); return v; })));
  if (mine !== run) return;
  rows($('e-out'), [
    ['Hours lost by other drivers', num(total(list)), 'bad'],
    ['Fans on the train', `${Math.round(plan.train * 100)}%`],
    ['Cars', num(plan.cars)],
    ['Average walk from the car', `${Math.round(plan.parkWalk)} minutes`],
    ['Time anyone could still save by switching', `${(100 * Math.max(...list.map((h) => h.gap))).toFixed(2)}%`],
  ]);
}
const again = () => { clearTimeout(waiting); $('e-seatsv').textContent = num(+$('e-seats').value); waiting = setTimeout(() => evening().catch((e) => fail('e-out', e)), 200); };

for (const [name, at] of PLACES) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'lbtn', textContent: name });
  b.setAttribute('aria-pressed', at === place);
  b.addEventListener('click', () => {
    place = at;
    for (const o of $('e-places').children) o.setAttribute('aria-pressed', o === b);
    again();
  });
  $('e-places').append(b);
}
for (const id of ['e-seats', ...Object.keys(SWITCH)]) $(id).addEventListener('input', again);

// Start when it comes into view, not before.
new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); again(); } }).observe($('lab-evening'));

// ---- 40 nights

button('n-run', 'n-out', async () => {
  const want = choice();
  want.at = [...await engine.snap(want.at)];
  const got = [];
  await Promise.all(Array.from({ length: 40 }, (_, n) => engine.estimate(want, n + 1).then((v) => {
    got.push(v);
    const s = [...got].sort((a, b) => a - b);
    bars($('n-chart'), s.map((x) => [x, '', '']), s.at(-1));
    rows($('n-out'), [
      ['Nights so far', String(s.length)],
      ['Easiest night', `${num(s[0])} hours`, 'good'],
      ['Middle night', `${num(s[s.length >> 1])} hours`],
      ['Worst night', `${num(s.at(-1))} hours`, 'bad'],
    ]);
  })));
});
rows($('n-out'), [['Press the button to start', '']]);

// ---- check our answers

button('p-run', 'p-out', async () => {
  const list = RECEIPTS.map((r) => [r.code, `ours ${r.print}`]);
  rows($('p-out'), list, 'Working…');
  let same = 0;
  await Promise.all(RECEIPTS.map(async (r, i) => {
    const hours = await Promise.all(engine.evening(readCode(r.code)));
    const mine = await fingerprint(hours.flatMap((h) => [h.lost, ...h.with])), ok = mine === r.print;
    same += ok;
    list[i] = [`${r.code} · ${num(total(hours))} hours`, `ours ${r.print} · yours ${mine} · ${ok ? 'same' : 'different'}`, ok ? 'good' : 'bad'];
    rows($('p-out'), list, 'Working…');
  }));
  rows($('p-out'), list, `${same} of ${RECEIPTS.length} match on this device.`);
});
rows($('p-out'), RECEIPTS.map((r) => [r.code, `ours ${r.print}`]));

// ---- damaged maps

const sent = { refused: 0, safe: 0, stopped: 0 };
function report(last) {
  rows($('s-out'), [
    ['Damaged files sent', String(sent.refused + sent.safe + sent.stopped)],
    ['Refused', String(sent.refused), 'good'],
    ['Accepted, because the damage left every number in range. The traffic still ran', String(sent.safe)],
    ['Engine crashed', String(sent.stopped), sent.stopped ? 'bad' : 'good'],
  ], last);
}
button('s-run', 's-out', () => Promise.all(Array.from(crypto.getRandomValues(new Uint32Array(50)), (seed) => engine.attack(seed).then(({ how, result }) => {
  sent[result]++;
  report(`Last one: ${how}`);
}))));
report();
