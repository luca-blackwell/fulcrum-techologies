// One week at the factory, as a list of what happened and what was decided.
//
// Every change to the factory goes through strike() or choose(). Both are pure:
// they return a new session and never touch the old one. The same list of acts
// always gives the same factory, down to the cent, on any machine. That is what
// lets the server redo a plan by itself instead of believing the browser.
import { ORDERS, LOTS, PRIO } from './orders.js';
import { freshState, compile, run, advance } from './engine.js';
import { doNothing, levers, pull } from './planner.js';
import { asked, clean, happen, unnoticed, endOf, inWeek } from './events.js';
import { SERVICE } from './health.js';
import { follow, fits, listsOf } from './lists.js';

export const MAX_ACTS = 16;

// alt is the same factory with the same trouble, where nobody ever replans.
export function begin(st = freshState(ORDERS, LOTS), plan = run(compile(st), PRIO, { full: true })) {
  return { st, plan, before: plan, alt: { st, plan }, committed: 0, spent: 0, hit: null, until: 0, acts: [] };
}

function trouble(from, t, hit, until, noticed = true) {
  const cut = hit.kind === 'machine' ? { m: hit.m } : hit.kind === 'person' ? { s: hit.s } : null;
  const st = advance(from.st, from.plan, t, cut);
  if (hit.kind === 'machine') st.machineUp[hit.m] = Math.max(st.machineUp[hit.m], st.cal.work(until));
  if (hit.kind === 'person') st.seatUp[hit.s] = Math.max(st.seatUp[hit.s], st.cal.work(until));
  if (noticed) happen(st, from.plan, hit); else unnoticed(st, from.plan, hit.m);
  return { st, plan: doNothing(st, from.plan) };
}

// Something goes wrong at open minute t. Until someone decides, every machine
// keeps its old list and everything slips.
export function strike(s, t, hit) {
  const at = Math.max(t, s.st.t); // the past is settled
  const until = endOf(hit, s.st.cal.wall(at));
  const now = trouble(s, at, hit, until);
  return {
    ...now, before: s.plan, alt: trouble(s.alt, at, hit, until, hit.kind !== 'service'), committed: now.plan.outCost,
    spent: s.spent + (hit.kind === 'service' ? SERVICE.price : 0), hit, until, acts: [...s.acts, { t: at, hit }],
  };
}

// Someone picks a way out: { lever, prio, bias }.
export function choose(s, pick) {
  const lever = levers(s.st, s.hit).find((l) => l.id === pick.lever);
  if (!lever) throw new Error('No such option');
  const work = lever.apply(s.st), plan = run(compile(work), pick.prio, { full: true, bias: pick.bias });
  if (plan.stuck) throw new Error('That plan never finishes');
  const { st, name } = pull(lever, work, plan);
  // Promising another date would have helped the factory without Lineshaft too.
  let { alt } = s;
  if (lever.id === 'later') {
    const k = asked(st, s.hit), theirs = { ...alt.st, orders: alt.st.orders.map((o, i) => (i === k ? { ...o, due: st.orders[k].due } : o)) };
    alt = { st: theirs, plan: doNothing(theirs, alt.plan) };
  }
  const acts = s.acts.slice(), spend = lever.spend + plan.outCost - s.committed;
  acts[acts.length - 1] = { ...acts.at(-1), pick: { lever: lever.id, prio: Array.from(pick.prio), bias: pick.bias } };
  return {
    ...s, st, plan, alt, spent: s.spent + lever.spend, acts,
    quote: { name, spend, total: spend + plan.fees, late: plan.late, nothing: s.plan.fees },
  };
}

// Someone changes the lists by hand: which jobs each machine does, in which order.
export function rearrange(s, t, lists) {
  const at = Math.max(t, s.st.t), st = advance(s.st, s.plan, at);
  if (!fits(st, s.plan, lists)) throw new Error('Those lists don’t fit this factory');
  const plan = follow(st, lists, listsOf(st, s.plan).turn);
  if (plan.stuck) throw new Error('That order can never finish');
  return { ...s, st, plan, before: s.plan, acts: [...s.acts, { t: at, lists }] };
}

// ---------------------------------------------------------------- for the server
const inside = (n, lo, hi) => typeof n === 'number' && n >= lo && n <= hi; // also refuses NaN

// Run a list of acts that came from outside. Every value is checked before it is
// used, and nothing is copied over except the fields named here.
export function replay(acts) {
  if (!Array.isArray(acts) || !acts.length || acts.length > MAX_ACTS) throw new Error('Bad list of acts');
  let s = begin();
  for (const a of acts) {
    if (typeof a?.t !== 'number' || !inWeek(a.t) || a.t < s.st.t) throw new Error('Bad time');
    if (a.lists != null) { s = rearrange(s, a.t, a.lists); continue; }
    const hit = clean(a.hit, s, a.t);
    if (!hit) throw new Error('Bad event');
    s = strike(s, a.t, hit);
    if (a.pick == null) continue;
    const { lever, prio, bias } = a.pick;
    if (typeof lever !== 'string' || !inside(bias, 0, 1e4)) throw new Error('Bad option');
    if (!Array.isArray(prio) || prio.length !== s.st.ops.length || !prio.every((x) => inside(x, -1e9, 1e9))) throw new Error('Bad priorities');
    s = choose(s, { lever, prio, bias });
  }
  return s;
}
