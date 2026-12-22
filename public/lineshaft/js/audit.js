// Checks a finished plan against the rules of a real factory, without trusting
// the engine that made it. Used by the tests and by the lab on the build page.
import { MACHINES, SEATS } from './data.js';
import { NM } from './engine.js';

export function audit(st, plan) {
  const bad = []; let checks = 0;
  const ok = (c, what) => { checks++; if (!c) bad.push(what); };
  const E = 1e-6, byM = new Map(), byS = new Map(), units = new Map(), used = st.lots.map(() => 0);
  st.ops.forEach((o, i) => {
    const m = plan.mach[i], s = plan.seat[i], a = plan.start[i], b = plan.end[i];
    ok(b >= a, `job ${i} ends before it starts`);
    if (m < NM) { ok(MACHINES[m].g === o.g, `job ${i} is on the wrong kind of machine`); ok(s >= 0 && SEATS[s].skill === o.skill, `job ${i} has nobody qualified`); }
    for (const p of o.pre) ok(a >= plan.end[p] - E, `job ${i} starts before its parts are ready`);
    if (m < NM) (byM.get(m) || byM.set(m, []).get(m)).push(i);
    if (m < NM) for (const w of st.windows || []) if (w.m === m) ok(b <= w.a + E || a >= w.b - E, `job ${i} runs during a planned repair`);
    if (s >= 0) (byS.get(s) || byS.set(s, []).get(s)).push(i);
    const k = `${o.order}/${o.step}`; units.set(k, (units.get(k) || 0) + o.qty);
    for (const [l, q] of plan.use[i] || []) { used[l] += q; if (!st.fixed[i]) ok(st.cal.work(st.lots[l].wall) <= a + E, `job ${i} used parts that had not arrived`); }
    if (!st.fixed[i] && m < NM) ok(a >= st.machineUp[m] - E && a >= st.seatUp[s] - E, `job ${i} runs on something that is out of action`);
  });
  for (const list of [...byM.values(), ...byS.values()]) { list.sort((x, y) => plan.start[x] - plan.start[y] || plan.end[x] - plan.end[y]); for (let j = 1; j < list.length; j++) ok(plan.start[list[j]] >= plan.end[list[j - 1]] - E, `jobs ${list[j - 1]} and ${list[j]} overlap`); }
  for (const [k, q] of units) { const [n, step] = k.split('/').map(Number), o = st.orders[n]; ok(q === o.qty + (step < 10 ? o.remade || 0 : 0), `units appeared or vanished in ${k}`); }
  used.forEach((q, l) => ok(q <= st.lots[l].qty, `more used from ${st.lots[l].id} than was delivered`));
  return { checks, bad };
}
