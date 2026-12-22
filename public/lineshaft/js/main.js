// Lineshaft: ties the engine, the planner, the 3D floor and the panels together.
import { MACHINES, GROUPS, SEATS, T0, WEEK, ITEMS, MODELS, ROUTE, COMPANY, seedLots } from './data.js';
import { ORDERS, LOTS, PRIO } from './orders.js';
import { freshState, compile, run, advance, NM } from './engine.js';
import { doNothing, search, outRate } from './planner.js';
import { solveAll } from './plan-pool.js';
import { decide, PEOPLE, TWO_PEOPLE_OVER } from './policy.js';
import { Ledger } from './ledger.js';
import { createScene } from './scene.js';
import { Gantt } from './gantt.js';
import { personAt, life, serial, machineName } from './trace.js';
import { openPanel, closePanel, panelTick } from './panels.js';
import { openingCard, runTour } from './tour.js';
import { esc, money, num, when, clock, dayName, clamp, plural } from './util.js';

const $ = (s) => document.querySelector(s);
const FRIDAY = 18 * 1440 + 22 * 60 - 1; // the last open minute of the week, on the clock
const START = T0 + 960 + 220, TOUR_T = START + 40, BUDGET = 1400;
export const app = { st: null, plan: null, t: START, playing: true, speed: 1, events: [], fixedSpend: 0, alt: null, showAlt: false, job: 0, own: false, log: new Ledger(), tour: false, sel: null, reveal: null };

// ---------------------------------------------------------------- state
export function reset(own = null) {
  app.job++;
  if (own) {
    app.st = freshState(own.orders, seedLots(own.orders).map((l) => ({ ...l, wall: 14 * 1440, qty: l.qty })));
    app.st.t = T0;
    const r = search(app.st, { budget: 900 }); app.plan = r.res; app.t = T0 + 30;
  } else { app.st = freshState(ORDERS, LOTS); app.plan = run(compile(app.st), PRIO, { full: true }); app.t = START; }
  Object.assign(app, { events: [], fixedSpend: 0, alt: null, showAlt: false, own: !!own, sel: null, speed: 1, playing: true, log: new Ledger() });
  $('#where').textContent = own ? 'Your orders, our factory' : `${COMPANY.name}, ${COMPANY.city}`;
  $('#sheet').hidden = $('#card').hidden = $('#ab').hidden = true; mark(null);
  app.log.add(stamp(), 'Lineshaft', own ? 'Loaded your orders and planned the week' : 'Published the week’s plan');
  show(false); setSpeed(1); setPlay(true); scene.home(900);
}
const stamp = () => when(app.st.cal.wall(app.t));
const cur = () => (app.showAlt && app.alt ? app.alt : app);
export const nowWall = () => cur().st.cal.wall(app.t);
const outsideCost = (s, p) => { let c = 0; s.ops.forEach((o, i) => { if (p.mach[i] === NM) c += o.unit * o.qty * outRate(o.g); }); return c; };
export const totalCost = () => (app.showAlt && app.alt ? app.alt.plan.fees : app.plan.fees + app.fixedSpend + outsideCost(app.st, app.plan));

// Push the current plan to the floor, the schedule, the orders and the counter.
function show(animate = true) {
  const { st, plan } = cur(), late = new Set();
  st.orders.forEach((o, k) => { if (st.cal.end(plan.fin[k]) > o.due + 0.5) late.add(k); });
  app.late = late; app.down = new Map(); app.away = new Map();
  for (const e of app.events) { if (e.m != null) app.down.set(e.m, [e.t, Math.max(e.t, st.machineUp[e.m])]); if (e.s != null) app.away.set(e.s, [e.t, st.seatUp[e.s]]); }
  scene.setPlan(st, plan); scene.view.late = late; scene.view.down = app.down; scene.refreshShelves();
  gantt.set(st, plan, animate); gantt.late = late; gantt.down = app.down;
  countTo(totalCost()); orders();
}
let shown = 0, target = 0, from = 0, cStart = 0;
function countTo(v) { from = shown; target = v; cStart = performance.now(); }
function score(real) {
  const k = clamp((real - cStart) / 1400, 0, 1); shown = from + (target - from) * (1 - (1 - k) ** 3);
  const el = $('#cost'), txt = money(shown); if (el.textContent !== txt) el.textContent = txt;
  const n = app.late.size, waiting = !$('#sheet').hidden && app.pending;
  const saved = app.alt && !app.showAlt && !waiting ? app.alt.plan.fees - target : 0;
  $('#score').classList.toggle('bad', n > 0 && saved < 500);
  const s = (n ? `${plural(n, 'order')} ${saved > 500 ? 'late' : 'will be late'}` : 'Every order ships on time') + (saved > 500 ? `, ${money(saved)} saved` : '');
  if ($('#costs').textContent !== s) $('#costs').textContent = s;
}

function orders() {
  const { st, plan } = cur();
  const list = st.orders.map((o, k) => ({ o, k, end: st.cal.end(plan.fin[k]) })).filter((x) => x.o.due >= (app.own ? 0 : 15 * 1440)).sort((a, b) => a.o.due - b.o.due || a.k - b.k);
  const el = $('#orders'), late = list.filter((x) => app.late.has(x.k)).length;
  el.innerHTML = `<div class="oh"><b>${app.own ? 'Your orders' : 'Orders'}</b><span>${late ? `<i class="r"></i>${late} late` : '<i></i>All on time'}</span></div><ul>${list.map(({ o, k, end }) => {
    const l = app.late.has(k), d = end - o.due;
    return `<li><button data-o="${k}" class="${l ? 'late' : ''}${app.sel === k ? ' on' : ''}"><i></i><span><b>${esc(o.customer)}</b><small>${o.qty} ${esc(o.product || MODELS[o.model].name)}</small></span><em>${l ? '+' + (d >= 1440 ? (d / 1440).toFixed(1) + ' days' : Math.max(1, Math.round(d / 60)) + ' h') : dayName(o.due) + ' ' + clock(o.due).replace(':00', '')}</em></button></li>`;
  }).join('')}</ul>`;
}
$('#orders').onclick = (e) => { const b = e.target.closest('[data-o]'); if (b) orderCard(Number(b.dataset.o)); };

// Highlight something on the floor and in the schedule.
export function mark(m) { scene.view.mark = m?.fn || null; gantt.marked = m?.orders || null; }

// ---------------------------------------------------------------- things that go wrong
// hit: { kind:'machine', m } | { kind:'person', s } | { kind:'delivery', lot }
export async function disrupt(hit, { focus = true } = {}) {
  app.job++; const job = app.job;
  $('#hint').hidden = true; $('#card').hidden = true; closePanel(); app.sel = null; gantt.focus = scene.view.focus = -1; scene.view.pick = -1;
  app.showAlt = false; app.pending = null;
  if (app.t < app.st.t) app.t = app.st.t; // the past is settled
  const wall = app.st.cal.wall(app.t), g = hit.kind === 'machine' ? GROUPS[MACHINES[hit.m].g] : null;
  const until = hit.kind === 'machine' ? wall + g.repair * 60 : hit.kind === 'person' ? (Math.floor(wall / 1440) + 2) * 1440 + 360 : 0;
  // Apply the same trouble to a factory, whichever plan it is following.
  const apply = (s0, p0) => {
    const s = advance(s0, p0, app.t, hit.kind === 'machine' ? { m: hit.m } : hit.kind === 'person' ? { s: hit.s } : null);
    if (hit.kind === 'machine') s.machineUp[hit.m] = Math.max(s.machineUp[hit.m], s.cal.work(until));
    if (hit.kind === 'person') s.seatUp[hit.s] = Math.max(s.seatUp[hit.s], s.cal.work(until));
    if (hit.kind === 'delivery') { let w = s.lots[hit.lot].wall + 2 * 1440; while ((Math.floor(w / 1440) % 7) > 4) w += 1440; s.lots = s.lots.map((l, i) => (i === hit.lot ? { ...l, wall: w } : l)); }
    return s;
  };
  const old = app.alt || { st: app.st, plan: app.plan };
  const st = apply(app.st, app.plan), altSt = apply(old.st, old.plan), before = app.plan;
  app.alt = { st: altSt, plan: doNothing(altSt, old.plan) };
  app.events.push({ t: app.t, m: hit.kind === 'machine' ? hit.m : null, s: hit.kind === 'person' ? hit.s : null });
  app.st = st; app.plan = doNothing(st, before);
  const title = hit.kind === 'machine' ? `${MACHINES[hit.m].name} is down until ${when(until)}` : hit.kind === 'person' ? `${personAt(hit.s, wall)} went home sick` : `The ${ITEMS[st.lots[hit.lot].item].name.toLowerCase()} delivery is two days late`;
  app.log.add(stamp(), 'Factory floor', title);
  const nothing = app.plan;
  app.pending = { title, nothing, hit }; show(true);
  if (hit.kind === 'machine' && focus) scene.focusMachine(hit.m);
  setPlay(false); if (!app.tour) setSpeed(1);
  thinking(title, nothing);
  const hist = [], res = await solveAll(st, before, hit, { budget: BUDGET, onStep: (x) => { if (job !== app.job) return; hist.push(x.best); progress(x, hist, nothing.cost); } });
  if (job !== app.job) return null;
  // Enough time to see that something was worked out, never more than a moment.
  await new Promise((r) => setTimeout(r, Math.max(0, 1500 - res.ms))); if (job !== app.job) return null;
  app.pending = { title, nothing, hit, ...res }; choices();
  return res;
}

function thinking(title, nothing) {
  const n = lateCount(nothing), el = $('#sheet'); el.hidden = false; el.className = 'sheet glass';
  el.innerHTML = `<div class="sh"><div><h2>${esc(title)}</h2><p>${n ? `If nobody acts, <b class="red">${plural(n, 'order')} ${n === 1 ? 'is' : 'are'} late</b> and it costs <b class="red">${money(nothing.fees)}</b>.` : 'No order is affected yet.'}</p></div></div>
    <div class="think"><canvas id="spark" width="900" height="120"></canvas><div class="tl"><span id="tried">Trying other plans…</span><span id="bestn"></span></div></div>`;
  app.pending.shownAt = performance.now();
}
const lateCount = (p) => { let n = 0; app.st.orders.forEach((o, k) => { if (app.st.cal.end(p.fin[k]) > o.due + 0.5) n++; }); return n; };
function progress(x, hist, worst) {
  const c = $('#spark'); if (!c) return;
  $('#tried').textContent = `${num(x.tried)} plans tried`; $('#bestn').textContent = `Best so far ${money(x.best)}`;
  const g = c.getContext('2d'), W = c.width, H = c.height, top = Math.max(worst, 1); g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,0,0,.1)'; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(0, 8); g.lineTo(W, 8); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(0, 8); const f = Math.max(0.02, x.tried / x.total);
  hist.forEach((v, i) => g.lineTo((i + 1) / hist.length * f * W, 8 + (1 - Math.min(1, v / top)) * (H - 16)));
  g.strokeStyle = '#0b0b0c'; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke(); g.lineTo(f * W, H); g.lineTo(0, H); g.closePath(); g.fillStyle = 'rgba(0,0,0,.05)'; g.fill();
}

function choices() {
  const p = app.pending, el = $('#sheet'), top = p.options.slice(0, 3), n = lateCount(p.nothing);
  if (!n && p.options[0].total < 1) {
    el.innerHTML = `<div class="sh"><div><h2>${esc(p.title)}</h2><p>No order is affected. This week’s plan already had room for it.</p></div><button class="btn dark" data-act="0">Carry on</button></div>`;
    return;
  }
  el.className = 'sheet glass ready';
  el.innerHTML = `<div class="sh"><div><h2>${top.length === 1 ? 'One way out' : top.length === 2 ? 'Two ways out' : 'Three ways out'}</h2><p>${esc(p.title)}. Doing nothing costs <b class="red">${money(p.nothing.fees)}</b>.</p></div></div>
    <div class="opts">${top.map((o, i) => {
      const gap = o.total - o.floor;
      return `<article class="opt${i ? '' : ' best'}"><div class="oth"><h3>${esc(o.name)}</h3>${i ? '' : '<span>Cheapest</span>'}</div><p>${esc(o.say)}</p>
      <b class="tot">${money(o.total)}</b><ul><li>${o.late ? `<span class="red">${plural(o.late, 'order')} late</span>` : 'Every order on time'}</li><li>${money(o.spend)} to do it</li><li title="The same plan run through 100 weeks where jobs run long and machines jam">In a rough week: ${money((o.rough?.mid ?? o.fees) + (o.spend - (o.rough ? o.plan.outCost : 0)))}</li></ul>
      <button class="btn ${i ? 'light' : 'dark'}" data-act="${i}">${o.spend > TWO_PEOPLE_OVER ? 'Ask for approval' : 'Approve'}</button>
      <small class="proof" title="Worked out separately: no plan of this kind, however clever, can cost less than this">${gap < 1 ? 'Proven: can’t be done for less' : `Proven minimum: ${money(o.floor)}`}</small></article>`;
    }).join('')}</div>
    <p class="foot">${num(p.tried)} possible weeks simulated in ${(p.ms / 1000).toFixed(1)} seconds, on this device.</p>`;
}
$('#sheet').onclick = (e) => { const b = e.target.closest('[data-act],[data-sign]'); if (!b) return; if (b.dataset.act != null) ask(Number(b.dataset.act)); else sign(b.dataset.sign); };

// Dana runs the floor and asks. Big spending needs a second person.
export function ask(i) {
  const o = app.pending?.options?.[i]; if (!o) return false;
  app.pending.pick = i;
  const v = decide('dana', { type: 'approve_plan', amount: o.spend });
  if (v.ok) { approve(o, PEOPLE.dana.name); return true; }
  app.log.add(stamp(), PEOPLE.dana.name, `Asked to approve “${o.name}” for ${money(o.spend)}`);
  $('#sheet').innerHTML = `<div class="sh"><div><h2>Two people sign for ${money(o.spend)}</h2><p>Anything over ${money(TWO_PEOPLE_OVER)} needs a second person. Dana already asked for this one.</p></div></div>
    <div class="signs"><button class="sig" data-sign="dana"><i>DW</i><span><b>Sign again as Dana</b><small>Operations manager</small></span></button><button class="sig" data-sign="robert"><i class="k">RH</i><span><b>Sign as Robert Hale</b><small>Plant director</small></span></button></div><p class="foot" id="sigr"></p>`;
  return false;
}
export function sign(who) {
  const o = app.pending?.options?.[app.pending.pick]; if (!o) return;
  const v = decide(who, { type: 'approve_plan', amount: o.spend, signed: ['dana'] });
  if (v.ok) return approve(o, `Dana Whitfield and ${PEOPLE[who].name}`);
  app.log.add(stamp(), PEOPLE[who].name, `Refused: tried to approve their own request`);
  $('#sigr').innerHTML = `<b class="red">Refused.</b> Nobody can approve their own request.`;
}
function approve(o, who) {
  const saved = app.alt.plan.fees;
  app.st = o.state; app.plan = o.plan; app.fixedSpend += o.lever; app.pending = null; app.showAlt = false;
  app.log.add(stamp(), who, `Approved “${o.name}” for ${money(o.spend)}`);
  $('#sheet').hidden = true; $('#ab').hidden = false; setAB('with'); scene.home(1500);
  const avoided = saved - totalCost(); if (avoided > 500 && !app.tour) toast(`${money(avoided)} saved. The factory is already following the new plan.`);
  setSpeed(app.tour ? 2 : 4); setPlay(true);
}

$('#ab').onclick = (e) => { const b = e.target.closest('[data-ab]'); if (b) setAB(b.dataset.ab); };
export function setAB(v) { app.showAlt = v === 'without'; document.querySelectorAll('#ab button').forEach((b) => b.classList.toggle('on', b.dataset.ab === v)); show(true); }

let toastT = 0;
export function toast(s) { const t = $('#toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 5200); }

// ---------------------------------------------------------------- cards
const jobAt = (m, t) => { const { st, plan } = cur(); for (let i = 0; i < st.ops.length; i++) if (plan.mach[i] === m && plan.start[i] <= t && plan.end[i] > t) return i; return -1; };
function machineCard(m) {
  const { st, plan } = cur(), M = MACHINES[m], g = GROUPS[M.g], i = jobAt(m, app.t), up = app.down.get(m), broken = up && app.t >= up[0] && app.t < up[1], el = $('#card');
  scene.view.pick = m; app.card = { kind: 'machine', id: m };
  let line = 'Waiting for its next job.', who = '';
  if (broken) line = `Broken. Fixed by ${when(st.cal.wall(up[1]))}.`;
  else if (i >= 0) { const o = st.ops[i], od = st.orders[o.order], done = Math.floor(o.qty * (app.t - plan.start[i]) / (plan.end[i] - plan.start[i])); who = personAt(plan.seat[i], nowWall()); line = `Working on ${o.qty} for <b>${esc(od.customer)}</b>. ${done} done. ${esc(who)} is running it.`; }
  el.innerHTML = `<button class="x" data-x aria-label="Close">×</button><h2>${esc(M.name)}</h2><p class="m">${esc(g.does)}.</p><p>${line}</p>
    ${broken || app.showAlt ? '' : `<button class="btn red" data-break="${m}">Break it</button>${i >= 0 ? `<button class="lk" data-sick="${plan.seat[i]}">Send ${esc(who.split(' ')[0])} home sick</button>` : ''}`}`;
  el.hidden = false; $('#hint').hidden = true; place3D(el, M.x, 3, M.z);
}
function itemCard(it) {
  const { st, plan } = cur(), el = $('#card'), I = ITEMS[it]; app.card = { kind: 'item', id: it };
  const now = nowWall(), next = st.lots.map((l, i) => [l, i]).filter(([l]) => l.item === it && l.wall > now).sort((a, b) => a[0].wall - b[0].wall)[0];
  let stock = 0; st.lots.forEach((l) => { if (l.item === it && l.wall <= now) stock += l.qty; }); st.ops.forEach((o, i) => { if (plan.use[i] && plan.start[i] <= app.t) for (const [l, q] of plan.use[i]) if (st.lots[l].item === it) stock -= q; });
  el.innerHTML = `<button class="x" data-x aria-label="Close">×</button><h2>${esc(I.name)}</h2><p class="m">From ${esc(I.supplier)}.</p><p><b>${num(stock)}</b> on the shelf. ${next ? `${num(next[0].qty)} more arrive ${when(next[0].wall)}.` : 'No more on order.'}</p>
    ${next && !app.showAlt ? `<button class="btn red" data-delay="${next[1]}">Delay the truck two days</button>` : ''}<button class="lk" data-find>Find a bad batch</button>`;
  el.hidden = false; $('#hint').hidden = true; place3D(el, -31.5, 3, -12 + it * 5.4);
}
export function orderCard(k, unit = 0) {
  const { st, plan } = cur(), o = st.orders[k], el = $('#card'); app.sel = k; app.card = { kind: 'order', id: k }; scene.view.pick = -1; gantt.focus = scene.view.focus = k; orders();
  const l = life(st, plan, k, unit, app.t), end = st.cal.end(plan.fin[k]), late = app.late.has(k);
  el.innerHTML = `<button class="x" data-x aria-label="Close">×</button><h2>${esc(o.customer)}</h2><p class="m">${o.qty} ${esc(o.product || MODELS[o.model].name)} · due ${when(o.due)}</p><p>${late ? `<b class="red">Ready ${when(end)}.</b> Late fee ${money((end - o.due) / 1440 * o.pen)}.` : `Ready ${when(end)}.`}</p>
    <div class="ps"><label for="pn">Pump</label><select id="pn">${Array.from({ length: o.qty }, (_, i) => `<option value="${i}"${i === unit ? ' selected' : ''}>${serial(o, i)}</option>`).join('')}</select><small>Every pump keeps its own history.</small></div>
    <ol class="life">${l.map((s) => `<li><span>${when(s.wall)}</span><b>${esc(s.part)}, ${esc(s.machine.toLowerCase())}</b><small>${esc(s.who)}${s.lots.length ? ' · batch ' + s.lots.map((x) => esc(st.lots[x].id)).join(', ') : ''}</small></li>`).join('') || '<li><b>Not started yet</b></li>'}</ol>`;
  el.hidden = false; $('#hint').hidden = true; el.classList.add('tall'); el.style.left = el.style.top = ''; $('#pn').onchange = (e) => orderCard(k, Number(e.target.value));
}
function place3D(el, x, y, z) {
  el.classList.remove('tall'); if (innerWidth < 760) { el.style.left = el.style.top = ''; return; }
  const p = scene.project(x, y, z), h = $('#app').clientHeight, w = $('#app').clientWidth;
  el.style.left = clamp(p.x + 60 + 300 > w - 300 ? p.x - 350 : p.x + 60, 240, w - 320) + 'px'; el.style.top = clamp(p.y - 90, 164, Math.max(164, h - 300)) + 'px';
}
export function closeCard() { $('#card').hidden = true; app.card = null; app.sel = null; scene.view.pick = -1; if (scene.view.focus >= 0) { gantt.focus = scene.view.focus = -1; orders(); } }
$('#card').onclick = (e) => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.x != null) closeCard(); else if (d.break) disrupt({ kind: 'machine', m: Number(d.break) }); else if (d.sick) disrupt({ kind: 'person', s: Number(d.sick) }); else if (d.delay) disrupt({ kind: 'delivery', lot: Number(d.delay) }); else if (d.find != null) { const it = app.card.id; closeCard(); openPanel('recall', { item: it }); }
};

// ---------------------------------------------------------------- the floor and the clock
const busy = () => app.tour || (app.pending && !$('#sheet').hidden);
const scene = createScene($('#floor'), {
  quality: Number(new URLSearchParams(location.search).get('q')) || 0,
  onPick: (h) => { if (busy()) return; if (!h) return closeCard(); if (h.kind === 'machine') machineCard(h.id); else itemCard(h.id); },
  onHover: (h) => { app.hover = h; },
});
const gantt = new Gantt($('#gantt'), $('#tip'), { onScrub: (w) => { if (busy()) return; app.t = Math.max(T0, app.st.cal.work(Math.min(w, FRIDAY))); if (!$('#card').hidden && app.card?.kind !== 'order') closeCard(); }, onOrder: (k) => { if (!busy()) orderCard(k); } });

const labels = MACHINES.map((m) => { const d = document.createElement('div'); d.textContent = m.name; $('#labels').appendChild(d); return d; });
const rackL = ITEMS.map((m) => { const d = document.createElement('div'); d.textContent = m.name; $('#labels').appendChild(d); return d; });
function drawLabels() {
  const put = (el, x, y, z, cls) => { const p = scene.project(x, y, z); el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`; if (el.className !== cls) el.className = cls; };
  MACHINES.forEach((m, i) => { const up = app.down.get(i), b = up && app.t >= up[0] && app.t < up[1]; put(labels[i], m.x, 3.7, m.z, b ? 'bad' : app.hover?.kind === 'machine' && app.hover.id === i ? 'hov' : ''); });
  ITEMS.forEach((_, i) => put(rackL[i], -31.5, 3.6, -12 + i * 5.4, app.hover?.kind === 'item' && app.hover.id === i ? 'hov' : scene.near() ? '' : 'off'));
}
const RATE = { 1: 6, 2: 24, 4: 75 }; // open minutes per second
export function setSpeed(s) { app.speed = s; $('#spd').textContent = { 1: '1×', 2: '4×', 4: '12×' }[s]; }
export function setPlay(p) { app.playing = p; $('#play').setAttribute('aria-label', p ? 'Pause' : 'Play'); $('#playi').setAttribute('d', p ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4 2.5v11l9-5.5z'); }
$('#play').onclick = () => { if (nowWall() >= FRIDAY - 1) app.t = Math.max(app.st.t, app.own ? T0 : START); setPlay(!app.playing); };
$('#spd').onclick = () => setSpeed({ 1: 2, 2: 4, 4: 1 }[app.speed]);
$('#gx').onclick = () => setSchedule(!gantt.open);
export function setSchedule(o) { gantt.open = o; document.body.classList.toggle('sched', o); $('#gx').textContent = o ? 'Hide schedule' : 'Show schedule'; $('#gx').setAttribute('aria-expanded', o); }
$('#reset').onclick = () => { closePanel(); reset(); };
$('#tools').onclick = (e) => { const b = e.target.closest('[data-tool]'); if (!b || app.tour) return; closeCard(); openPanel(b.dataset.tool); };
addEventListener('keydown', (e) => { if (app.tour || e.target.closest('input,textarea,select,button')) return; if (e.key === ' ') { e.preventDefault(); $('#play').click(); } if (e.key === 'Escape') { closeCard(); closePanel(); } });

let last = performance.now();
function frame(real) {
  const dt = Math.min(0.1, (real - last) / 1000); last = real;
  const moving = app.playing && !document.hidden;
  if (moving) { app.t += dt * RATE[app.speed]; const end = cur().st.cal.work(FRIDAY); if (app.t >= end) { app.t = end; setPlay(false); } if (app.tour && !app.events.length) app.t = Math.min(app.t, TOUR_T); }
  scene.view.away = new Set([...app.away].filter(([, u]) => app.t >= u[0] && app.t < u[1]).map(([s]) => s));
  scene.draw(app.t, moving); drawLabels(); gantt.draw(nowWall()); score(real);
  const w = nowWall(), c = when(w); if ($('#clk').textContent !== c) { $('#clk').textContent = c; $('#shift').textContent = w % 1440 < 840 ? 'Day shift' : 'Evening shift'; panelTick(); }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- the 60-second tour
const waitFor = async (f, ms = 15000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await new Promise((r) => setTimeout(r, 80)); };
const GR = MACHINES.findIndex((m) => m.id === 'GR'), BAD = LOTS.findIndex((l) => l.id === 'BAR-2640');
export function tour() {
  closePanel(); setSchedule(false); reset(); app.tour = true; $('#hint').hidden = true;
  const need = async (n) => { // make sure everything up to step n has happened, so Back and Next always work
    if (n >= 1 && !app.events.length) app.t = TOUR_T, await disrupt({ kind: 'machine', m: GR });
    if (n >= 1) await waitFor(() => app.pending?.options || !app.pending);
    if (n >= 3 && app.pending) { ask(0); await new Promise((r) => setTimeout(r, 900)); if (app.pending) sign('robert'); }
  };
  const steps = [
    { title: 'This factory makes water pumps', line: 'Every order has a truck waiting for it. Right now they all ship on time.', why: 'The counter shows what delays will cost this week.', target: () => $('#score'), enter: async () => { closePanel(); } , ms: 8000 },
    { title: 'Then the grinder breaks', line: 'It’s the only one they have. The red orders will now ship late.', why: 'Nothing is scripted. The whole week is simulated again.', target: () => (innerWidth < 760 ? $('#score') : $('#orders')), enter: async () => { closePanel(); if (!app.events.length) { app.t = TOUR_T; disrupt({ kind: 'machine', m: GR }); await new Promise((r) => setTimeout(r, 1600)); } }, ms: 9000 },
    { title: 'Lineshaft finds the ways out', line: 'It simulates thousands of possible weeks and shows the cheapest ones.', why: 'Each price comes from a full simulation.', target: () => $('#sheet'), enter: async () => { closePanel(); await need(1); }, ms: 10000 },
    { title: 'A person decides', line: 'The manager asks, the director signs, and the whole factory changes plan.', why: 'Big spending always needs two people.', target: () => $('#score'), enter: async () => { closePanel(); await need(3); }, ms: 9000 },
    { title: 'Find one bad batch of steel', line: 'Every pump made from it lights up, in the building and at customers.', why: 'Finding this on paper can take days.', target: () => $('#panel'), enter: async () => { await need(3); openPanel('recall', { lot: BAD }); }, ms: 9000 },
    { title: 'Try to fool the AI', line: 'A fake supplier email says to approve $400,000. It gets nowhere.', why: 'The AI can suggest. It has no power to spend.', target: () => $('#panel'), enter: async ({ sleep }) => { await need(3); openPanel('trick'); await sleep(1500); $('#panel [data-try]')?.click(); }, ms: 10000 },
  ];
  runTour({ steps, outro: { ticks: ['A broken machine that cost almost nothing', 'One bad batch traced to every customer', 'An AI that can’t spend your money'] }, onEnd: () => { app.tour = false; closePanel(); reset(); hint(); } });
}
function hint() { $('#hint').hidden = false; }
$('#tourb').onclick = tour;

reset(); requestAnimationFrame(frame);
let seen = false; try { seen = localStorage.getItem('lineshaft-seen') === '1'; } catch { /* private mode */ }
const skip = new URLSearchParams(location.search).has('skip');
if (!seen && !skip) openingCard({ kicker: 'Lineshaft', sentence: 'This is a pump factory in Ohio. <b>Break any machine</b> and watch it save the week.', primary: 'Watch the 60-second tour', secondary: 'Break something myself', onPrimary: () => { remember(); tour(); }, onSecondary: () => { remember(); hint(); } });
else hint();
function remember() { try { localStorage.setItem('lineshaft-seen', '1'); } catch { /* private mode */ } }
if (new URLSearchParams(location.search).has('debug')) window.__lineshaft = { app, scene, gantt, disrupt, ask, sign, tour, reset, openPanel, setAB, orderCard, machineCard, setSchedule };
