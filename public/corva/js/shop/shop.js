// This week in the workshop: the orders behind the installs on the schedule,
// what has gone wrong so far, and the plan. The state is one record, SH-1, so
// a breakdown reported in the office is the same on every screen.

import { db, TODAY, rec, createRec, updateRec, customer, fmtTime } from '../data.js';
import { workDays, COUNTER } from '../seed-more.js';
import { DAY_MIN, STATIONS, RULES, makeOrder, plan, policy, run, look, value, FACTS } from './engine.js';
import { SHOP } from './w-shop.js';

export const W = SHOP.w, RESULTS = SHOP.res;
export const START = 200; // Monday-morning story time: 10:20 AM on the first day
const days = workDays(TODAY, 12);
export const when = (m) => { const d = new Date(days[Math.min(11, Math.floor(m / DAY_MIN))]); d.setHours(7, m % DAY_MIN, 0, 0); return d; };
export const clock = (m) => { const d = when(Math.max(0, m)); return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${fmtTime(d.toISOString())}`; };
const minuteOf = (iso) => { const d = new Date(iso), k = days.findIndex((x) => x.toDateString() === d.toDateString()); return k < 0 ? (d < days[0] ? 0 : 11 * DAY_MIN) : k * DAY_MIN + Math.max(0, Math.min(DAY_MIN, (d.getHours() - 7) * 60 + d.getMinutes())); };

export const state = () => rec('shop', 'SH-1') || { downs: [], rush: [], t: START };
export function change(patch, actor, label) { const s = state(); if (rec('shop', 'SH-1')) updateRec('shop', 'SH-1', patch, actor, label); else createRec('shop', 'SH-1', { downs: s.downs, rush: s.rush, t: s.t, ...patch }, actor, label); }

export function orders(rush = state().rush) {
  const install = db.jobs.filter((j) => j.made && j.status !== 'cancelled').map((j) => ({ m: j.made, job: j.id, name: customer(j.customerId).name, due: Math.max(120, minuteOf(j.start) - 30), rate: Math.round(j.price / 22) }));
  return [...install.map((x) => makeOrder(x.m.id, x.m.product, x.m.qty, x.m.gauge, x.m.color, x.due, x.rate, { name: x.name, job: x.job })), ...COUNTER.map((c) => makeOrder(c.id, c.product, c.qty, c.gauge, c.color, c.due, c.rate, { name: c.name }))]
    .map((o) => (rush.includes(o.id) ? { ...o, due: Math.min(o.due, DAY_MIN * 1.5), rate: Math.max(o.rate, 160) * 3, rush: true } : o));
}

// The plan before anything went wrong, then again after each thing that did.
let memo = {};
export function current(s = state()) {
  const key = JSON.stringify([s.downs, s.rush, db.jobs.filter((j) => j.made).map((j) => j.start + j.status)]); if (memo.key === key) return memo;
  const t0 = performance.now(), base = plan(orders([]), W, {}, 160), os = orders(s.rush), ev = [...s.downs.map((d) => d.at), ...(s.rush.length ? [s.t] : [])].sort((a, b) => a - b);
  let now = base, stay = base;
  if (ev.length) { const from = ev.at(-1); stay = run(os, { downs: s.downs, prefix: base.ops, from: Infinity, pick: RULES.fifo.pick }); now = plan(os, W, { downs: s.downs, prefix: base.ops, from }, 260); if (stay.cost <= now.cost + 1) now = Object.assign(stay, { tried: 261 }); }
  const rules = Object.entries(RULES).map(([k, r]) => ({ k, name: r.name, cost: run(os, { downs: s.downs, prefix: ev.length ? base.ops : null, from: ev.at(-1) || 0, pick: r.pick }).cost }));
  return (memo = { key, base, now, stay, orders: os, rules, ms: performance.now() - t0, changed: ev.length > 0 });
}

// What a four-hour stop would cost at each station, starting now.
export function weak() { const c = current(), s = state(); return STATIONS.map((st, i) => { const r = plan(c.orders, W, { downs: [...s.downs, { s: i, at: s.t, mins: 240 }], prefix: c.now.ops, from: s.t }, 24); return { i, name: st.name, extra: Math.max(0, r.cost - c.now.cost) }; }).sort((a, b) => b.extra - a.extra); }

// Why this order went next at this station: the planner's score for everyone
// who was waiting, and the facts that moved the winner's score the most.
export function why(op) {
  const c = current(); let found = null; const s = state(), w = policy(W);
  run(c.orders, { downs: s.downs, prefix: c.now.ops, from: Infinity, pick: w, });
  // Rebuild the moment: everything that had started before this choice.
  const before = c.now.ops.filter((x) => x.start < op.start || (x.start === op.start && c.now.ops.indexOf(x) < c.now.ops.indexOf(op)));
  const n = c.orders.length, at = new Int16Array(n), ready = Float64Array.from(c.orders, (o) => o.release || 0), free = new Float64Array(STATIONS.length), last = Array(STATIONS.length).fill(null), left = c.orders.map((o) => o.ops.reduce((a, x) => a + x.p, 0));
  for (const x of before) { at[x.i]++; ready[x.i] = x.end; free[x.s] = x.end; left[x.i] -= c.orders[x.i].ops[x.k].p; const st = STATIONS[x.s].setup; if (st) last[x.s] = c.orders[x.i][st]; }
  const queues = STATIONS.map(() => []); c.orders.forEach((o, i) => { if (at[i] < o.ops.length) queues[o.ops[at[i]].s].push(i); });
  const q = queues[op.s].filter((i) => ready[i] <= op.start), ctx = { orders: c.orders, at, ready, free, last, left, queues, downs: s.downs, t: op.start, s: op.s, q };
  const list = q.map((i) => ({ o: c.orders[i], x: look(ctx, i) })).map((r) => ({ ...r, v: value(r.x, W) })).sort((a, b) => b.v - a.v), me = list.find((r) => r.o.id === op.id);
  if (me) { const avg = FACTS.map((_, k) => list.reduce((a, r) => a + r.x[k], 0) / list.length); found = FACTS.map((f, k) => { const y = me.x.slice(); y[k] = avg[k]; return { f, d: me.v - value(y, W) }; }).filter((r) => r.d > 0.02).sort((a, b) => b.d - a.d).slice(0, 3); }
  return { list, why: found || [], rank: list.indexOf(me) + 1 };
}

// Plain sentences a foreman might type. A handful of patterns, read here.
export function command(text) {
  const s = text.toLowerCase(), c = current(), st = STATIONS.findIndex((x) => x.name.toLowerCase().split(' ').some((w) => w.length > 4 && !['bench', 'check'].includes(w) && s.includes(w))) , o = c.orders.find((x) => s.includes(x.id.toLowerCase()) || s.includes(x.name.toLowerCase().split(' ')[0]) && x.name !== 'Van stock');
  const h = s.match(/(\d+(?:\.\d+)?)\s*(h|hour)/), min = s.match(/(\d+)\s*min/), mins = h ? +h[1] * 60 : min ? +min[1] : /all day|today/.test(s) ? 280 : 240;
  if (/\bwhy\b/.test(s) && o) return { do: 'why', o };
  if (st >= 0 && /down|broke|stop|stuck|repair|out of|fail|not work|jam|what if/.test(s)) return { do: /what if|would/.test(s) ? 'whatif' : 'down', st, mins };
  if (o && /rush|first|urgent|sooner|earlier|priority|hurry|today|tomorrow|asap/.test(s)) return { do: 'rush', o };
  if (o && /when|ready|status|where/.test(s)) return { do: 'when', o };
  if (/late/.test(s)) return { do: 'late' };
  if (/reset|start over|back to normal/.test(s)) return { do: 'reset' };
  return { do: 'none' };
}
