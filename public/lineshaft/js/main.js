// Lineshaft: starts the demo, runs the clock, and passes changes between the
// factory (session.js), the 3D floor, the schedule and the panels.
import { MACHINES, T0, ITEMS, MODELS, COMPANY } from './data.js';
import { begin, strike } from './session.js';
import { ownWeek } from './own.js';
import { solveAll } from './plan-pool.js';
import { Ledger } from './ledger.js';
import { createScene } from './scene.js';
import { Gantt } from './gantt.js';
import { describe } from './events.js';
import { hush, notify, resetInbox } from './messages.js';
import { app, actions, $, START, FRIDAY, shown, nowWall, stamp, totalCost, isDown } from './state.js';
import { machineCard, itemCard, orderCard, closeCard } from './cards.js';
import { thinking, progress, choices, closeSheet, ask, sign } from './sheet.js';
import { openPanel, closePanel, panelTick } from './panels.js';
import { stage, sheet, TOUR_T } from './story.js';
import { createGuide } from '/guide/guide.js';
import { storm, stormAction } from './storm.js';
import { health, nextFail } from './health.js';
import { rearrange } from './session.js';
import { compact, esc, money, num, when, clock, dayName, clamp, plural } from './util.js';

const BUDGET = 1400; // weeks simulated for each way out
const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------- starting a week
// own: a visitor's order list, as read by own.js.
function reset(own = null, { keepPanel = false } = {}) {
  app.job++;
  Object.assign(app, {
    s: own ? ownWeek(own) : begin(), t: own ? T0 + 30 : START, own, log: new Ledger(),
    events: [], showAlt: false, pending: null, storm: false, rush: 0, risk: null,
    handled: new Set(), notes: null, undo: null, warned: false,
  });
  app.first = app.s;
  resetInbox();
  if (!keepPanel) closePanel();
  closeCard(); closeSheet(); $('#ab').hidden = true; mark(null);
  $('#where').textContent = own ? 'Your orders, our factory' : `${COMPANY.name}, ${COMPANY.city}`;
  app.log.add(stamp(), 'Lineshaft', own ? 'Loaded your orders and planned the week' : 'Published the week’s plan');
  show(false); setSpeed(1); setPlay(true); scene.home(900);
}

// ---------------------------------------------------------------- showing it
// Push the current plan to the floor, the schedule, the orders and the counter.
function show(animate = true) {
  const { st, plan } = shown();
  app.late = new Set(); app.down = new Map(); app.away = new Map();
  st.orders.forEach((o, k) => { if (st.cal.end(plan.fin[k]) > o.due + 0.5) app.late.add(k); });
  for (const e of app.events) {
    if (e.m != null) app.down.set(e.m, [e.t, Math.max(e.t, st.machineUp[e.m])]);
    if (e.s != null) app.away.set(e.s, [e.t, st.seatUp[e.s]]);
  }
  // Planned repairs. In the week without Lineshaft nobody planned them: it broke.
  const planned = new Set(app.showAlt ? [] : st.windows.map((w) => w.m));
  for (const w of st.windows) if (!app.down.has(w.m) || app.down.get(w.m)[1] < w.a) app.down.set(w.m, [w.a, w.b, planned.has(w.m)]);
  app.fail = app.pending ? null : nextFail(app.st, app.plan); warn();
  scene.setPlan(st, plan); Object.assign(scene.view, { late: app.late, down: new Map([...app.down].filter(([, u]) => !u[2])) }); scene.refreshShelves();
  gantt.set(st, plan, animate); Object.assign(gantt, { late: app.late, down: app.down });
  count.from = count.now; count.to = totalCost(); count.t = performance.now(); orders();
}
// The machine that is shaking more than it should, if there is one.
function warn() { const m = app.fail?.m ?? -1; app.health = m >= 0 && app.fail.at < Infinity ? health(app.st, app.plan, m, Math.max(app.t, app.st.t)) : null; if (!app.health?.warn) app.health = null; }
// The big number slides to its new value.
const count = { now: 0, from: 0, to: 0, t: 0 };
const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
function score(real) {
  const k = clamp((real - count.t) / 1400, 0, 1), n = app.late.size;
  count.now = count.from + (count.to - count.from) * (1 - (1 - k) ** 3);
  put($('#cost'), money(count.now));
  const saved = app.events.length && !app.showAlt && !app.pending ? app.s.alt.plan.fees - count.to : 0;
  $('#score').classList.toggle('bad', n > 0 && saved < 500);
  put($('#costs'), (n ? `${plural(n, 'order')} ${saved > 500 ? 'late' : 'will be late'}` : 'Every order ships on time') + (saved > 500 ? `, ${money(saved)} saved` : ''));
}

function orders() {
  const { st, plan } = shown(), from = app.own ? 0 : 15 * 1440;
  const list = st.orders.map((o, k) => ({ o, k, end: st.cal.end(plan.fin[k]) })).filter((x) => x.o.due >= from).sort((a, b) => a.o.due - b.o.due || a.k - b.k);
  const late = list.filter((x) => app.late.has(x.k)).length;
  const row = ({ o, k, end }) => {
    const l = app.late.has(k), d = end - o.due;
    const right = l ? '+' + (d >= 1440 ? (d / 1440).toFixed(1) + ' days' : Math.max(1, Math.round(d / 60)) + ' h') : `${dayName(o.due)} ${clock(o.due).replace(':00', '')}`;
    return `<li><button data-o="${k}" class="${l ? 'late' : ''}${app.sel === k ? ' on' : ''}"><i></i><span><b>${esc(o.customer)}</b><small>${num(o.asked ?? o.qty)} ${esc(o.product || MODELS[o.model].name)}</small></span><em>${right}</em></button></li>`;
  };
  $('#orders').innerHTML = `<div class="oh"><b>${app.own ? 'Your orders' : 'Orders'}</b><button data-odds>How sure?</button><span>${late ? `<i class="r"></i>${late} late` : '<i></i>All on time'}</span></div><ul>${list.map(row).join('')}</ul>`;
}

// Highlight something on the floor and in the schedule.
function mark(m) { scene.view.mark = m?.fn || null; gantt.marked = m?.orders || null; }

let toastTimer = 0;
function toast(text, tone = '') {
  const el = $('#toast'); el.textContent = text; el.className = 'toast ' + tone; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 5200);
}

// ---------------------------------------------------------------- things that go wrong
// hit: one of the events in events.js. from: who told us.
// Apply a problem to the factory and show what it does. Returns what to call it.
function land(hit, from = 'Factory floor') {
  app.showAlt = false; app.risk = null; app.undo = app.s; app.notes = null; hush();
  app.s = strike(app.s, app.t, hit); app.t = app.st.t;
  app.events.push({ t: app.t, m: hit.kind === 'machine' ? hit.m : null, s: hit.kind === 'person' ? hit.s : null });
  const title = describe(app.s);
  app.log.add(stamp(), from, title);
  app.pending = { title, nothing: app.plan, hit };
  show(true);
  return title;
}
async function disrupt(hit, { from } = {}) {
  const job = ++app.job;
  $('#hint').hidden = true; closePanel(); closeCard();
  land(hit, from);
  if (hit.kind === 'machine') scene.focusMachine(hit.m);
  setPlay(false); if (!app.tour) setSpeed(1);
  thinking();
  const history = [], worst = app.plan.cost, pending = app.pending;
  const onStep = (x) => { if (job !== app.job) return; history.push(x.best); progress(x, history, worst); };
  const res = await solveAll(app.st, app.s.before, hit, { budget: BUDGET, committed: app.s.committed, onStep });
  // Enough time to see that something was worked out, never more than a moment.
  await new Promise((r) => setTimeout(r, Math.max(0, 1500 - res.ms)));
  if (job !== app.job) return null;
  app.pending = { ...pending, ...res }; choices();
  return res;
}
// Called once a plan has been signed and the factory has changed.
function approved() {
  $('#ab').hidden = false; setAB('with');
  if (app.storm) return;
  const avoided = app.s.alt.plan.fees - totalCost();
  if (avoided > 500 && !app.tour) toast(`${money(avoided)} saved. The factory is already following the new plan.`);
  scene.home(1500); setSpeed(app.tour ? 2 : 4); setPlay(true);
  if (!app.tour) tell();
}
// Someone changed the lists by hand, or asked for a safer plan. That costs no
// money by itself, so it needs no signature, but it is written down.
function follow(lists, what) {
  app.s = rearrange(app.s, app.t, lists); app.t = Math.max(app.t, app.st.t);
  app.log.add(stamp(), 'Dana Whitfield', what); app.notes = null; app.risk = null; show(true); setPlay(true);
}
// The week is as it was before the customer asked.
function declined() { show(true); scene.home(1500); setSpeed(1); setPlay(true); tell(); }
// Offer the messages that should go out now. On a phone they wait behind a tap.
function tell() {
  if (!app.notes?.length) return;
  const go = () => openPanel('inbox', { out: true });
  if (!compact()) go(); else setTimeout(() => { if (app.notes && $('#panel').hidden) notify('Tell everyone', `${plural(app.notes.length, 'message')} ready to send`, go); }, 1500);
}
function setAB(v) {
  app.showAlt = v === 'without';
  document.querySelectorAll('#ab button').forEach((b) => b.classList.toggle('on', b.dataset.ab === v));
  show(true);
}

// ---------------------------------------------------------------- the floor and the schedule
const busy = () => app.tour || app.storm || !$('#sheet').hidden;
const scene = app.scene = createScene($('#floor'), {
  quality: Number(params.get('q')) || 0,
  onPick: (h) => { if (busy()) return; if (!h) closeCard(); else if (h.kind === 'machine') machineCard(h.id); else itemCard(h.id); },
  onHover: (h) => { app.hover = h; },
});
const gantt = app.gantt = new Gantt($('#gantt'), $('#tip'), {
  onScrub: (w) => { if (busy()) return; app.t = Math.max(T0, app.st.cal.work(Math.min(w, FRIDAY))); if (app.card && app.card.kind !== 'order') closeCard(); },
  onOrder: (k) => { if (!busy()) orderCard(k); },
  canMove: () => !busy() && !app.showAlt && !app.pending,
  onLift: () => { setPlay(false); closeCard(); closePanel(); $('#hint').hidden = true; return Math.max(app.t, app.st.t); },
  onDrop: async (x) => { const { dropped } = await import('./move.js'); dropped(x); },
});

const label = (m) => { const d = document.createElement('div'); d.textContent = m.name; $('#labels').appendChild(d); return d; };
const machineLabels = MACHINES.map(label), shelfLabels = ITEMS.map(label);
const short = (n) => (n < 950 ? '$' + Math.round(n / 100) * 100 : `$${Math.round(n / 1000)}k`);
function drawLabels() {
  const place = (el, x, y, z, cls) => {
    const p = scene.project(x, y, z);
    el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`;
    if (el.className !== cls) el.className = cls;
  };
  const over = (kind, i) => app.hover?.kind === kind && app.hover.id === i;
  MACHINES.forEach((m, i) => {
    const r = app.risk?.get(i);
    put(machineLabels[i], r ? `${m.name} ${short(r.nothing)}` : m.name);
    const heat = r ? 'heat h' + (r.nothing > 40000 ? 3 : r.nothing > 10000 ? 2 : r.nothing > 1000 ? 1 : 0) : '';
    place(machineLabels[i], m.x, 3.7, m.z, isDown(i) ? (app.down.get(i)[2] ? 'rest' : 'bad') : heat || (app.health?.m === i && !app.showAlt ? 'warn' : '') || (over('machine', i) ? 'hov' : ''));
  });
  ITEMS.forEach((_, i) => place(shelfLabels[i], -31.5, 3.6, -12 + i * 5.4, over('item', i) ? 'hov' : scene.near() ? '' : 'off'));
}

// ---------------------------------------------------------------- the clock
const RATE = { 1: 6, 2: 24, 4: 75 }, SPEED = { 1: '1×', 2: '4×', 4: '12×' }; // open minutes per second
function setSpeed(s) { app.speed = s; $('#spd').textContent = SPEED[s]; }
function setPlay(p) {
  app.playing = p; $('#play').setAttribute('aria-label', p ? 'Pause' : 'Play');
  $('#playi').setAttribute('d', p ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4 2.5v11l9-5.5z');
}
function setSchedule(open) {
  gantt.open = open; document.body.classList.toggle('sched', open);
  $('#gx').textContent = open ? 'Hide schedule' : 'Show schedule'; $('#gx').setAttribute('aria-expanded', open);
}
let last = performance.now();
function frame(real) {
  const dt = Math.min(0.1, (real - last) / 1000), moving = app.playing && !document.hidden; last = real;
  if (moving) {
    const end = shown().st.cal.work(FRIDAY);
    app.t += dt * (app.rush || RATE[app.speed]);
    if (app.t >= end) { app.t = end; setPlay(false); }
    if (app.tour && !app.events.length) app.t = Math.min(app.t, TOUR_T);
  }
  // A machine that was wearing out stops, unless somebody had it repaired in time.
  if (moving && app.warned && !app.showAlt && !busy() && !app.pending && app.fail && app.t >= app.fail.at) {
    const { m } = app.fail; app.t = Math.max(app.st.t, app.fail.at); disrupt({ kind: 'machine', m }, { from: `${MACHINES[m].name} sensor` });
  }
  scene.view.away = new Set([...app.away].filter(([, u]) => app.t >= u[0] && app.t < u[1]).map(([s]) => s));
  scene.draw(app.t, moving); drawLabels(); gantt.draw(nowWall()); score(real);
  const w = nowWall(), text = when(w);
  if ($('#clk').textContent !== text) { $('#clk').textContent = text; $('#shift').textContent = w % 1440 < 840 ? 'Day shift' : 'Evening shift'; panelTick(); if (Math.floor(w / 30) !== app.lastWarn) { app.lastWarn = Math.floor(w / 30); if (!app.pending) warn(); } }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- buttons and keys
$('#orders').onclick = (e) => { if (e.target.closest('[data-odds]')) { if (!busy()) tool('odds'); return; } const b = e.target.closest('[data-o]'); if (b && !app.storm) orderCard(Number(b.dataset.o)); };
$('#ab').onclick = (e) => { const b = e.target.closest('[data-ab]'); if (b) setAB(b.dataset.ab); };
$('#play').onclick = () => { if (app.storm) return; if (nowWall() >= FRIDAY - 1) app.t = Math.max(app.st.t, app.own ? T0 : START); setPlay(!app.playing); };
$('#spd').onclick = () => setSpeed({ 1: 2, 2: 4, 4: 1 }[app.speed]);
$('#gx').onclick = () => setSchedule(!gantt.open);
$('#reset').onclick = () => reset();
$('#tourb').onclick = () => guide.start();
$('#tools').onclick = (e) => {
  const name = e.target.closest('[data-tool]')?.dataset.tool; if (name) tool(name);
};
function tool(name) {
  if (app.tour || app.storm) return;
  closeCard(); $('#hint').hidden = true;
  if (name === 'storm') storm(); else openPanel(name);
}
addEventListener('keydown', (e) => {
  if (app.tour || app.storm || e.target.closest('input,textarea,select,button')) return;
  if (e.key === ' ') { e.preventDefault(); $('#play').click(); }
  if (e.key === 'Escape') { closeCard(); closePanel(); }
});

Object.assign(actions, { reset, orders, mark, toast, land, disrupt, approved, declined, setAB, setPlay, openPanel, closePanel, stormAction, follow, tool, moveAction: async (a) => (await import('./move.js')).act(a) });
reset(); requestAnimationFrame(frame);

// ---------------------------------------------------------------- the guide
const hint = () => { $('#hint').hidden = false; };
const guide = createGuide({
  id: 'lineshaft',
  base: '/lineshaft/guide/',
  kicker: 'Live demo · Built by Fulcrum',
  sentence: 'This is a pump factory in Ohio. <b>Lineshaft</b> plans its week, and saves it when a machine breaks.',
  stage,
  built: '/lineshaft/how-its-built/',
  more: [{ href: '/lineshaft/how-its-built/', label: "How it's built" }],
  // The newest entry in the signed log.
  live: () => { const e = app.log.entries.at(-1); return e ? `// newest entry in the log\n${JSON.stringify({ n: e.n, at: e.at, who: e.who, what: e.what, prev: `${e.prev.slice(0, 12)}…`, hash: `${e.hash.slice(0, 12)}…` })}` : ''; },
  onStart: () => { setSchedule(false); app.tour = true; reset(); $('#hint').hidden = true; },
  onSkip: hint,
  onEnd: () => { app.tour = false; sheet(true); reset(); hint(); },
});
if (params.has('skip') || !guide.welcome()) hint();
if (params.has('debug')) window.__lineshaft = { app, scene, gantt, disrupt, ask, sign, guide, storm, reset, openPanel, setAB, orderCard, machineCard, setSchedule, setPlay, tool, follow };
