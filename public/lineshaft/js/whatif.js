// What if: the whole order book again, in a copy of the factory with something
// changed. Nothing here can reach the real plan.
import { G, T0 } from './data.js';
import { freshState, calendar } from './engine.js';
import { search } from './planner.js';

// Monthly prices are round guesses for a factory this size, shown as such.
export const CHANGES = [
  { id: 'grind', name: 'A second grinder', month: 4200, set: (c) => c.machines.push(G.grind) },
  { id: 'lathe', name: 'A third lathe', month: 3600, set: (c) => c.machines.push(G.lathe) },
  { id: 'test', name: 'A third pressure test', month: 3100, set: (c) => c.machines.push(G.test) },
  { id: 'people', name: 'Another machinist, both shifts', month: 13400, set: (c) => c.people.push(0) },
  { id: 'sat', name: 'Open on Saturdays, 6 to 2', month: 25800, set: (c) => { c.sat = true; } },
  { id: 'setup', name: 'Changeovers in half the time', month: 0, set: (c) => { c.setup = 0.5; } },
];
export const GROWTH = [0, 10, 20, 30, 40];

// first: the session as the week began. growth: how many percent more orders.
export function whatIf(first, { growth = 0, changes = [] }, { budget = 700, base = null } = {}) {
  const c = { machines: [], people: [], sat: false, setup: 1 }, k = 1 + growth / 100;
  for (const id of changes) CHANGES.find((x) => x.id === id)?.set(c);
  const orders = first.st.orders.map((o) => ({ ...o, qty: Math.max(1, Math.round(o.qty * k)) }));
  // More orders need more parts, in the same deliveries. A little spare covers rounding.
  const lots = first.st.lots.map((l) => ({ ...l, qty: growth ? Math.ceil(l.qty * k * 1.03) + 2 : l.qty }));
  const st = freshState(orders, lots, calendar(c.sat ? { from: 0, to: 0, minutes: 0, sat: true } : null));
  st.t = first.st.t; Object.assign(st, { moreM: c.machines, moreS: c.people });
  for (const o of st.ops) { o.setup *= c.setup; o.same *= c.setup; }
  const r = search(st, { budget, stopAt: 1, warm: base && base.prio }), end = Math.max(...r.res.fin), weeks = Math.max(1, (Math.max(...orders.map((o) => o.due)) / 1440 - (first.st.t >= T0 ? 14 : 0)) / 7);
  // Nobody has to use a new machine, so a change can’t make things worse.
  const res = base && base.fees < r.res.fees ? base : r.res, fees = res.fees < 1 ? 0 : res.fees;
  return { prio: r.prio, growth, changes: changes.slice(), late: fees ? res.late : 0, of: orders.length, fees, perMonth: fees / weeks * 52 / 12, spend: changes.reduce((s, id) => s + (CHANGES.find((x) => x.id === id)?.month || 0), 0), end };
}
