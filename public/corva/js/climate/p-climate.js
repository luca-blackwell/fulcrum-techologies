// The building monitor: temperature and wifi in every room of a hotel floor, one
// room's air conditioner with its controls, and what Corva does when a room gets
// warm. The model, the search for the cause and the booking are in model.js.

import { db, person, esc, fmtTime, fmtMoney, sameDay, TODAY } from '../data.js';
import { part } from '../biz.js';
import { ic, avatar, toast } from '../ui.js';
import { fieldApi } from '../field.js';
import { decide, setting, agent } from '../ai/team.js';
import { ready } from '../ai/actions.js';
import * as M from './model.js';
import { unitView, makeAir } from './unit.js';

let X, raf = 0, last = 0, air = null, slow = 0, timers = [];
const V = { id: '214', c: false, show: 9, what: 'temp' }; // show: how much of the investigation is on screen, 9 is all
export const bind = (c) => { X = c; ready(); M.open(); };
export const leave = () => { cancelAnimationFrame(raf); raf = 0; if (timers.length) { timers.forEach(clearTimeout); timers = []; V.show = 9; V.what = 'temp'; } };
// Something changed somewhere: redraw the words, never the unit under someone's finger.
export const hold = (e) => { if (e.type !== 'sync.log' && X.mb().querySelector('#cu')) { head(); side(); floor(); } return true; };

const deg = (f) => Math.round(V.c ? (f - 32) / 1.8 : f), D = (f) => `${deg(f)}°`;
const $ = (q) => X.mb().querySelector(q);
const first = (id) => person(id)?.name.split(' ')[0] || 'a technician';
const NEXT = { mode: ['cool', 'heat', 'fan'], fan: ['auto', 'low', 'medium', 'high'], air: ['swing', 'down'] };
const WORD = { cool: 'Cool', heat: 'Heat', fan: 'Fan only', auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', swing: 'Swing', down: 'Straight down' };
const still = matchMedia('(prefers-reduced-motion:reduce)');

const head = () => X.header('Building monitor', '<span class="muted">Lakeside Hotels, second floor</span>');

export function page() {
  leave();
  head();
  X.mb().innerHTML = `<div class="dash clim"><div class="cl2"><div class="cl-c">
    <section class="cu" id="cu" aria-label="Air conditioner control">${unitView.split('<div class="cu-sp">')[0]}
      <div class="cu-h"><b id="c-room"></b><span class="sp"></span><div class="cu-seg" role="group" aria-label="Units"><button data-u="f">°F</button><button data-u="c">°C</button></div><button class="cu-pow" id="c-pow" aria-label="Power">${ic('power')}</button></div>
      <div class="cu-sp"></div>
      <div class="cu-now"><strong id="c-now"></strong><span id="c-say"></span></div>
      <div class="cu-set"><button class="cu-pm" id="c-dn" aria-label="Cooler">−</button><div class="cu-sl"><input type="range" id="c-sl" aria-label="Set temperature"><i></i><u></u><b id="c-set"></b></div><button class="cu-pm" id="c-up" aria-label="Warmer">+</button></div>
      <div class="cu-t">${[['mode', 'Mode', 'snow'], ['fan', 'Fan', 'fan'], ['air', 'Air', 'air'], ['eco', 'Eco', 'leaf']].map(([k, l, i]) => `<button data-k="${k}">${ic(i)}<span>${l}</span><b></b></button>`).join('')}</div>
      <div class="cu-f"><span id="c-kw"></span><span class="sp"></span><span>Simulated. 1 second is ${M.LIVE} minutes</span></div>
    </section>
    <div class="card" id="c-chart"></div></div>
    <div class="cl-c"><div class="card" id="c-floor"></div><div class="card" id="c-story"></div></div></div>
    <p class="muted cl-note">This hotel and its sensors are simulated. In a real building, Corva would read the equipment and the network through their makers' own systems, where the maker allows it.</p></div>`;
  air = makeAir($('#c-air'));
  X.mb().querySelectorAll('[data-u]').forEach((b) => (b.onclick = () => { V.c = b.dataset.u === 'c'; range(); all(); }));
  $('#c-pow').onclick = () => set({ on: !cur().on });
  $('#c-dn').onclick = () => nudge(-1); $('#c-up').onclick = () => nudge(1);
  $('#c-sl').oninput = (e) => set({ set: V.c ? e.target.value * 1.8 + 32 : +e.target.value });
  X.mb().querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { const r = cur(), k = b.dataset.k; set(k === 'eco' ? { eco: !r.eco } : { [k]: NEXT[k][(NEXT[k].indexOf(r[k]) + 1) % NEXT[k].length] }); }));
  range(); all(); last = performance.now(); raf = requestAnimationFrame(loop);
}
const cur = () => M.room(V.id);
const lim = () => [deg(M.MIN), deg(M.MAX)];
function range() { const s = $('#c-sl'), [a, b] = lim(); s.min = a; s.max = b; s.step = 1; s.value = deg(cur().set); }
function set(p) { Object.assign(cur(), p); controls(); }
function nudge(n) { const [a, b] = lim(), v = Math.max(a, Math.min(b, deg(cur().set) + n)); set({ set: V.c ? v * 1.8 + 32 : v }); }
function all() { controls(); side(); floor(); chart(); }
const starved = (r) => M.broken() && M.hit().includes(r);

function loop(t) {
  raf = requestAnimationFrame(loop);
  const cu = $('#cu'); if (!cu) return leave();
  const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t; M.tick(dt * M.LIVE);
  if (!cu.offsetParent) return;
  if (!still.matches) breeze(dt);
  if ((slow += dt) > 0.2) { slow = 0; numbers(); chart(); if (still.matches) breeze(1); }
}
function breeze(dt) {
  const r = cur(), fan = { auto: 0.85, low: 0.4, medium: 0.65, high: 1 }[r.fan];
  air(dt, { a: r.on ? fan : 0, heat: r.mode === 'fan' ? 0 : r.mode === 'heat' ? 1 : starved(r) ? -0.12 : -1, swing: r.air === 'swing' });
}

// ---------- the control ----------
function controls() {
  const r = cur(), cu = $('#cu'), [a, b] = lim(), p = (deg(r.set) - a) / (b - a);
  cu.classList.toggle('off', !r.on);
  $('#c-room').textContent = `Room ${r.id}`; $('#c-pow').setAttribute('aria-pressed', r.on);
  const s = $('#c-sl'); s.value = deg(r.set); s.setAttribute('aria-valuetext', `${deg(r.set)} degrees`); s.parentNode.style.setProperty('--p', p.toFixed(4)); $('#c-set').textContent = D(r.set);
  X.mb().querySelectorAll('[data-u]').forEach((x) => { const on = (x.dataset.u === 'c') === V.c; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  X.mb().querySelectorAll('[data-k]').forEach((x) => { const k = x.dataset.k, on = k === 'eco' && r.eco; x.querySelector('b').textContent = k === 'eco' ? (r.eco ? 'On' : 'Off') : WORD[r[k]]; x.classList.toggle('on', on); if (k === 'eco') x.setAttribute('aria-pressed', on); });
  $('.cu-num').textContent = r.on ? D(r.set) : ''; numbers();
}
function numbers() {
  const r = cur(), off = r.temp - r.set, live = $('#c-live');
  $('#c-now').textContent = D(r.temp); $('#cu').style.setProperty('--warm', Math.max(0, Math.min(1, (r.temp - 70) / 9)).toFixed(3));
  $('#c-say').textContent = !r.on ? 'Turned off' : r.mode === 'fan' ? 'Only moving air' : deg(r.temp) === deg(r.set) ? 'Right where it should be' : r.mode === 'cool' && off > 0 ? (starved(r) ? `Set to ${D(r.set)}, not getting there` : `Cooling to ${D(r.set)}`) : r.mode === 'heat' && off < 0 ? `Warming to ${D(r.set)}` : `Waiting for ${D(r.set)}`;
  $('#c-kw').textContent = `Using ${M.power(r).toFixed(2)} kW`;
  if (live) live.textContent = after();
  for (const x of M.rooms) { const b = X.mb().querySelector(`[data-room="${x.id}"]`); if (b) { b.lastChild.textContent = V.what === 'temp' ? D(x.temp) : M.wifi(x); b.classList.toggle('bad', bad(x)); } }
  const n = M.rooms.filter(bad).length, c = $('#c-count'); if (c) c.textContent = n ? `${n} room${n > 1 ? 's' : ''} ${V.what === 'temp' ? 'too warm' : 'too slow'}` : 'All 16 fine';
  const w = $('#c-watch'); if (w) { const v = [D(M.cabinet.temp), D(M.fridge()), D(M.water()), `${Math.min(...M.rooms.map(M.wifi))} Mbps`]; w.querySelectorAll('b').forEach((b, i) => (b.textContent = v[i])); w.children[0].classList.toggle('bad', M.cabinet.temp > 85); w.children[3].classList.toggle('bad', parseInt(v[3], 10) < 100); }
}
const bad = (r) => (V.what === 'temp' ? M.isWarm(r) : M.wifi(r) < 100);
function after() {
  const r = M.room('214'), fast = M.wifi(r), ok = deg(r.temp) <= deg(r.set);
  return ok && fast > 150 ? `All five rooms are cool again, and the wifi is back to ${fast} Mbps. One visit did it.` : `Room 214 is at ${D(r.temp)} and cooling. Its wifi is at ${fast} Mbps.`;
}

// ---------- the monitor ----------
function floor() {
  const L = M.open(), wide = V.show >= 6 && V.show < 9, five = M.hit();
  const cell = (r) => `<button data-room="${r.id}" class="${r.id === V.id ? 'sel' : ''} ${wide && five.includes(r) ? 'linked' : ''}" aria-pressed="${r.id === V.id}"><span>${r.id}</span><strong></strong></button>`;
  $('#c-floor').innerHTML = `<h3><div class="cl-tabs" role="group" aria-label="What to show">${[['temp', 'Temperature'], ['wifi', 'Wifi speed']].map(([k, l]) => `<button data-w="${k}" class="${V.what === k ? 'on' : ''}" aria-pressed="${V.what === k}">${l}</button>`).join('')}</div><span class="sp"></span><span class="muted" style="font-weight:400" id="c-count"></span></h3>
  <div class="cl-fl">${L.slice(0, 8).map(cell).join('')}<em>${V.what === 'temp' ? 'Corridor' : 'Corridor, speeds in Mbps'}</em>${L.slice(8).map(cell).join('')}</div>
  <div class="cl-w" id="c-watch">${['Network cabinet', 'Kitchen fridge', 'Hot water', 'Slowest wifi'].map((l) => `<div><span>${l}</span><b></b></div>`).join('')}</div>`;
  X.mb().querySelectorAll('[data-room]').forEach((b) => (b.onclick = () => pick(b.dataset.room)));
  X.mb().querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => { V.what = b.dataset.w; floor(); }));
  numbers();
}
function pick(id) { if (id === V.id) return; V.id = id; range(); controls(); chart(); X.mb().querySelectorAll('[data-room]').forEach((b) => { const on = b.dataset.room === id; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); }
// Brings the unit and the rooms back into view, so nobody misses them changing.
function look() { if (X.mb().scrollTop > 40) X.mb().scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' }); }

// ---------- the story ----------
function side() {
  const ph = M.phase(), box = $('#c-story'), known = ph !== 'found' || V.show < 9, n = (i) => known && V.show >= i;
  const five = M.hit(), r = M.room('214'), a = M.act(), j = M.job(), F = M.FIX, money = X.role().money, tech = j?.techId, told = n(9) && ph !== 'found';
  const when = (iso) => `${sameDay(iso, TODAY) ? 'today' : new Date(iso).toLocaleDateString('en-US', { weekday: 'long' })} at ${fmtTime(iso)}`;
  // Steps show up as they happen, so the ending stays a surprise.
  const st = (k, done, on, title, body) => (!done && !on ? '' : `<li class="${done ? 'done' : 'on'}"><i>${done ? ic('check') : k}</i><div><b>${title}</b>${body}</div></li>`);
  const guess = M.cause(five.map((x) => x.id)).filter((g, i) => !i || g.pipe == null), pc = (p) => (p < 0.01 ? '<1' : Math.min(99, Math.round(p * 100)));
  const plan = ph === 'waiting' ? `<p>${money ? `The repair is ${fmtMoney(F.price)}, and Building watch can book up to ${fmtMoney(setting(agent('climate')).limit)} on its own${setting(agent('climate')).level < 2 ? ' only when it may act alone' : ''}.` : 'Building watch can\'t decide this one.'} So it asks you first.</p><div class="r"><button class="btn pri" id="c-yes">Book it</button><button class="btn" id="c-no">Not now</button></div>`
    : j ? `<div class="cl-who">${tech ? avatar(person(tech).name, 26) : ''}<div><b>${esc(person(tech)?.name || 'Not assigned yet')}, ${when(j.start)}</b><p>${a?.data.after ? 'Already at the hotel for room 412, so no extra drive.' : 'Has the right skill and is free then.'}</p></div></div><p class="cl-part">${ic('box')}${esc(part(F.sku).name)}, ${db.stock[F.sku] ?? 0} in stock</p>${money ? `<p>One repair for ${fmtMoney(F.price)}. A visit to each of the five rooms would have been ${fmtMoney(F.single * five.length)}, and fixed nothing.</p>` : '<p>One repair, instead of a visit to each of the five rooms.</p>'}` : '';
  const pill = { found: ['cancelled', 'Room 214 is warm'], waiting: ['in_progress', 'Waiting for a yes'], booked: ['scheduled', 'Repair booked'], onsite: ['scheduled', 'Being fixed'], fixed: ['done', 'Fixed'] }[told ? ph : 'found'];
  box.innerHTML = `<h3>What Corva found<span class="sp"></span><span class="pill st-${pill[0]}"><i></i>${pill[1]}</span></h3>
  <ol class="cl-st">
    ${st(1, true, true, 'It looks like a broken air conditioner', `<p>Room 214 is set to ${D(r.asked)}, but it climbed to ${D(r.stuck)}.</p>`)}
    ${st(2, n(5), known, n(5) ? 'But the unit is working fine' : 'Checking the unit', `<div class="cl-rd">${M.READINGS.map(([l, v], i) => `<div class="${n(i + 1) ? (i === 3 ? 'odd' : '') : 'wait'}"><span>${l}</span><b>${n(i + 1) ? v : 'Reading…'}</b></div>`).join('')}</div>`)}
    ${st(3, n(8), n(6), 'So it looks at the whole floor', `<p>Five rooms on the same side started warming up at the same time.${n(7) ? ' The network cabinet there is overheating too, so their wifi is slow.' : ''}</p>${n(8) ? `<div class="cl-pb">${guess.map((g, i) => `<div class="${i ? '' : 'lead'}"><span>${g.name}</span><u><i style="width:${Math.max(1, g.p * 100).toFixed(1)}%"></i></u><b>${pc(g.p)}%</b></div>`).join('')}</div>` : ''}`)}
    ${st(4, told && ph !== 'waiting', told, 'One stuck valve on the roof', plan)}
    ${st(5, told && ph === 'fixed', told && ['booked', 'onsite'].includes(ph), 'All five rooms recover', ph === 'fixed' ? `<p id="c-live">${after()}</p>` : ph === 'onsite' ? `<p>${esc(first(tech))} is on the roof now.</p>` : tech ? `<div class="r"><button class="btn pri" id="c-skip">Skip to ${esc(first(tech))}'s visit</button>${tech === 't1' ? '<button class="btn" id="c-phone">Do it on the phone</button>' : ''}</div>` : '')}
  </ol>${known ? '' : '<div class="cl-go"><button class="btn pri" id="c-go">See what Corva does</button></div>'}`;
  const on = (q, f) => { const b = $(q); if (b) b.onclick = f; };
  on('#c-go', run); on('#c-yes', () => decide(a.id, true, X.me().id)); on('#c-no', () => decide(a.id, false, X.me().id));
  on('#c-skip', visit); on('#c-phone', () => { document.querySelector('.views [data-view=field]')?.click(); fieldApi.open(j.id); });
}
// Plays the investigation step by step, then does the real thing.
function run() {
  if (V.show < 9 || M.phase() !== 'found') return;
  const go = (ms, show, f) => timers.push(setTimeout(() => { V.show = show; f?.(); side(); follow(); }, ms));
  V.show = 0; V.what = 'temp'; side(); floor();
  for (let i = 1; i <= 5; i++) go(i * 450, i);
  go(3000, 6, floor); go(5400, 7, () => { V.what = 'wifi'; floor(); }); go(8000, 8, () => { V.what = 'temp'; floor(); });
  go(9800, 9, () => { timers = []; const x = M.handle(); floor(); if (x?.status === 'paused') toast('Building watch is paused. Turn it on again on the AI team page.', { label: 'Open', run: () => X.route('ai') }); });
}
// Keeps the newest step on screen while it plays.
function follow() { const l = $('.cl-st li.on') || [...X.mb().querySelectorAll('.cl-st li.done')].at(-1), m = X.mb(); if (!l) return; const d = l.getBoundingClientRect().bottom + 72 - m.getBoundingClientRect().bottom; if (d > 0) m.scrollBy({ top: d, behavior: still.matches ? 'auto' : 'smooth' }); }
function visit() { M.arrive(); setTimeout(() => { M.finish(); if ($('#cu')) look(); }, still.matches ? 0 : 2200); } // finishes even if they leave the page

// ---------- the chart ----------
function chart() {
  const r = cur(), box = $('#c-chart'), W = 460, H = 118, end = W - 38, pts = [...r.hist.map((p, i) => [(r.hist.length - 1 - i) * M.EVERY + M.left, ...p]), [0, r.temp, r.should]].filter((p) => p[0] <= M.SPAN);
  const vals = pts.flatMap((p) => [p[1], p[2]]), lo = Math.min(...vals) - 2, hi = Math.max(...vals, lo + 8) + 2;
  const x = (age) => end - (age / M.SPAN) * (end - 6), y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16), line = (k, l = pts) => l.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
  if (!box.firstChild) box.innerHTML = `<h3>Last 3 hours<span class="sp"></span><span class="cl-key"><i></i>Room<i class="n"></i>How it should be</span></h3><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Room temperature against what it should be"><path class="ar"/><path class="ex"/><path class="ac"/><circle r="4"/><text class="a" x="${end + 9}"></text><text class="e" x="${end + 9}"></text></svg>`;
  const s = box.querySelector('svg'), q = (k) => s.querySelector(k), gap = Math.abs(y(r.temp) - y(r.should)) > 16;
  s.classList.toggle('bad', M.isWarm(r) && M.broken()); q('.ac').setAttribute('d', line(1)); q('.ex').setAttribute('d', line(2)); q('.ar').setAttribute('d', line(1) + line(2, [...pts].reverse()).replace('M', 'L') + 'Z');
  q('circle').setAttribute('cx', end); q('circle').setAttribute('cy', y(r.temp));
  q('.a').setAttribute('y', y(r.temp) + 4); q('.a').textContent = D(r.temp); q('.e').setAttribute('y', y(r.should) + 4); q('.e').textContent = gap ? D(r.should) : '';
}

export const climateApi = { pick, run, visit, set, room: cur, phase: M.phase };
