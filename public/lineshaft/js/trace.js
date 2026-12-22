// Where every part came from and where it went. All of it is read from the plan
// itself: which delivery a job took its parts from, on which machine, by whom.
import { SEATS, MACHINES, ITEMS, ROUTE } from './data.js';
import { NM } from './engine.js';

export const serial = (o, k) => `${o.id.slice(3)}-${String(k + 1).padStart(2, '0')}`;
export const personAt = (seat, wall) => (seat < 0 ? 'Partner shop' : ((wall % 1440) < 14 * 60 ? SEATS[seat].day : SEATS[seat].eve));
export const machineName = (m) => (m === NM ? 'Partner shop' : MACHINES[m].name);

// Units [a, b) of an order that hold parts from one delivery.
export function recall(st, plan, lot, now) {
  const hits = [];
  st.ops.forEach((o, i) => {
    if (!plan.use[i] || o.cont != null) return;
    let at = o.from;
    for (const [l, q] of plan.use[i].filter(([x]) => st.lots[x].item === st.lots[lot].item)) {
      if (l === lot && plan.start[i] <= now) hits.push({ order: o.order, a: at, b: at + q, op: i });
      at += q;
    }
  });
  const byOrder = new Map();
  for (const h of hits) { const e = byOrder.get(h.order) || { order: h.order, units: [] }; for (let k = h.a; k < h.b; k++) e.units.push(k); byOrder.set(h.order, e); }
  const rows = [...byOrder.values()].map((e) => {
    const o = st.orders[e.order], shipped = plan.fin[e.order] <= now;
    return { ...e, o, shipped, step: shipped ? null : stepAt(st, plan, e.order, now) };
  }).sort((a, b) => Number(b.shipped) - Number(a.shipped) || plan.fin[a.order] - plan.fin[b.order]);
  const units = rows.reduce((s, r) => s + r.units.length, 0), shipped = rows.filter((r) => r.shipped);
  const used = hits.reduce((s, h) => s + h.b - h.a, 0);
  return { lot: st.lots[lot], item: ITEMS[st.lots[lot].item], rows, units, inside: units - shipped.reduce((s, r) => s + r.units.length, 0), out: shipped.reduce((s, r) => s + r.units.length, 0), customers: new Set(shipped.map((r) => r.o.customer)).size, shelf: st.cal.work(st.lots[lot].wall) <= now ? st.lots[lot].qty - used : 0 };
}

// The machine an order is at right now, or the last one it passed.
export function stepAt(st, plan, oi, now) {
  let best = -1;
  st.ops.forEach((o, i) => { if (o.order === oi && plan.start[i] <= now && (best < 0 || plan.start[i] > plan.start[best])) best = i; });
  return best < 0 ? 'Not started' : ROUTE[st.ops[best].step].part + ' at ' + machineName(plan.mach[best]).toLowerCase();
}

// The full life of one pump.
export function life(st, plan, oi, k, now) {
  const out = [];
  ROUTE.forEach((r, step) => {
    st.ops.forEach((o, i) => {
      if (o.order !== oi || o.step !== step || k < o.from || k >= o.from + o.qty || plan.start[i] > now) return;
      // Parts were handed out when the job first started, even if it was later split.
      let src = i; while (st.ops[src].cont != null) src = st.ops[src].cont;
      const lots = [];
      for (const it of o.mats) { let at = st.ops[src].from; for (const [l, q] of (plan.use[src] || []).filter(([x]) => st.lots[x].item === it)) { if (k >= at && k < at + q) lots.push(l); at += q; } }
      const wall = st.cal.wall(plan.start[i]);
      out.push({ part: r.part, machine: machineName(plan.mach[i]), who: personAt(plan.seat[i], wall), wall, lots });
    });
  });
  return out;
}
