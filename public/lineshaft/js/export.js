// The plan as files other programs can open. Made here, sent nowhere.
import { MACHINES, MODELS, ROUTE, T0, COMPANY } from './data.js';
import { NM } from './engine.js';
import { personAt, machineName } from './trace.js';

// Clock minutes to a real date. The demo week starts on this week's Monday.
function monday() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return d; }
const date = (wall) => { const d = monday(); d.setDate(d.getDate() + Math.floor(wall / 1440)); d.setMinutes(Math.round(wall % 1440)); return d; };
const two = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;

// A cell that starts like a formula would run when the file is opened, so it
// gets a quote mark in front. Customer names can come from a visitor's own file.
export const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function weekCSV(st, plan, now) {
  const rows = st.ops.map((o, i) => ({ o, i })).filter(({ i }) => plan.end[i] > Math.max(T0, 0) && plan.end[i] > plan.start[i]).sort((a, b) => plan.mach[a.i] - plan.mach[b.i] || plan.start[a.i] - plan.start[b.i]);
  const line = ({ o, i }) => { const od = st.orders[o.order], from = st.cal.wall(plan.start[i]); return [machineName(plan.mach[i]), stamp(date(from)), stamp(date(st.cal.end(plan.end[i]))), od.id, od.customer, od.product || MODELS[od.model].name, ROUTE[o.step].part, o.qty, plan.mach[i] === NM ? '' : personAt(plan.seat[i], from), plan.end[i] <= now ? 'Done' : plan.start[i] <= now ? 'Running' : 'Planned', stamp(date(od.due))]; };
  return '\ufeff' + [['Machine', 'Start', 'End', 'Order', 'Customer', 'Product', 'Part', 'Quantity', 'Person', 'Status', 'Order due'], ...rows.map(line)].map((r) => r.map(cell).join(',')).join('\r\n');
}
// One person's jobs as calendar entries.
const text = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/[\r\n]+/g, ' ');
export function calendarFile(st, plan, list, who) {
  const f = (d) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}T${two(d.getHours())}${two(d.getMinutes())}00`;
  const events = list.map((i) => { const o = st.ops[i], od = st.orders[o.order], m = MACHINES[plan.mach[i]].name; return ['BEGIN:VEVENT', `UID:${od.id}-${i}@lineshaft`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${f(date(st.cal.wall(plan.start[i])))}`, `DTEND:${f(date(st.cal.end(plan.end[i])))}`, `SUMMARY:${text(`${m}: ${o.qty} for ${od.customer}`)}`, 'END:VEVENT'].join('\r\n'); });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${COMPANY.name}//Lineshaft//EN`, `X-WR-CALNAME:${text(who)}`, ...events, 'END:VCALENDAR'].join('\r\n');
}
export function save(name, content, type) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
