// One week at the factory, as a list of what happened and what was decided.
//
// Every change to the factory goes through strike() or choose(). Both are pure:
// they return a new session and never touch the old one. The same list of acts
// always gives the same factory, down to the cent, on any machine. That is what
// lets the server redo a plan by itself instead of believing the browser.
import { GROUPS, MACHINES, SEATS, T0, WEEK } from './data.js';
import { ORDERS, LOTS, PRIO } from './orders.js';
import { freshState, compile, run, advance } from './engine.js';
import { doNothing, levers } from './planner.js';

const DAY = 1440, MORNING = 360;
export const MAX_ACTS = 12;

// alt is the same factory with the same trouble, where nobody ever replans.
export function begin(st = freshState(ORDERS, LOTS), plan = run(compile(st), PRIO, { full: true })) {
  return { st, plan, before: plan, alt: { st, plan }, committed: 0, spent: 0, hit: null, until: 0, acts: [] };
}

// How long a problem lasts, in clock minutes.
function endOf(hit, wall) {
  if (hit.kind === 'machine') return wall + GROUPS[MACHINES[hit.m].g].repair * 60;
  if (hit.kind === 'person') return (Math.floor(wall / DAY) + 2) * DAY + MORNING;
  return 0;
}

function trouble(from, t, hit, until) {
  const cut = hit.kind === 'machine' ? { m: hit.m } : hit.kind === 'person' ? { s: hit.s } : null;
  const st = advance(from.st, from.plan, t, cut);
  if (hit.kind === 'machine') st.machineUp[hit.m] = Math.max(st.machineUp[hit.m], st.cal.work(until));
  if (hit.kind === 'person') st.seatUp[hit.s] = Math.max(st.seatUp[hit.s], st.cal.work(until));
  if (hit.kind === 'delivery') {
    let wall = st.lots[hit.lot].wall + 2 * DAY;
    while (Math.floor(wall / DAY) % 7 > 4) wall += DAY; // trucks don't come at weekends
    st.lots = st.lots.map((l, i) => (i === hit.lot ? { ...l, wall } : l));
  }
  return { st, plan: doNothing(st, from.plan) };
}

// Something goes wrong at open minute t. Until someone decides, every machine
// keeps its old list and everything slips.
export function strike(s, t, hit) {
  const at = Math.max(t, s.st.t); // the past is settled
  const until = endOf(hit, s.st.cal.wall(at));
  const now = trouble(s, at, hit, until);
  return {
    ...now, before: s.plan, alt: trouble(s.alt, at, hit, until), committed: now.plan.outCost,
    spent: s.spent, hit, until, acts: [...s.acts, { t: at, hit }],
  };
}

// Someone picks a way out: { lever, prio, bias }.
export function choose(s, pick) {
  const lever = levers(s.st, s.hit).find((l) => l.id === pick.lever);
  if (!lever) throw new Error('No such option');
  const st = lever.apply(s.st), plan = run(compile(st), pick.prio, { full: true, bias: pick.bias });
  if (plan.stuck) throw new Error('That plan never finishes');
  const acts = s.acts.slice(), spend = lever.spend + plan.outCost - s.committed;
  acts[acts.length - 1] = { ...acts.at(-1), pick: { lever: lever.id, prio: Array.from(pick.prio), bias: pick.bias } };
  return {
    ...s, st, plan, spent: s.spent + lever.spend, acts,
    quote: { name: lever.name, spend, total: spend + plan.fees, late: plan.late, nothing: s.plan.fees },
  };
}

// ---------------------------------------------------------------- for the server
const whole = (n, below) => Number.isInteger(n) && n >= 0 && n < below;
const inside = (n, lo, hi) => typeof n === 'number' && n >= lo && n <= hi; // also refuses NaN
const HITS = {
  machine: (h) => whole(h.m, MACHINES.length),
  person: (h) => whole(h.s, SEATS.length),
  delivery: (h) => whole(h.lot, LOTS.length),
};

// Run a list of acts that came from outside. Every value is checked before it is
// used, and nothing is copied over except the fields named here.
export function replay(acts) {
  if (!Array.isArray(acts) || !acts.length || acts.length > MAX_ACTS) throw new Error('Bad list of acts');
  let s = begin();
  for (const a of acts) {
    if (!inside(a?.t, T0, T0 + WEEK * 2) || a.t < s.st.t) throw new Error('Bad time');
    const h = a.hit;
    if (!h || !Object.hasOwn(HITS, h.kind) || !HITS[h.kind](h)) throw new Error('Bad event');
    if (h.kind === 'delivery' && s.st.lots[h.lot].wall <= s.st.cal.wall(a.t)) throw new Error('That truck already came');
    s = strike(s, a.t, h.kind === 'machine' ? { kind: 'machine', m: h.m } : h.kind === 'person' ? { kind: 'person', s: h.s } : { kind: 'delivery', lot: h.lot });
    if (a.pick == null) continue;
    const { lever, prio, bias } = a.pick;
    if (typeof lever !== 'string' || !inside(bias, 0, 1e4)) throw new Error('Bad option');
    if (!Array.isArray(prio) || prio.length !== s.st.ops.length || !prio.every((x) => inside(x, -1e9, 1e9))) throw new Error('Bad priorities');
    s = choose(s, { lever, prio, bias });
  }
  return s;
}
