// Quoting: what it takes to promise a new order for each of the next days.
// Every date is tried in a copy of the factory with the order really in it.
import { MODELS } from './data.js';
import { strike } from './session.js';
import { search, doNothing } from './planner.js';
import { compile, run } from './engine.js';
import { listsOf, odds } from './lists.js';
import { weekday } from './events.js';

const DAY = 1440, TRUCK = 1020, SPARE = 240; // aim to be done four hours before the truck
export function dates(st, t, n = 8) {
  const out = []; let d = Math.floor(st.cal.wall(Math.max(t, st.t)) / DAY) * DAY;
  while (out.length < n) { d = weekday(d + DAY); out.push(d + TRUCK); }
  return out;
}
// One row per date, latest first: a plan that works for a date also works for
// every later one, so the price can only rise as the date gets closer.
export function quote(s, t, { model, qty, who = -1 }, onOne = null, { budget = 420 } = {}) {
  const now = s.plan.fees, value = qty * MODELS[model].price, rows = []; let last = null;
  for (const due of dates(s.st, t).reverse()) {
    const x = strike(s, t, { kind: 'order', who, model, qty, due }), k = x.st.orders.length - 1;
    const squeezed = doNothing(x.st, s.plan);
    // Search with some time to spare, then price what was found against the real date.
    const aim = { ...x.st, orders: x.st.orders.map((o, i) => (i === k ? { ...o, due: due - SPARE } : o)) }, r = search(aim, { budget, stopAt: now + 1, warm: last && last.prio });
    const P = compile(x.st), real = (y) => run(P, y.prio, { full: true, bias: y.bias }); let pick = r, res = real(r);
    // The plan for the day after may still be the best one known.
    if (last) { const again = real(last); if (again.cost < res.cost) { res = again; pick = last; } }
    if (squeezed.cost < res.cost - 1) res = squeezed;
    last = pick;
    const fee = Math.max(0, res.fees - now), o = odds(x.st, listsOf(x.st, res), { runs: 80 });
    const row = { due, model, qty, who, value, fee: fee < 1 ? 0 : fee, ready: x.st.cal.end(res.fin[k]), made: x.st.cal.end(res.fin[k]) <= due + 0.5, chance: o.on[k], late: res.late };
    rows.unshift(row); onOne?.(row);
  }
  // A plan that is ready sooner can also be promised for a later date. Take it when
  // it is the better promise: fewer fees, and more likely to hold.
  const pain = (r) => r.fee + (1 - r.chance) * 5000 + (r.made ? 0 : 1e5);
  for (let i = 1; i < rows.length; i++) if (pain(rows[i - 1]) < pain(rows[i])) rows[i] = { ...rows[i - 1], due: rows[i].due };
  return rows;
}
// The date to offer: the first one that costs nobody anything and is likely to hold.
export const pickDate = (rows) => rows.find((r) => r.made && r.fee < 1 && r.chance >= 0.9) || rows.find((r) => r.made && r.fee < 1) || rows.at(-1);
