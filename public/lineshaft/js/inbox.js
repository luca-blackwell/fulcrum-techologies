// The messages that reach the factory in a normal week. The wording is written
// here, but nothing about them is: each one goes through the same reader as
// whatever a visitor types, and it only shows up if it can happen right now.
import { SEATS, MODELS } from './data.js';
import { tested } from './events.js';
import { personAt } from './trace.js';
import { read } from './read.js';
import { soon } from './util.js';

const DAY = 1440;
export function samples(s, t) {
  const { st, plan } = s, now = st.cal.wall(Math.max(t, st.t)), day = Math.floor(now / DAY), hour = (d) => soon(d, now).replace(/ 5:00 PM$/, '').replace(/^next (\w+)$/, 'next $1');
  const open = st.orders.map((o, i) => i).filter((i) => st.cal.end(plan.fin[i]) > now), out = [];
  const add = (id, from, role, how, text) => out.push({ id, from, role, how, text });
  const at = (seat) => personAt(seat, now), long = (d) => ({ Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday' }[soon(d, now).replace('next ', '').slice(0, 3)] ?? '');
  const date = (d) => (hour(d).startsWith('next') ? 'next ' : '') + long(d);

  add('grinder', at(3), 'Machinist', 'Text', 'grinder just made a horrible bang and stopped. spindle’s shot i think');
  // A customer who wants more, two or three working days from now.
  const buyer = open.find((i) => st.orders[i].due > now + 2 * DAY) ?? open[0];
  if (buyer != null) { const o = st.orders[buyer]; let d = day + 3; while (d % 7 > 4) d++; add('more', o.customer, 'Customer', 'Email', `Any chance of ${Math.min(14, Math.max(4, o.qty))} more ${o.product || MODELS[o.model].name} by ${date(d * DAY + 1020)}? We have a crew waiting.`); }
  add('truck', 'Keowee Bronze', 'Supplier', 'Email', 'Our truck is stuck in Knoxville with the snow. Your bronze will be 2 days late. Very sorry.');
  add('sick', at(8), 'Technician', 'Text', `Morning. I’ve got the flu, won’t be in till ${date((day + (day % 7 > 2 ? 7 - (day % 7) : 2)) * DAY + 1020)}. Sorry!`);
  const bad = open.filter((i) => tested(st, plan, i, 6, t))[0];
  if (bad != null) add('test', at(9), 'Pressure test', 'Text', `6 pumps for ${st.orders[bad].customer} just failed the pressure test. Cracked castings.`);
  const early = open.filter((i) => i !== buyer && i !== bad && st.orders[i].due > now + 3 * DAY)[0];
  if (early != null) { const o = st.orders[early]; let d = Math.floor(o.due / DAY) - 1; while (d % 7 > 4) d--; add('sooner', o.customer, 'Customer', 'Email', `Our site is ready early. Could we get our ${o.asked ?? o.qty} pumps on ${date(d * DAY + 1020)} instead?`); }
  return out.filter((m) => read(full(m), { s, t }).kind === 'hit');
}
// The reader also sees who a message is from, like anyone who opens it would.
const staff = new Set(SEATS.flatMap((x) => [x.day, x.eve]));
export const full = (m) => (staff.has(m.from) && m.id !== 'sick' ? m.text : `${m.from}: ${m.text}`);
