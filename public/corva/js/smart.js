// The thinking parts of Corva, kept apart from the screens: who should take a
// job, the best order to drive a day, open times to book, what needs attention,
// the equipment at each site, reviews, and plain questions about the business.
// Everything here is worked out from the same jobs and records the rest of the
// demo uses. Nothing is random and nothing calls a server or an AI model.

import { db, TODAY, DAY, IND, CATALOG, person, customer, site, sameDay, rec, fmtMoney, fmtTime } from './data.js';
import { spot, YARD, jobCost, marginBy, weekStart, part } from './biz.js';
import { order as routeOrder } from './route.js';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const DONE = ['done', 'invoiced', 'paid'];
const H = 3600000;
export const techList = () => db.staff.filter((s) => s.role === 'technician');

// ---------- skills ----------
// Which skill a service needs. null means anyone on the team can do it.
const NEEDS = {
  facilities: { 'Boiler service': /HVAC/, 'AC unit repair': /HVAC/, 'Electrical inspection': /Electrical/, 'Leak repair': /Plumbing/, 'Fire alarm test': /Fire/, 'LED lighting retrofit': /Electrical/, 'Ventilation clean': /HVAC/, 'Water heater install': /Plumbing/ },
  logistics: { 'Refrigerated delivery': /Reefer/, 'Freight pickup': /Class A/, 'Liftgate delivery': /Liftgate/, 'Full truckload': /Class A/, 'Expedited LTL': /Class A/ },
  home: { 'AC tune-up': /HVAC/, 'AC repair': /HVAC/, 'Furnace service': /HVAC/, 'Drain cleaning': /Plumbing/, 'Leak repair': /Plumbing/, 'Water heater replacement': /Plumbing|Water heaters/, 'Electrical panel upgrade': /Electrical/, 'Ceiling fan install': /Electrical/, 'Smart thermostat install': /Smart home|HVAC/ },
}[IND.key];
export const skillFor = (svc) => NEEDS[svc] || null;
export const skillName = (svc) => { const r = skillFor(svc); return r ? r.source.split('|')[0] : null; };
export const canDo = (tech, svc) => { const r = skillFor(svc); return !r || r.test(tech.skills || ''); };

// ---------- driving ----------
// The map is about 22 miles across. Roads are about 1.3 times longer than a
// straight line, and the average speed across town is 28 mph.
const MILES = 22, ROAD = 1.3, MPH = 28;
export function miles(a, b) { const dx = a.x - b.x, dy = (a.y - b.y) * 0.6; return Math.hypot(dx, dy) * MILES * ROAD; }
export const driveMin = (a, b) => Math.round((miles(a, b) / MPH) * 60 + (miles(a, b) > 0.05 ? 4 : 0));
const at = (j) => spot(site(j));
const end = (j) => new Date(j.start).getTime() + j.hours * H;

function dayOf(techId, day, skip) {
  return db.jobs.filter((j) => j.techId === techId && j.id !== skip && j.status !== 'cancelled' && sameDay(j.start, day)).sort((a, b) => a.start.localeCompare(b.start));
}
function weekHours(techId, day) {
  const a = weekStart(day).getTime(), b = a + 7 * DAY;
  return db.jobs.filter((j) => j.techId === techId && j.status !== 'cancelled' && new Date(j.start) >= a && new Date(j.start) < b).reduce((s, j) => s + j.hours, 0);
}

// ---------- smart dispatch ----------
// Every person on the team is checked against two hard rules (the right skill,
// and free at that time with half an hour either side), then the rest are
// scored on drive time from their previous stop, how full their day is,
// whether they have worked for this customer before, and overtime.
export function candidates(job, startIso = job.start) {
  const t0 = performance.now();
  const start = new Date(startIso).getTime(), stop = start + job.hours * H;
  const day = new Date(start);
  const to = at(job);
  const ranked = [], excluded = [];
  for (const t of techList()) {
    if (!canDo(t, job.svc || job.title)) { excluded.push({ tech: t, why: `no ${skillName(job.svc || job.title)} skill` }); continue; }
    const mine = dayOf(t.id, day, job.id);
    const clash = mine.find((j) => new Date(j.start).getTime() < stop + 0.5 * H && end(j) > start - 0.5 * H);
    if (clash) { excluded.push({ tech: t, why: `busy ${fmtTime(clash.start)} to ${fmtTime(new Date(end(clash)).toISOString())}` }); continue; }
    const prev = [...mine].reverse().find((j) => end(j) <= start);
    const from = prev ? at(prev) : YARD;
    const drive = driveMin(from, to);
    if (prev && end(prev) + drive * 60000 > start) { excluded.push({ tech: t, why: `can't get there in time from ${customer(prev.customerId).name}` }); continue; }
    const load = mine.reduce((s, j) => s + j.hours, 0);
    const past = db.jobs.filter((j) => j.techId === t.id && j.customerId === job.customerId && DONE.includes(j.status)).length;
    const wk = weekHours(t.id, day) + job.hours;
    const ot = Math.max(0, wk - 40);
    const score = Math.round(100 - drive * 1.1 - load * 3 + Math.min(past, 5) * 3 - ot * 4 + (t.id === 't1' ? 0 : 0));
    const why = [`${drive} min drive from ${prev ? customer(prev.customerId).name : 'the yard'}`, `${load ? load + ' h booked that day' : 'nothing else booked that day'}`];
    if (past) why.push(`has done ${past} job${past > 1 ? 's' : ''} for ${customer(job.customerId).name}`);
    if (ot) why.push(`would go ${Math.round(ot * 10) / 10} h into overtime`);
    ranked.push({ tech: t, score, drive, load, past, ot, why });
  }
  ranked.sort((a, b) => b.score - a.score || a.drive - b.drive);
  return { ranked, excluded, ms: performance.now() - t0, checked: techList().length };
}

// ---------- route optimisation ----------
// The jobs a person has already started, finished or that are fixed in time
// stay where they are. The rest of the day is put in the shortest order:
// nearest stop first, then 2-opt swaps until no swap makes the route shorter.
// Start times are then worked out again from the drive times.
function tourLen(from, stops) { let s = 0, p = from; for (const x of stops) { s += miles(p, x.p); p = x.p; } return s; }
function tourMin(from, stops) { let s = 0, p = from; for (const x of stops) { s += driveMin(p, x.p); p = x.p; } return s; }

export function optimizeDay(techId, day) {
  const all = dayOf(techId, day);
  const now = Date.now();
  const fixed = (j) => j.status !== 'scheduled' || new Date(j.start).getTime() < now + 20 * 60000 || /^J-2048[12]$/.test(j.id) || j.enRoute;
  const anchors = all.filter(fixed);
  const after = anchors.length ? Math.max(...anchors.map(end)) : 0;
  const move = all.filter((j) => !fixed(j) && new Date(j.start).getTime() >= after);
  if (move.length < 2) return null;
  const last = anchors.filter((j) => end(j) <= after).sort((a, b) => end(a) - end(b)).at(-1);
  const from = last ? at(last) : YARD;
  const stops = move.map((j) => ({ j, p: at(j) }));
  const before = stops.slice().sort((a, b) => a.j.start.localeCompare(b.j.start));
  const order = routeOrder(from, stops, (a, b) => miles(a.p || a, b.p || b)).route;
  // new start times: begin no earlier than the first job was booked
  let t = Math.max(new Date(before[0].j.start).getTime(), after ? after : 0);
  let q = from;
  const times = order.map((s, i) => {
    if (i > 0 || last) t += driveMin(q, s.p) * 60000;
    const st = Math.ceil(t / (15 * 60000)) * 15 * 60000;
    q = s.p; t = st + s.j.hours * H;
    return { id: s.j.id, start: new Date(st).toISOString(), was: s.j.start };
  });
  return {
    tech: person(techId), from,
    before: { stops: before, miles: tourLen(from, before), min: tourMin(from, before) },
    after: { stops: order, miles: tourLen(from, order), min: tourMin(from, order), times },
    fixed: anchors.length,
  };
}

export function optimizeAll(day) {
  const t0 = performance.now();
  const plans = techList().map((t) => optimizeDay(t.id, day)).filter((x) => x && x.before.miles - x.after.miles > 0.2);
  return { plans, ms: performance.now() - t0, miles: plans.reduce((s, x) => s + x.before.miles - x.after.miles, 0), min: plans.reduce((s, x) => s + x.before.min - x.after.min, 0) };
}

// ---------- online booking ----------
// Open times for a new job, from real gaps in the team's days. Each time is
// checked with the same rules as smart dispatch, and the best person is named.
export function openSlots(svc, siteId, customerId, days = 6) {
  const s = IND.services.find((x) => x.name === svc) || IND.services[0];
  const out = [];
  for (let d = 1; out.length < 9 && d <= days + 2; d++) {
    const day = new Date(TODAY.getTime() + d * DAY);
    if (day.getDay() === 0) continue;
    const dayOut = [];
    for (const h of [8, 9, 10, 11, 13, 14, 15]) {
      if (h + s.hrs > 18) continue;
      const st = new Date(day); st.setHours(h, 0, 0, 0);
      const fake = { id: 'J-0', title: svc, svc, hours: s.hrs, siteId, customerId, start: st.toISOString() };
      const c = candidates(fake);
      if (c.ranked.length) dayOut.push({ start: st.toISOString(), tech: c.ranked[0].tech, score: c.ranked[0].score, drive: c.ranked[0].drive, free: c.ranked.length });
    }
    dayOut.sort((a, b) => b.score - a.score);
    out.push(...dayOut.slice(0, 3).sort((a, b) => a.start.localeCompare(b.start)));
  }
  return out.slice(0, 9);
}

// ---------- equipment at each site ----------
const KINDS = {
  facilities: [['Boiler', ['Boiler service', 'Leak repair']], ['Rooftop AC unit', ['AC unit repair', 'Ventilation clean']], ['Fire alarm panel', ['Fire alarm test']], ['Elevator', ['Elevator safety check']], ['Water heater', ['Water heater install', 'Leak repair']], ['Electrical panel', ['Electrical inspection', 'LED lighting retrofit']]],
  logistics: [['Loading dock', ['Pallet delivery', 'Freight pickup', 'Full truckload']], ['Cold room', ['Refrigerated delivery']], ['Dock leveler', ['Liftgate delivery', 'Expedited LTL']], ['Returns cage', ['Returns pickup', 'Warehouse transfer']]],
  home: [['Central AC', ['AC tune-up', 'AC repair']], ['Furnace', ['Furnace service']], ['Water heater', ['Water heater replacement', 'Leak repair']], ['Electrical panel', ['Electrical panel upgrade', 'Ceiling fan install']], ['Thermostat', ['Smart thermostat install']], ['Main drain', ['Drain cleaning']]],
}[IND.key];
const MAKES = { Boiler: ['Weil-McLain', 'Lochinvar'], 'Rooftop AC unit': ['Carrier', 'Trane'], 'Fire alarm panel': ['Notifier', 'Edwards'], Elevator: ['Otis', 'Schindler'], 'Water heater': ['Rheem', 'A. O. Smith'], 'Electrical panel': ['Square D', 'Eaton'], 'Loading dock': ['Dock 1-4', 'Dock A-C'], 'Cold room': ['Kolpak', 'Polar King'], 'Dock leveler': ['Rite-Hite', 'Blue Giant'], 'Returns cage': ['Cage B', 'Cage 2'], 'Central AC': ['Carrier', 'Lennox'], Furnace: ['Goodman', 'Trane'], Thermostat: ['ecobee', 'Nest'], 'Main drain': ['Cast iron', 'PVC'] };
export const FINDINGS = IND.key === 'logistics' ? ['Damaged dock plate, needs repair', 'Door seal worn, losing cold air', 'Pallets blocking the fire exit'] : ['Worn part, replace soon', 'Small leak found', 'Near end of life, plan a replacement', 'Safety issue, fix now'];

const assetCache = new Map();
export function assetsAt(siteObj) {
  if (assetCache.has(siteObj.id)) return assetCache.get(siteObj.id);
  const h = hash(siteObj.id + IND.key);
  const n = 1 + (h % 3);
  const list = [];
  for (let k = 0; k < n; k++) {
    const [type, svcs] = KINDS[(h >>> (k * 3 + 2)) % KINDS.length];
    if (list.some((a) => a.type === type)) continue;
    const hh = hash(siteObj.id + type);
    const mk = MAKES[type] || ['—'];
    list.push({ id: `A-${siteObj.id.replace(/\D+/g, '')}${k}`, siteId: siteObj.id, type, svcs, make: mk[hh % mk.length], serial: (hh % 900000 + 100000).toString(36).toUpperCase(), installed: TODAY.getFullYear() - 1 - (hh % 16), life: 15 });
  }
  assetCache.set(siteObj.id, list);
  return list;
}
export function assetHistory(a) { return db.jobs.filter((j) => j.siteId === a.siteId && a.svcs.includes(j.svc || j.title) && j.status !== 'cancelled').sort((x, y) => y.start.localeCompare(x.start)); }
export function assetState(a) {
  const hist = assetHistory(a), done = hist.filter((j) => DONE.includes(j.status) && new Date(j.start) <= Date.now());
  const finding = db.quotes.find((q) => q.assetId === a.id && ['requested', 'draft', 'sent'].includes(q.status));
  const age = TODAY.getFullYear() - a.installed;
  const lastAt = done[0] ? new Date(done[0].start) : null;
  const due = !lastAt || (TODAY - lastAt) / DAY > 180;
  return { hist, done, last: done[0] || null, next: hist.find((j) => new Date(j.start) > Date.now()) || null, age, finding, state: finding ? 'finding' : age >= a.life - 1 ? 'old' : due ? 'due' : 'ok' };
}
export function allAssets() { return db.customers.flatMap((c) => c.sites.flatMap((s) => assetsAt(s).map((a) => ({ ...a, customer: c, site: s })))); }

// ---------- reviews ----------
// Past reviews come from the seed (about a third of paid jobs, mostly good,
// a few not). New ones are what clients leave in the portal.
export function reviews() {
  const seeded = [];
  for (const j of db.jobs) {
    if (j.status !== 'paid' || !j.paidAt || new Date(j.paidAt) > Date.now()) continue;
    const h = hash(j.id + 'rv');
    if (h % 100 > 33) continue;
    const r = h % 37 === 0 ? 2 : h % 11 === 0 ? 3 : h % 4 === 0 ? 4 : 5;
    seeded.push({ id: 'rv' + j.id, jobId: j.id, techId: j.techId, customerId: j.customerId, stars: r, text: SAY[r][h % SAY[r].length], at: j.paidAt });
  }
  return [...db.reviews.map((x) => ({ ...x, mine: true })), ...seeded].sort((a, b) => b.at.localeCompare(a.at));
}
const SAY = { 2: ['Came late and had to come back a second time.', 'Work was fine but nobody told us they were running late.'], 3: ['Got the job done, took longer than quoted.', 'OK overall. Left a bit of a mess.'], 4: ['Good work, on time.', 'Quick and friendly. Would book again.', 'Solid job, fair price.'], 5: ['Explained everything and cleaned up after. Great.', 'On time, fast and the photos in the portal were a nice touch.', 'Best service we have had. Booked the next visit already.', 'Fixed it first time.'] };
export function ratingOf(list) { return list.length ? list.reduce((s, r) => s + r.stars, 0) / list.length : 0; }

// ---------- alerts ----------
export function alerts() {
  const now = Date.now(), out = [];
  for (const j of db.jobs) {
    if (j.status === 'scheduled' && sameDay(j.start, TODAY) && new Date(j.start).getTime() < now - 15 * 60000 && !j.checkin && j.techId) out.push({ kind: 'late', sev: 2, text: `${person(j.techId).name} hasn't arrived at ${customer(j.customerId).name}`, sub: `${j.id} was booked for ${fmtTime(j.start)}`, job: j.id });
  }
  const un = db.jobs.filter((j) => j.status === 'new');
  if (un.length) out.push({ kind: 'unassigned', sev: 1, text: `${un.length} job${un.length > 1 ? 's' : ''} without a ${IND.worker}`, sub: `next one ${new Date(un.sort((a, b) => a.start.localeCompare(b.start))[0].start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`, route: 'schedule' });
  const req = db.quotes.filter((q) => q.status === 'requested');
  if (req.length) out.push({ kind: 'request', sev: 1, text: `${req.length} quote request${req.length > 1 ? 's' : ''} to answer`, sub: req.map((q) => customer(q.customerId).name).slice(0, 2).join(', '), quote: req[0].id });
  for (const q of db.quotes) if (q.status === 'sent' && q.sentAt && (now - new Date(q.sentAt)) / DAY > 5) out.push({ kind: 'quote', sev: 0, text: `Quote ${q.id} has had no answer for ${Math.floor((now - new Date(q.sentAt)) / DAY)} days`, sub: `${customer(q.customerId).name} · ${fmtMoney(q.total)}`, quote: q.id, money: true });
  const late = db.jobs.filter((j) => j.status === 'invoiced' && (now - new Date(j.start)) / DAY > 30);
  if (late.length) out.push({ kind: 'overdue', sev: 1, text: `${late.length} invoice${late.length > 1 ? 's' : ''} more than 30 days old`, sub: fmtMoney(late.reduce((s, j) => s + j.price, 0)) + ' outstanding', route: 'invoices', money: true });
  const low = CATALOG.filter((p) => (db.stock[p.sku] ?? 0) <= p.reorder);
  if (low.length) out.push({ kind: 'stock', sev: 0, text: `${low.length} item${low.length > 1 ? 's' : ''} at or below reorder point`, sub: low.map((p) => p.name).slice(0, 2).join(', '), route: 'stock' });
  const drafts = db.pos.filter((o) => o.status === 'draft');
  if (drafts.length) out.push({ kind: 'po', sev: 1, text: `${drafts.length} purchase order${drafts.length > 1 ? 's' : ''} to approve`, sub: drafts.map((o) => o.supplier).join(', '), route: 'stock' });
  return out.sort((a, b) => b.sev - a.sev);
}

// ---------- spend limits ----------
export const LIMITS = { owner: Infinity, finance: 2500, dispatcher: 500 };
export const poTotal = (o) => o.lines.reduce((s, l) => s + (part(l.sku)?.cost || 0) * l.qty, 0);

// ---------- quote options ----------
// Good, better, best. The first option is the quote as the office wrote it.
const EXTRA = IND.key === 'logistics'
  ? [['Text updates and photo proof of delivery', 0.06], ['Guaranteed time window, 2 hours', 0.14]]
  : [['Premium parts with a 2-year warranty', 0.12], ['Check-up visit in 6 months', 0.1]];
export function quoteOptions(q) {
  const base = q.lines.reduce((s, l) => s + l.q * l.p, 0);
  const add = (n) => EXTRA.slice(0, n).map(([d, f]) => ({ d, q: 1, p: Math.round((base * f) / 5) * 5 }));
  return [
    { key: 'good', name: 'Standard', lines: q.lines, note: 'The work as quoted' },
    { key: 'better', name: 'Plus', lines: [...q.lines, ...add(1)], note: EXTRA[0][0] },
    { key: 'best', name: 'Complete', lines: [...q.lines, ...add(2)], note: EXTRA[0][0] + ', ' + EXTRA[1][0].toLowerCase() },
  ].map((o) => ({ ...o, total: o.lines.reduce((s, l) => s + l.q * l.p, 0) }));
}
export const DEPOSIT = 0.2;

// ---------- automations ----------
export const RULES = [
  { id: 'AU-1', name: 'Follow up on quotes', when: 'A quote has had no answer for 3 days', does: 'Text the client a reminder with the link', on: true },
  { id: 'AU-2', name: 'Remind about unpaid invoices', when: 'An invoice is 14 days old and unpaid', does: 'Email the client with a pay link', on: true },
  { id: 'AU-3', name: 'Ask for a review', when: 'A job was paid in the last 2 days', does: 'Text the client a one-tap rating link', on: true },
  { id: 'AU-4', name: 'Reorder stock', when: 'A part is at or below its reorder point', does: 'Draft a purchase order to the supplier', on: false },
];
export const ruleOn = (r) => rec('autos', r.id)?.on ?? r.on;
const handled = (ruleId) => new Set(db.runs.filter((x) => x.rule === ruleId && Date.now() - new Date(x.at) < 3 * DAY).flatMap((x) => x.items));
export function dueFor(r) {
  const now = Date.now(), seen = handled(r.id);
  if (r.id === 'AU-1') return db.quotes.filter((q) => q.status === 'sent' && q.sentAt && (now - new Date(q.sentAt)) / DAY >= 3 && !seen.has(q.id)).map((q) => ({ id: q.id, text: `${customer(q.customerId).contact} · ${q.id}, ${fmtMoney(q.total)}` }));
  if (r.id === 'AU-2') return db.jobs.filter((j) => j.status === 'invoiced' && (now - new Date(j.start)) / DAY >= 14 && !seen.has(j.id)).map((j) => ({ id: j.id, text: `${customer(j.customerId).name} · ${j.invoiceNo}, ${fmtMoney(j.price)}` }));
  if (r.id === 'AU-3') { const rv = new Set(reviews().map((x) => x.jobId)); return db.jobs.filter((j) => j.status === 'paid' && j.paidAt && now - new Date(j.paidAt) < 2 * DAY && now >= new Date(j.paidAt) && !rv.has(j.id) && !seen.has(j.id)).map((j) => ({ id: j.id, text: `${customer(j.customerId).contact} · ${j.title}` })); }
  if (r.id === 'AU-4') return CATALOG.filter((p) => (db.stock[p.sku] ?? 0) <= p.reorder && !db.pos.some((o) => o.status !== 'received' && o.lines.some((l) => l.sku === p.sku))).map((p) => ({ id: p.sku, text: `${p.name}, ${db.stock[p.sku] ?? 0} left · ${p.supplier}` }));
  return [];
}

// ---------- Ask Corva ----------
// A small question reader that runs in the browser. It looks for a few kinds
// of question, works the answer out from the data and shows every step. There
// is no AI model behind it, so it can only answer what it knows how to answer.
const money = (s) => { const m = s.match(/\$?\s?(\d[\d,]*)(\.\d+)?\s*(k)?/i); if (!m) return null; let v = +m[1].replace(/,/g, ''); if (m[3]) v *= 1000; return v; };
const dayWord = (s) => /tomorrow/.test(s) ? 1 : /yesterday/.test(s) ? -1 : /monday|tuesday|wednesday|thursday|friday|saturday/.test(s) ? ((['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].findIndex((d) => s.includes(d)) - TODAY.getDay() + 7) % 7 || 7) : 0;
const hourWord = (s) => { const m = s.match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/); if (!m) return null; let h = +m[1] % 12; if (m[3] === 'pm') h += 12; return h + (+m[2] || 0) / 60; };
export const EXAMPLES = ['Who owes us more than $1,000?', 'Who is free tomorrow at 2 PM?', 'Profit by service, last 90 days', 'Which jobs are running late?', `How did ${'Mike Reyes'.split(' ')[0]} do this week?`, 'What is low on stock?', 'Revenue this month vs last month'];

export function ask(raw) {
  const t0 = performance.now();
  const s = raw.toLowerCase().trim();
  const steps = [];
  const done = (r) => ({ ...r, steps, ms: performance.now() - t0 });
  if (!s) return done({ kind: 'none', title: 'Type a question' });
  if (/owe|unpaid|outstanding|overdue|haven.?t paid|not paid/.test(s)) {
    const min = /more than|over|above|>/.test(s) ? money(s.split(/more than|over|above|>/)[1] || '') : null;
    const old = /overdue|late|30 days/.test(s) ? 30 : 0;
    steps.push(`Read this as: customers with unpaid invoices${min ? `, more than ${fmtMoney(min)}` : ''}${old ? ', older than 30 days' : ''}`);
    const inv = db.jobs.filter((j) => j.status === 'invoiced' && (!old || (Date.now() - new Date(j.start)) / DAY > old));
    steps.push(`Found ${inv.length} unpaid invoices`);
    const by = {}; inv.forEach((j) => { (by[j.customerId] ||= { n: 0, v: 0, oldest: j.start }); by[j.customerId].n++; by[j.customerId].v += j.price; if (j.start < by[j.customerId].oldest) by[j.customerId].oldest = j.start; });
    let rows = Object.entries(by).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.v - a.v);
    steps.push(`Added them up for ${rows.length} customers`);
    if (min) { rows = rows.filter((r) => r.v > min); steps.push(`Kept the ${rows.length} above ${fmtMoney(min)}`); }
    return done({ kind: 'table', money: true, title: `${rows.length} customer${rows.length === 1 ? '' : 's'} owe${rows.length === 1 ? 's' : ''} ${fmtMoney(rows.reduce((a, r) => a + r.v, 0))}`, cols: ['Customer', 'Invoices', 'Oldest', 'Owed'], rows: rows.slice(0, 12).map((r) => [customer(r.id).name, r.n, Math.floor((Date.now() - new Date(r.oldest)) / DAY) + ' days', fmtMoney(r.v)]), go: 'invoices' });
  }
  if (/free|available|who can/.test(s)) {
    const d = dayWord(s), h = hourWord(s) ?? (/morning/.test(s) ? 9 : /afternoon/.test(s) ? 14 : null);
    const day = new Date(TODAY.getTime() + d * DAY);
    const svc = IND.services.find((x) => s.includes(x.name.toLowerCase()));
    steps.push(`Read this as: ${IND.workers} free on ${day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}${h != null ? ` at ${fmtTime(new Date(day.getTime() + h * H).toISOString())}` : ''}${svc ? `, able to do ${svc.name.toLowerCase()}` : ''}`);
    const rows = [];
    for (const t of techList()) {
      if (svc && !canDo(t, svc.name)) continue;
      const mine = dayOf(t.id, day);
      if (h != null) {
        const a = day.getTime() + h * H, b = a + (svc?.hrs || 1) * H;
        if (mine.some((j) => new Date(j.start).getTime() < b && end(j) > a)) continue;
      }
      const booked = mine.reduce((x, j) => x + j.hours, 0);
      if (h == null && booked >= 8) continue;
      rows.push([t.name, t.skills || '', booked ? booked + ' h booked' : 'Free all day']);
    }
    steps.push(`Checked ${techList().length} people against ${db.jobs.filter((j) => sameDay(j.start, day)).length} jobs that day`);
    return done({ kind: 'table', title: `${rows.length} ${rows.length === 1 ? IND.worker : IND.workers} free`, cols: ['Name', 'Skills', 'That day'], rows, go: 'schedule' });
  }
  if (/profit|margin|making money|losing/.test(s)) {
    const days = /year|12 months/.test(s) ? 365 : /30|month/.test(s) ? 30 : 90;
    const key = /customer|client/.test(s) ? 'customer' : /tech|driver|who|person/.test(s) ? 'person' : 'service';
    steps.push(`Read this as: profit by ${key}, last ${days} days`);
    const rows = marginBy(days, key === 'customer' ? (j) => customer(j.customerId).name : key === 'person' ? (j) => person(j.techId)?.name || '—' : (j) => j.title).sort((a, b) => b.margin - a.margin);
    steps.push(`Costed ${rows.reduce((a, r) => a + r.n, 0)} finished jobs: labor from timesheet rates, parts at cost, travel`);
    return done({ kind: 'table', money: true, title: `Best: ${rows[0]?.k} at ${Math.round((rows[0]?.pct || 0) * 100)}% margin`, cols: [key[0].toUpperCase() + key.slice(1), 'Jobs', 'Revenue', 'Profit', 'Margin'], rows: rows.slice(0, 12).map((r) => [r.k, r.n, fmtMoney(r.rev), fmtMoney(r.margin), Math.round(r.pct * 100) + '%']), go: 'profit' });
  }
  if (/late|behind|delay/.test(s)) {
    steps.push('Read this as: jobs today that should have started but nobody has checked in');
    const a = alerts().filter((x) => x.kind === 'late');
    steps.push(`Checked ${db.jobs.filter((j) => sameDay(j.start, TODAY)).length} jobs today against check-ins`);
    return done({ kind: 'table', title: a.length ? `${a.length} running late` : 'Nothing is running late', cols: ['What', 'Booked'], rows: a.map((x) => [x.text, x.sub]), go: 'schedule' });
  }
  if (/stock|parts|supplies|reorder/.test(s)) {
    steps.push('Read this as: parts at or below their reorder point');
    const low = CATALOG.filter((p) => (db.stock[p.sku] ?? 0) <= p.reorder);
    steps.push(`Checked ${CATALOG.length} items`);
    return done({ kind: 'table', title: `${low.length} item${low.length === 1 ? '' : 's'} low`, cols: ['Item', 'On hand', 'Reorder at', 'Supplier'], rows: low.map((p) => [p.name, db.stock[p.sku] ?? 0, p.reorder, p.supplier]), go: 'stock' });
  }
  if (/revenue|sales|made|income|turnover/.test(s)) {
    const range = (m) => db.jobs.filter((j) => { const d = new Date(j.start); const x = new Date(TODAY.getFullYear(), TODAY.getMonth() - m, 1); return d.getMonth() === x.getMonth() && d.getFullYear() === x.getFullYear() && DONE.includes(j.status) && d <= Date.now(); });
    steps.push('Read this as: revenue from finished jobs, this month and last month');
    const a = range(0), b = range(1), sa = a.reduce((x, j) => x + j.price, 0), sb = b.reduce((x, j) => x + j.price, 0);
    steps.push(`Added up ${a.length} jobs this month and ${b.length} last month`);
    return done({ kind: 'table', money: true, title: `${fmtMoney(sa)} this month so far`, cols: ['Month', 'Jobs', 'Revenue'], rows: [['This month', a.length, fmtMoney(sa)], ['Last month', b.length, fmtMoney(sb)]], go: 'reports' });
  }
  const who = techList().find((t) => s.includes(t.name.toLowerCase().split(' ')[0]));
  if (who) {
    const ws = weekStart().getTime();
    steps.push(`Read this as: how ${who.name} did this week`);
    const js = db.jobs.filter((j) => j.techId === who.id && new Date(j.start) >= ws && new Date(j.start) <= Date.now() && j.status !== 'cancelled');
    const dn = js.filter((j) => DONE.includes(j.status));
    const rv = reviews().filter((r) => r.techId === who.id);
    steps.push(`Found ${js.length} jobs this week and ${rv.length} reviews overall`);
    return done({ kind: 'table', title: `${who.name}: ${dn.length} jobs done this week`, cols: ['Measure', 'Value'], rows: [['Jobs done', dn.length], ['Hours on jobs', dn.reduce((a, j) => a + j.hours, 0)], ['Average rating', rv.length ? ratingOf(rv).toFixed(1) + ' ★ from ' + rv.length : '—'], ['Margin on those jobs', dn.length ? Math.round(dn.reduce((a, j) => a + jobCost(j).pct, 0) / dn.length * 100) + '%' : '—']], go: 'team' });
  }
  const cu = db.customers.find((c) => s.includes(c.name.toLowerCase().split(' ')[0].replace(/[^a-z]/g, '')) && c.name.split(' ')[0].length > 3);
  if (cu) {
    steps.push(`Read this as: jobs for ${cu.name}`);
    const js = db.jobs.filter((j) => j.customerId === cu.id).sort((a, b) => b.start.localeCompare(a.start));
    return done({ kind: 'table', title: `${js.length} jobs for ${cu.name}`, cols: ['Job', 'Date', 'Status'], rows: js.slice(0, 10).map((j) => [j.title, new Date(j.start).toLocaleDateString('en-US'), j.status]), go: 'jobs' });
  }
  steps.push("Couldn't match this to a question Corva knows");
  return done({ kind: 'none', title: "I don't know how to answer that one yet", hint: 'Try one of the questions below. This runs in your browser with no AI model, so it only answers questions it was built for.' });
}
