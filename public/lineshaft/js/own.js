// A visitor's own order list, planned on this factory. Everything stays here.
import { seedLots, T0 } from './data.js';
import { freshState } from './engine.js';
import { search } from './planner.js';
import { begin } from './session.js';
import { parseCSV, decode, readOrders, toOrders, LIMITS } from './csv.js';

const MONDAY = 14 * 1440;

// First and last due day to try, in working days from Monday. Tightest first.
const DAYS = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6], [3, 8]];

function plan(orders) {
  const st = freshState(orders, seedLots(orders).map((l) => ({ ...l, wall: MONDAY }))); st.t = T0;
  return begin(st, search(st, { budget: 300 }).res);
}

// The visitor's week has to start on time, but only just: with too much slack,
// breaking a machine would change nothing. So take the tightest dates that work,
// and make the list smaller only when no dates do.
export function ownWeek(read) {
  let orders = null, s = null;
  for (let size = 330; size > 60; size *= 0.75) for (const days of DAYS) {
    s = plan(orders = toOrders(read, MONDAY, size, days));
    if (s.plan.fees < 1) return s;
  }
  // A list no size can fit: give the last late orders another day until it does.
  for (let tries = 0; s.plan.fees >= 1 && tries < 10; tries++) {
    s = plan(orders = orders.map((o, k) => (s.st.cal.end(s.plan.fin[k]) > o.due ? { ...o, due: o.due + (Math.floor(o.due / 1440) % 7 === 4 ? 3 : 1) * 1440 } : o)));
  }
  return s;
}

export const fromText = (text) => readOrders(parseCSV(text));

const SAVE_AS = 'Save it as Excel (.xlsx) or CSV first.';
export async function fromFile(f) {
  if (!f.size) return { error: 'That file is empty.' };
  if (f.size > LIMITS.bytes) return { error: 'It’s too big. Keep it under 5 MB.' };
  const bytes = await f.arrayBuffer(), b = new Uint8Array(bytes);
  if (b[0] === 0x50 && b[1] === 0x4b) { // a zip: an Excel workbook, or something else
    try {
      const { readXLSX } = await import('./xlsx.js'); let first = null;
      for (const rows of await readXLSX(bytes)) { const r = readOrders(rows); if (!r.error) return r; first ||= r; }
      return first;
    } catch { return { error: `I can’t read that file. ${SAVE_AS}` }; }
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) return { error: `That’s an old or password-protected Excel file. ${SAVE_AS}` };
  const text = decode(bytes);
  if (/^%PDF/.test(text) || text.includes('\0')) return { error: `That isn’t a spreadsheet. ${SAVE_AS}` };
  return fromText(text);
}
