// Choosing when to repair a machine that is wearing out. Too soon gets in the way
// of the week; too late and it breaks first. Every slot is tried in a copy.
import { strike } from './session.js';
import { search } from './planner.js';
import { health, SERVICE } from './health.js';
import { exposure } from './risk.js';

const DAY = 1440;
// Two-hour steps through open hours, from tomorrow 8 AM, when a technician can be here.
export function slots(st, t, h) {
  const out = [], now = st.cal.wall(t), until = Math.max(st.cal.wall(h.late), now + 2 * DAY);
  for (let d = Math.floor(now / DAY) + 1; out.length < 24 && d * DAY < until; d++) if (d % 7 < 5) for (let hr = 8; hr <= 18; hr += 2) out.push(st.cal.work(d * DAY + hr * 60));
  return out;
}
export function weigh(s, t, m, onOne = null) {
  const h = health(s.st, s.plan, m, t); if (!h.warn) return null;
  const broken = exposure(s, Math.max(t, Math.min(h.mid, s.st.cal.work(s.st.cal.wall(t) + 7 * DAY))), m), rows = [], now = s.plan.fees;
  for (const at of slots(s.st, t, h)) {
    const x = strike(s, t, { kind: 'service', m, at: Math.round(at) }), r = search(x.st, { budget: 70, stopAt: now + 1 });
    const risk = h.chanceBy(at), late = Math.max(0, Math.min(r.res.fees, x.plan.fees) - now);
    const row = { at: Math.round(at), risk, late, total: SERVICE.price + (1 - risk) * late + risk * broken.best };
    rows.push(row); onOne?.(row);
  }
  return { rows, broken, best: rows.reduce((a, b) => (b.total < a.total ? b : a)) };
}
