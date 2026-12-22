// The things that can happen to the factory beyond a stopped machine, and the
// words for them. Shared by the browser, the server and the tests.
import { GROUPS, MACHINES, ITEMS, MODELS, SEATS, T0, WEEK } from './data.js';
import { buildOps, NM } from './engine.js';
import { failAt, SERVICE } from './health.js';
import { personAt } from './trace.js';
import { when, soon, num } from './util.js';

const DAY = 1440, MORNING = 360;
export const MAX_ORDER = 60; // pumps in one new order
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const day = (wall) => Math.floor(wall / DAY);

// ---------------------------------------------------------------- what is allowed
// Every kind of event, the fields it may carry, and whether they make sense at
// this moment. Returns a clean copy, or null. Used on everything from outside.
const RULES = {
  machine: (h) => whole(h.m, 0, NM - 1) && (h.hours == null || whole(h.hours, 1, 240)) && ['m', 'hours'],
  person: (h) => whole(h.s, 0, SEATS.length - 1) && (h.days == null || whole(h.days, 1, 14)) && (h.eve == null || typeof h.eve === 'boolean') && ['s', 'days', 'eve'],
  delivery: (h, s, now) => whole(h.lot, 0, s.st.lots.length - 1) && s.st.lots[h.lot].wall > now && (h.days == null || whole(h.days, 1, 14)) && ['lot', 'days'],
  order: (h, s, now) => whole(h.who, -1, s.st.orders.length - 1) && whole(h.model, 0, MODELS.length - 1) && whole(h.qty, 1, MAX_ORDER) && whole(h.due, now + 1, now + 21 * DAY) && ['who', 'model', 'qty', 'due'],
  sooner: (h, s, now) => whole(h.order, 0, s.st.orders.length - 1) && s.st.cal.end(s.plan.fin[h.order]) > now && whole(h.due, now + 1, s.st.orders[h.order].due - 1) && ['order', 'due'],
  // at: open minute the technician starts, on a machine that is not down by then.
  service: (h, s, now) => whole(h.m, 0, NM - 1) && whole(h.at, Math.ceil(s.st.cal.work(now)), T0 + WEEK * 2) && s.st.machineUp[h.m] <= h.at && !s.st.windows.some((w) => w.m === h.m && w.b > s.st.cal.work(now)) && ['m', 'at'],
  scrap: (h, s, now) => whole(h.order, 0, s.st.orders.length - 1) && whole(h.qty, 1, 1e3) && !!tested(s.st, s.plan, h.order, h.qty, s.st.cal.work(now)) && ['order', 'qty'],
};
export function clean(h, s, t) {
  if (!h || !Object.hasOwn(RULES, h.kind)) return null;
  const keep = RULES[h.kind](h, s, s.st.cal.wall(Math.max(t, s.st.t)));
  if (!keep) return null;
  const out = { kind: h.kind };
  for (const k of keep) if (h[k] != null) out[k] = h[k];
  return out;
}

// The paint and packing jobs of an order that went on the pressure test but not
// further, with at least one good pump left. Only those pumps can still fail.
export function tested(st, plan, order, qty, t) {
  if (!st.ops.some((o, i) => o.order === order && o.step === 9 && plan.start[i] < t)) return null;
  const paint = st.ops.findIndex((o, i) => o.order === order && o.step === 10 && o.cont == null && o.qty > qty && plan.start[i] >= t);
  const pack = paint < 0 ? -1 : st.ops.findIndex((o) => o.step === 11 && o.pre.includes(paint));
  return pack < 0 ? null : { paint, pack };
}

// ---------------------------------------------------------------- what it does
// How long it lasts, in clock minutes.
export function endOf(hit, wall) {
  if (hit.kind === 'machine') return wall + (hit.hours ?? GROUPS[MACHINES[hit.m].g].repair) * 60;
  if (hit.kind === 'person') return (day(wall) + (hit.days ?? 2)) * DAY + MORNING;
  return 0;
}

const nextId = (orders) => 'SO-' + (1 + Math.max(4000, ...orders.map((o) => Number(o.id.replace(/\D/g, '')) || 0)));
export const weekday = (wall) => { while (day(wall) % 7 > 4) wall += DAY; return wall; }; // trucks don't come at weekends

// All the work for some pumps of one order, from bar to box.
function addWork(st, order, qty, from) {
  const base = st.ops.length;
  for (const o of buildOps([{ ...st.orders[order], qty }])) { st.ops.push({ ...o, order, from, pre: o.pre.map((p) => p + base) }); st.fixed.push(null); }
}
// New work needs parts. Whatever the booked deliveries don't cover is ordered now.
function restock(st, wall) {
  ITEMS.forEach((it, item) => {
    const need = st.ops.reduce((n, o) => n + (o.cont == null && o.mats.includes(item) ? o.qty : 0), 0), have = st.lots.reduce((n, l) => n + (l.item === item ? l.qty : 0), 0);
    if (need > have) st.lots = [...st.lots, { id: `${it.id.toUpperCase().slice(0, 3)}-${2700 + st.lots.length}`, item, qty: need - have + 10, wall: weekday((day(wall) + 2) * DAY + 480) }];
  });
}

// A planned repair starts once the job on the machine is done.
function rest(st, plan, m, at, minutes) {
  let a = at;
  st.fixed.forEach((f) => { if (f && f.m === m && f.end > a) a = f.end; });
  return { m, a, b: a + minutes };
}
// The factory where nobody noticed: the machine runs until it breaks. The job it
// is on still gets finished, so this never makes the comparison look better.
export function unnoticed(st, plan, m) {
  const f = failAt(st, plan, m); if (f === Infinity) return;
  let a = f; plan.start.forEach((x, i) => { if (plan.mach[i] === m && x < f && plan.end[i] > a) a = plan.end[i]; });
  st.windows = [...st.windows, { m, a, b: st.cal.work(st.cal.wall(a) + GROUPS[MACHINES[m].g].repair * 60) }]; st.care = { ...st.care, [m]: a };
}

// `st` is already a copy made by advance(), so its lists may be changed here.
export function happen(st, plan, hit) {
  const wall = st.cal.wall(st.t);
  // A repair, planned or not, also cures whatever was wearing out.
  if (hit.kind === 'machine') { st.windows = st.windows.filter((w) => w.m !== hit.m || w.b <= st.t); st.care = { ...st.care, [hit.m]: st.t }; }
  if (hit.kind === 'service') { const w = rest(st, plan, hit.m, hit.at, SERVICE.minutes); st.windows = [...st.windows, w]; st.care = { ...st.care, [hit.m]: w.a }; }
  if (hit.kind === 'delivery') {
    const at = weekday(st.lots[hit.lot].wall + (hit.days ?? 2) * DAY);
    st.lots = st.lots.map((l, i) => (i === hit.lot ? { ...l, wall: at } : l));
  }
  if (hit.kind === 'order') {
    const like = st.orders[hit.who], value = hit.qty * MODELS[hit.model].price;
    st.orders = [...st.orders, {
      id: nextId(st.orders), customer: like?.customer ?? 'New customer', city: like?.city ?? '', model: hit.model, qty: hit.qty, due: hit.due,
      pen: like?.pen ?? Math.max(500, Math.round(value * 0.03 / 100) * 100), release: wall, added: true, ...(like?.product && like.model === hit.model ? { product: like.product } : {}),
    }];
    addWork(st, st.orders.length - 1, hit.qty, 0); restock(st, wall);
  }
  if (hit.kind === 'sooner') st.orders = st.orders.map((o, i) => (i === hit.order ? { ...o, due: hit.due, was: o.due } : o));
  if (hit.kind === 'scrap') {
    const o = st.orders[hit.order], jobs = tested(st, plan, hit.order, hit.qty, st.t);
    if (jobs) for (const i of [jobs.paint, jobs.pack]) st.ops[i].qty -= hit.qty; // the bad ones go no further
    const from = jobs ? st.ops[jobs.paint].from + st.ops[jobs.paint].qty : o.qty - hit.qty;
    st.orders = st.orders.map((x, i) => (i === hit.order ? { ...x, remade: (x.remade || 0) + hit.qty } : x));
    addWork(st, hit.order, hit.qty, from); restock(st, wall);
  }
}

// ---------------------------------------------------------------- a later date
// The truck that takes an order finished at this moment: 11 AM or 5 PM.
export function truckAfter(wall) {
  const m = wall % DAY, at = day(wall) * DAY + (m <= 660 ? 660 : m <= 1020 ? 1020 : DAY + 660);
  return weekday(at);
}
export const asked = (st, hit) => (hit.kind === 'order' ? st.orders.length - 1 : hit.kind === 'sooner' ? hit.order : -1);

// ---------------------------------------------------------------- in words
const few = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
export const days = (n) => `${few[n] || num(n)} ${n === 1 ? 'day' : 'days'}`;
export const personOf = (hit, wall) => (hit.eve == null ? personAt(hit.s, wall) : SEATS[hit.s][hit.eve ? 'eve' : 'day']);
export function describe({ hit, st, until }) {
  const wall = st.cal.wall(st.t), o = st.orders[asked(st, hit)] ?? st.orders[hit.order];
  if (hit.kind === 'machine') return `${MACHINES[hit.m].name} is down until ${when(day(until) % 7 > 4 ? weekday(day(until) * DAY + MORNING) : until)}`;
  if (hit.kind === 'service') { const w = st.windows.findLast((x) => x.m === hit.m); return w ? `${MACHINES[hit.m].name} repair booked for ${soon(st.cal.wall(w.a), wall)}` : `${MACHINES[hit.m].name} repair`; }
  if (hit.kind === 'person') return hit.days == null ? `${personOf(hit, wall)} went home sick` : `${personOf(hit, wall)} is out until ${soon(weekday(until), wall)}`;
  if (hit.kind === 'delivery') return `The ${ITEMS[st.lots[hit.lot].item].name.toLowerCase()} delivery is ${days(hit.days ?? 2)} late`;
  if (hit.kind === 'order') return `${o.customer} wants ${o.qty} ${o.product || MODELS[o.model].name} by ${soon(hit.due, wall)}`;
  if (hit.kind === 'sooner') return `${o.customer} wants its ${num(o.asked ?? o.qty)} ${o.product || MODELS[o.model].name} by ${soon(hit.due, wall)}`;
  return `${hit.qty} pumps for ${o.customer} failed the pressure test`;
}
// Trouble has to be dealt with. A customer’s question can also get a no.
export const isAsk = (hit) => hit.kind === 'order' || hit.kind === 'sooner';
export const inWeek = (t) => t >= T0 && t <= T0 + WEEK * 2;
