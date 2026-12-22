// The factory in numbers, all added up from the plan itself: where the machine
// time goes, what holds the week back, and why an order has to wait.
import { GROUPS, MACHINES, MODELS, SEATS, T0, WEEK } from './data.js';
import { NM, MOVE } from './engine.js';

// ---------------------------------------------------------------- machine time
// Splits the open minutes from a to b into running, changing over, out of order
// and waiting, for every machine.
export function machineTime(st, plan, a = T0, b = T0 + WEEK, down = []) {
  const rows = MACHINES.map((_, m) => ({ m, run: 0, setup: 0, down: 0, wait: 0 })), share = (x, y) => Math.max(0, Math.min(y, b) - Math.max(x, a));
  st.ops.forEach((o, i) => {
    const m = plan.mach[i]; if (m >= NM) return;
    const len = plan.end[i] - plan.start[i]; if (len <= 0) return;
    // A job that was cut short still had its changeover first.
    const work = Math.min(o.unit * o.qty, len), begins = plan.end[i] - work;
    rows[m].run += share(begins, plan.end[i]); rows[m].setup += share(plan.start[i], begins);
  });
  for (const [m, x, y] of down) rows[m].down += share(x, y);
  for (const w of st.windows) rows[w.m].down += share(w.a, w.b);
  for (const r of rows) r.wait = Math.max(0, b - a - r.run - r.setup - r.down);
  return rows;
}
// The kind of machine or trade with the least room left.
export function tightest(st, plan, a, b, down) {
  const t = machineTime(st, plan, a, b, down), span = b - a, out = GROUPS.map((g, k) => { const l = t.filter((r) => MACHINES[r.m].g === k); return { name: g.name, kind: 'machine', g: k, used: l.reduce((s, r) => s + r.run + r.setup + r.down, 0) / (span * l.length) }; });
  ['Machinists', 'Technicians', 'Assemblers'].forEach((name, k) => {
    let busy = 0; st.ops.forEach((o, i) => { if (plan.seat[i] >= 0 && o.skill === k) busy += Math.max(0, Math.min(plan.end[i], b) - Math.max(plan.start[i], a)); });
    out.push({ name, kind: 'people', skill: k, used: busy / (span * SEATS.filter((s) => s.skill === k).length) });
  });
  return out.sort((x, y) => y.used - x.used);
}
export function totals(st, plan, a = T0, b = T0 + WEEK) {
  let pumps = 0, sales = 0, onTime = 0, due = 0, floor = 0; const lead = [], touch = [];
  st.orders.forEach((o, k) => {
    const done = plan.fin[k], end = st.cal.end(done), first = st.ops.reduce((v, x, i) => (x.order === k ? Math.min(v, plan.start[i]) : v), Infinity);
    if (o.due >= st.cal.wall(a) && o.due <= st.cal.end(b) + 1) { due++; if (end <= o.due + 0.5) onTime++; }
    if (done > a && done <= b) { pumps += o.qty; sales += o.qty * MODELS[o.model].price; lead.push(done - first); touch.push(longest(st, plan, k) / Math.max(1, done - first)); }
  });
  const mid = (l) => l.slice().sort((x, y) => x - y)[l.length >> 1] ?? 0;
  return { pumps, sales, due, onTime, lead: mid(lead), touch: mid(touch), orders: lead.length };
}
// The longest chain of real work in an order, in minutes.
function longest(st, plan, k) {
  const memo = new Map(), go = (i) => { if (memo.has(i)) return memo.get(i); const v = plan.end[i] - plan.start[i] + Math.max(0, ...st.ops[i].pre.map(go)); memo.set(i, v); return v; };
  return Math.max(...st.ops.map((o, i) => (o.order === k ? go(i) : 0)));
}

// ---------------------------------------------------------------- why is it waiting
// Walk back from the truck. At every step ask what the job was waiting for: the
// step before it, a machine, a person, or parts. Open minutes, biggest first.
export function whyWait(st, plan, order) {
  const mine = st.ops.map((_, i) => i).filter((i) => st.ops[i].order === order); if (!mine.length) return null;
  let i = mine.reduce((x, y) => (plan.end[y] > plan.end[x] ? y : x)), work = 0; const waits = [], E = 0.01, seen = new Set();
  const before = (list, i) => { let b = -1; list.forEach((_, j) => { if (j !== i && list[j] === list[i] && plan.end[j] <= plan.start[i] + E && plan.end[j] > plan.start[j] && (b < 0 || plan.end[j] > plan.end[b])) b = j; }); return b; };
  while (i >= 0 && !seen.has(i)) {
    seen.add(i); const o = st.ops[i], s = plan.start[i]; work += plan.end[i] - s;
    let p = -1; for (const q of o.pre) if (p < 0 || plan.end[q] > plan.end[p]) p = q;
    const ready = p >= 0 ? plan.end[p] + (o.cont === p ? 0 : MOVE) : st.cal.work(st.orders[order].release), wait = s - ready;
    if (wait > 1) {
      const m = plan.mach[i], seat = plan.seat[i], pm = m < NM ? before(plan.mach, i) : -1, ps = seat >= 0 ? before(plan.seat, i) : -1;
      const lot = (plan.use[i] || []).map(([l]) => l).find((l) => Math.abs(st.cal.work(st.lots[l].wall) - s) < 1);
      const rested = st.windows.some((w) => w.m === m && Math.abs(w.b - s) < 1) || (m < NM && Math.abs(st.machineUp[m] - s) < 1);
      const w = { op: i, wait, m };
      if (lot != null) Object.assign(w, { why: 'parts', item: st.lots[lot].item });
      else if (rested) w.why = 'repair';
      else if (pm >= 0 && Math.abs(plan.end[pm] - s) < 1) Object.assign(w, { why: 'machine', behind: st.ops[pm].order });
      else if (ps >= 0 && Math.abs(plan.end[ps] - s) < 1) Object.assign(w, { why: 'person', behind: st.ops[ps].order, skill: o.skill });
      else w.why = 'turn';
      waits.push(w);
    }
    i = p;
  }
  return { work, waited: waits.reduce((s, w) => s + w.wait, 0), waits: waits.sort((a, b) => b.wait - a.wait) };
}

// When the shelf runs dry if no more trucks come. Infinity if it lasts.
export function runsOut(st, plan, item, t) {
  let left = 0; for (const l of st.lots) if (l.item === item && st.cal.work(l.wall) <= t) left += l.qty;
  const takes = []; st.ops.forEach((o, i) => { if (o.cont == null && o.mats.includes(item)) takes.push([plan.start[i], o.qty]); });
  for (const [at, q] of takes.sort((a, b) => a[0] - b[0])) { left -= q; if (left < 0) return Math.max(at, t); }
  return Infinity;
}
