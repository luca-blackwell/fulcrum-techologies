// The labs on this page run the same engine as the demo.
import { CITIES, HOME, cityOf } from '../js/cities.js';
import { fingerprint, readCode } from '../js/code.js';
import { HOURS } from '../js/core.js';
import { Engine } from '../js/engine.js';
import { clock, fit, num, readRoads, total } from '../js/facts.js';
import { RECEIPTS } from '../js/receipts.js';
import { SEALS } from '../js/seals.js';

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
const ready = () => (opened ??= engine.open(HOME));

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

// ---- against the real counts

async function sealed(name) {
  const r = await fetch(`../${name}`, { integrity: SEALS[name] });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}

/** One dot a road: counted cars to the right, cars in Atlas upwards. */
function scatter(canvas, held, roads) {
  const w = canvas.clientWidth, h = canvas.clientHeight, px = Math.min(2, devicePixelRatio || 1), g = canvas.getContext('2d');
  canvas.width = w * px;
  canvas.height = h * px;
  g.scale(px, px);
  const lo = Math.log(50), hi = Math.log(Math.max(...held.flatMap((r) => [r[1], r[2]])) * 1.2), left = 58, foot = h - 44, top = 14, right = w - 14;
  const at = (n) => (Math.log(Math.max(50, n)) - lo) / (hi - lo), x = (n) => left + at(n) * (right - left), y = (n) => foot - at(n) * (foot - top);
  g.font = '12px Inter, system-ui, sans-serif';
  for (const n of [100, 1000, 10000]) {
    g.strokeStyle = '#1f2433';
    g.beginPath();
    g.moveTo(x(n), top); g.lineTo(x(n), foot); g.moveTo(left, y(n)); g.lineTo(right, y(n));
    g.stroke();
    g.fillStyle = '#8b90a0';
    g.textAlign = 'center';
    g.fillText(num(n), x(n), foot + 18);
    g.textAlign = 'right';
    g.fillText(num(n), left - 8, y(n) + 4);
  }
  g.textAlign = 'center';
  g.fillText('Counted, cars in the busiest hour', (left + right) / 2, h - 6);
  g.save();
  g.translate(12, (top + foot) / 2);
  g.rotate(-Math.PI / 2);
  g.fillText('In Atlas', 0, 0);
  g.restore();
  g.strokeStyle = '#f2f3f5';
  g.beginPath();
  g.moveTo(x(50), y(50)); g.lineTo(right, top);
  g.stroke();
  for (const [i, real, ours] of held) {
    g.fillStyle = roads[i].cls === 0 ? 'rgba(255,181,71,.85)' : 'rgba(110,160,255,.75)';
    g.beginPath();
    g.arc(x(real), y(ours), 3.2, 0, 7);
    g.fill();
  }
}

async function counts(city) {
  const [check, hard, map] = await Promise.all(['check.json', 'streets.json', 'roads.bin'].map((f) => sealed(`data/${city}/${f}`)));
  const { used, held } = JSON.parse(new TextDecoder().decode(check)), whole = fit(JSON.parse(new TextDecoder().decode(hard)).held), roads = readRoads(map), off = (v) => `${Math.round(v * 100)}%`;
  const all = fit(held), street = fit(held.filter((r) => roads[r[0]].cls > 0)), geh = held.filter(([, a, b]) => Math.sqrt(2 * (a - b) ** 2 / (a + b)) < 5).length / held.length;
  scatter($('c-chart'), held, roads);
  rows($('c-out'), [
    ['Counted roads used to set the traffic', num(used)],
    ['Counted roads hidden from it, shown here', num(all.roads)],
    ['How much of the difference between them Atlas explains', off(all.explained), 'good'],
    ['The same without highways', off(Math.max(0, street.explained)), street.explained < 0.5 ? 'bad' : 'good'],
    ['How far off a typical road is', off(all.miss)],
    ['Roads that pass the test traffic engineers use (GEH under 5)', off(geh), 'bad'],
    ['Explained when whole streets are hidden instead', off(Math.max(0, whole.explained)), whole.explained < 0.7 ? 'bad' : 'good'],
    ['How far off a typical road is then', off(whole.miss)],
  ], 'Orange dots are highways and their ramps, blue ones are streets. On the white line, Atlas and the count agree.');
}
for (const [city, { name }] of Object.entries(CITIES)) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'lbtn', textContent: name });
  b.setAttribute('aria-pressed', city === HOME);
  b.addEventListener('click', () => {
    for (const o of $('c-cities').children) o.setAttribute('aria-pressed', o === b);
    counts(city).catch((e) => fail('c-out', e));
  });
  $('c-cities').append(b);
}
new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); counts(HOME).catch((e) => fail('c-out', e)); } }).observe($('lab-counts'));

// ---- single cars

let lastCars = 0;
async function street(smart) {
  const mine = ++lastCars, want = { at: [...await engine.snap(place)] }, c = $('m-chart'), g = c.getContext('2d');
  for (const [id, on] of [['m-usual', !smart], ['m-smart', smart]]) $(id).setAttribute('aria-pressed', on);
  rows($('m-out'), [['Working out where every car goes', '']]);
  const quiet = await engine.street(want, 6, false, false), got = await engine.street(want, 6, true, smart);
  if (mine !== lastCars) return;
  rows($('m-out'), [
    ['Cars on these streets now', num(got.cars)],
    ['Average speed', `${Math.round(got.speed * 2.237)} mph`],
    ['On an ordinary Friday', `${Math.round(quiet.speed * 2.237)} mph`],
    ['Hours lost in ten minutes', num(got.lost), 'bad'],
  ], 'Half a mile around the stadium above, at 10 PM. White cars move, red ones stand still.');
  const frame = async () => {
    if (mine !== lastCars || !c.isConnected) return;
    if (document.hidden || c.getBoundingClientRect().bottom < 0 || c.getBoundingClientRect().top > innerHeight) { setTimeout(frame, 500); return; }
    const { cars, lights } = await engine.drive(1), w = c.clientWidth, h = c.clientHeight, px = Math.min(2, devicePixelRatio || 1), k = Math.min(w, h) / 1700;
    c.width = w * px;
    c.height = h * px;
    g.scale(px, px);
    const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(w / 2 + (x - want.at[0]) * k, h / 2 - (y - want.at[1]) * k, r, 0, 7); g.fill(); };
    g.strokeStyle = '#f2f3f5';
    g.beginPath();
    g.ellipse(w / 2, h / 2, 150 * k, 120 * k, 0, 0, 7);
    g.stroke();
    for (let i = 0; i < lights.length; i += 3) dot(lights[i], lights[i + 1], 2.6, ['#ff4a3d', '#ffb547', '#3ddc84'][lights[i + 2]]);
    for (let i = 0; i < cars.length; i += 4) if (cars[i + 3] >= 0) dot(cars[i], cars[i + 1], 1.5, cars[i + 3] < 1 ? '#ff6b6b' : '#e8ebf5');
    setTimeout(frame, 160);
  };
  frame();
}
for (const [id, smart] of [['m-usual', false], ['m-smart', true]]) $(id).addEventListener('click', () => ready().then(() => street(smart)).catch((e) => fail('m-out', e)));
rows($('m-out'), [['Pick the kind of lights to start', '']]);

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
  const engines = { [HOME]: engine };
  for (const c of new Set(RECEIPTS.map((r) => cityOf(r.code)))) if (!engines[c]) { engines[c] = new Engine(1); await engines[c].open(c); }
  await Promise.all(RECEIPTS.map(async (r, i) => {
    const hours = await Promise.all(engines[cityOf(r.code)].evening(readCode(r.code)));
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
