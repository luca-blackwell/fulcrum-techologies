// The money side of the system: what each job really cost, timesheets and
// payroll, and the owner's cash forecast. All of it is worked out from the same
// jobs, check-ins and parts the rest of the system uses, so nothing is typed in
// twice.

import { db, TODAY, DAY, IND, CATALOG, defaultParts, person, sameDay } from './data.js';

export const BURDEN = 1.3; // payroll taxes, insurance and benefits on top of the hourly rate
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const jit = (s, a, b) => a + (hash(s) % 1000) / 1000 * (b - a);
export const part = (sku) => CATALOG.find((p) => p.sku === sku);

// ---------- job costing ----------
export function jobCost(j) {
  const svc = j.svc || j.title;
  const actual = j.checkin && j.doneAt ? Math.max(0.5, (new Date(j.doneAt) - new Date(j.checkin.t)) / 3600000) : null;
  const hours = actual ?? +(j.hours * jit(j.id + 'h', 0.85, 1.3)).toFixed(1);
  const tech = person(j.techId);
  const rate = (tech?.rate || 30) * BURDEN;
  const used = j.parts || defaultParts(svc).map((p) => ({ ...p, qty: p.qty * (jit(j.id + p.sku, 0, 1) < 0.2 ? 2 : 1) }));
  const parts = used.filter((p) => p.qty > 0).map((p) => { const c = part(p.sku); return { sku: p.sku, name: c?.name || p.sku, qty: p.qty, cost: (c?.cost || 0) * p.qty }; });
  const partsTotal = parts.reduce((s, p) => s + p.cost, 0);
  const travel = IND.key === 'logistics' ? j.hours * 18 : 22; // fuel and vehicle
  const labor = hours * rate;
  const total = labor + partsTotal + travel;
  const margin = j.price - total;
  return { hours, actual: actual != null, rate, labor, parts, partsTotal, travel, total, margin, pct: j.price ? margin / j.price : 0 };
}

const DONE = ['done', 'invoiced', 'paid'];
export function marginBy(days, key) {
  const out = {};
  for (const j of db.jobs) {
    if (!DONE.includes(j.status) || (TODAY - new Date(j.start)) / DAY > days || new Date(j.start) > Date.now()) continue;
    const k = key(j), c = jobCost(j);
    (out[k] ||= { rev: 0, cost: 0, n: 0, losing: 0 });
    out[k].rev += j.price; out[k].cost += c.total; out[k].n++; if (c.margin < 0) out[k].losing++;
  }
  return Object.entries(out).map(([k, v]) => ({ k, ...v, margin: v.rev - v.cost, pct: v.rev ? (v.rev - v.cost) / v.rev : 0 }));
}

// ---------- timesheets ----------
export function weekStart(d = TODAY) { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(0, 0, 0, 0); return x; }
export const weekKey = (d = TODAY) => weekStart(d).toISOString().slice(0, 10);

export function timesheet(techId, ws = weekStart()) {
  const t = person(techId);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(ws.getTime() + i * DAY);
    if (day > Date.now()) { days.push(null); continue; }
    const js = db.jobs.filter((j) => j.techId === techId && sameDay(j.start, day) && j.status !== 'cancelled' && (DONE.includes(j.status) || j.status === 'in_progress' || new Date(j.start) < Date.now())).sort((a, b) => a.start.localeCompare(b.start));
    if (!js.length) { days.push(null); continue; }
    const first = js[0], last = js[js.length - 1];
    const tin = first.checkin ? new Date(new Date(first.checkin.t) - 25 * 60000) : new Date(new Date(first.start) - jit(techId + day, 20, 50) * 60000);
    let tout = last.doneAt ? new Date(new Date(last.doneAt).getTime() + 30 * 60000) : new Date(new Date(last.start).getTime() + (last.hours + jit(techId + day + 'o', 0.6, 2.4)) * 3600000);
    const span = (tout - tin) / 3600000;
    if (span < 7 && day.getDay() % 6) tout = new Date(tin.getTime() + jit(techId + day + 'm', 7.5, 9.5) * 3600000);
    const open = sameDay(day.toISOString(), TODAY) && tout > Date.now();
    if (open) tout = new Date();
    const hrs = Math.max(0, (tout - tin) / 3600000 - (span > 6 ? 0.5 : 0));
    days.push({ day, tin, tout, hrs: Math.round(hrs * 4) / 4, open, jobs: js.length, gps: js.some((j) => j.checkin) });
  }
  const total = days.reduce((s, d) => s + (d?.hrs || 0), 0);
  const reg = Math.min(40, total), ot = Math.max(0, total - 40);
  return { tech: t, days, total, reg, ot, pay: reg * t.rate + ot * t.rate * 1.5, approved: db.tsok.some((a) => a.id === `${techId}-${weekKey(ws)}`) };
}
export const techs = () => db.staff.filter((s) => s.role === 'technician');

// ---------- cash ----------
export const OPENING_CASH = { facilities: 214300, logistics: 186900, home: 152600 }[IND.key];
export const FIXED_MONTHLY = { facilities: 41000, logistics: 58000, home: 36000 }[IND.key]; // rent, trucks, office salaries, software
export function cashForecast(weeks = 8) {
  const start = weekStart();
  const rows = [];
  let bal = OPENING_CASH;
  const payroll = techs().reduce((s, t) => s + timesheet(t.id).reg * t.rate, 0) * BURDEN || techs().length * 40 * 30 * BURDEN;
  const mrr = db.contracts.filter((c) => c.active).reduce((s, c) => s + c.monthly, 0);
  for (let w = 0; w < weeks; w++) {
    const a = start.getTime() + w * 7 * DAY, b = a + 7 * DAY;
    const due = (j) => new Date(j.start).getTime() + 12 * DAY;
    let inflow = db.jobs.filter((j) => j.status === 'invoiced' && Math.max(due(j), Date.now()) >= a && Math.max(due(j), Date.now()) < b).reduce((s, j) => s + j.price, 0);
    inflow += db.jobs.filter((j) => ['scheduled', 'in_progress', 'done', 'new'].includes(j.status) && due(j) >= a && due(j) < b).reduce((s, j) => s + j.price * (j.status === 'new' ? 0.6 : 0.97), 0);
    if (w >= 2) inflow += (mrr * 12 / 52) * 0.8 + payroll * 1.7; // work not booked yet, from the usual run rate
    const supplies = db.pos.filter((o) => o.status !== 'received' || Date.now() - new Date(o.receivedAt) < 21 * DAY).reduce((s, o) => s + o.lines.reduce((x, l) => x + (part(l.sku)?.cost || 0) * l.qty, 0), 0) / 3 + payroll * 0.22;
    const fixed = new Date(b).getMonth() !== new Date(a).getMonth() || w === 0 && TODAY.getDate() <= 7 ? FIXED_MONTHLY : FIXED_MONTHLY * 0.12;
    const out = payroll + supplies + fixed;
    bal += inflow - out;
    rows.push({ week: new Date(a), inflow, out, payroll, fixed, supplies, bal });
  }
  return rows;
}

// ---------- map ----------
// A stylized map of Austin. Every site gets a fixed spot from its address.
export const YARD = { x: 0.62, y: 0.58, name: `${IND.company.split(' ')[0]} yard` };
export function spot(site) { const h = hash(site.address); return { x: 0.08 + (h % 1000) / 1000 * 0.84, y: 0.1 + ((h >>> 10) % 1000) / 1000 * 0.78 }; }

export function whereIs(techId, sites, now = Date.now()) {
  const js = db.jobs.filter((j) => j.techId === techId && sameDay(j.start, TODAY) && j.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start));
  const at = (j) => spot(sites(j));
  const end = (j) => (j.doneAt ? new Date(j.doneAt).getTime() : new Date(j.start).getTime() + j.hours * 3600000);
  const onSite = js.find((j) => j.status === 'in_progress' || (j.status === 'scheduled' && new Date(j.start) <= now && end(j) > now && !j.id.startsWith('J-2048')));
  if (onSite) return { ...at(onSite), state: 'site', job: onSite, route: js };
  const next = js.find((j) => j.status === 'scheduled' && new Date(j.start) > now);
  const prev = [...js].reverse().find((j) => DONE.includes(j.status) || end(j) <= now);
  const from = prev ? at(prev) : YARD;
  if (next) {
    const leave = prev ? end(prev) : new Date(next.start).getTime() - 3600000;
    const arrive = next.enRoute ? new Date(next.enRoute.eta).getTime() : new Date(next.start).getTime();
    const f = Math.min(1, Math.max(0, (now - leave) / Math.max(1, arrive - leave)));
    const to = at(next);
    if (f <= 0 || (!next.enRoute && arrive - now > 50 * 60000)) return { ...from, state: prev ? 'idle' : 'yard', next, route: js };
    return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f, state: 'driving', next, eta: arrive, route: js };
  }
  return { ...(prev ? at(prev) : YARD), state: js.length ? 'finished' : 'yard', route: js };
}
