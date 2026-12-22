// One sentence on why an order is ready when it is.
import { MACHINES, ITEMS } from './data.js';
import { NM } from './engine.js';
import { whyWait } from './numbers.js';
import { the } from './util.js';

const hours = (m) => { const h = Math.round(m / 60); return h < 1 ? 'under an hour' : h === 1 ? '1 working hour' : `${h} working hours`; };
export function why(st, plan, k) {
  const r = whyWait(st, plan, k); if (!r) return '';
  const w = r.waits[0]; if (!w || w.wait < 30) return `It never waits. It’s ${hours(r.work)} of work from start to truck.`;
  const at = w.m === NM ? 'the partner shop' : the(MACHINES[w.m].name), behind = w.behind != null && w.behind !== k ? `, behind ${st.orders[w.behind].customer}` : '';
  const what = { parts: `for ${ITEMS[w.item ?? 0].name.toLowerCase()} to arrive`, repair: `for ${at} to be repaired`, machine: `for ${at}${behind}`, person: `for a free ${['machinist', 'technician', 'assembler'][w.skill ?? 0]}${behind}`, turn: `for its turn at ${at}` }[w.why];
  return `Its longest wait is ${hours(w.wait)} ${what}. The work itself takes ${hours(r.work)}.`;
}
