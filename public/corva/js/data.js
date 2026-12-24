// Corva Facilities: a fictional maintenance company of about 60 people. The company is generated from a fixed seed relative to today, so
// every visitor sees the same believable history. Everything a visitor changes
// is an event, replayed on top of the seed.

import { PLACES } from './places.js';
import { VISITS } from './map/today.js';
import { COMPANY } from './company.js';
import { seedMore } from './seed-more.js';
import { trace } from './trace.js';
import { check } from './guard.js';
import * as live from './live.js';

// Set by boot.js before this module loads: the moment the company was generated (so two devices in a live session see the same
// company), and the live session id if there is one.
const CFG = globalThis.CORVA || {};
export const IND = COMPANY;
export const SEED_NOW = CFG.now || Date.now();
export const ROOM = () => live.room();
export const TODAY = (() => { const d = new Date(SEED_NOW); d.setHours(0, 0, 0, 0); return d; })();
const DAY = 86400000;

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['James','Ashley','Tyler','Emily','Chris','Jessica','Brandon','Lauren','Kevin','Amanda','Ryan','Nicole','Josh','Hannah','Derek','Kayla','Marcus','Brittany','Luis','Taylor','Andre','Jordan','Cody','Maria'];
const LAST = ['Johnson','Carter','Nguyen','Walker','Hughes','Ramirez','Bennett','Coleman','Patel','Foster','Hayes','Morgan','Price','Sullivan','Jenkins','Russell','Garza','Kim'];
export const SERVICES = IND.services;
const HISTORY = SERVICES.filter((s) => !s.made); // what the made-up past jobs are picked from
export const STATUSES = ['new', 'scheduled', 'in_progress', 'done', 'invoiced', 'paid'];
export const STATUS_LABEL = { new: 'New', scheduled: 'Scheduled', in_progress: 'In progress', done: 'Done', invoiced: 'Invoiced', paid: 'Paid', cancelled: 'Canceled' };

function buildSeed() {
  const r = rng(20261230);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const between = (a, b) => Math.round(a + r() * (b - a));

  const staff = [];
  const used = new Set(['Rachel Brooks', 'Jake Turner', 'Megan Ortiz', 'Dan Fischer', 'Mike Reyes', 'Sarah Collins']);
  const person = () => { let n; do { n = pick(FIRST) + ' ' + pick(LAST); } while (used.has(n)); used.add(n); return n; };
  staff.push({ id: 'u1', name: 'Rachel Brooks', role: 'owner', title: 'CEO' });
  staff.push({ id: 'u2', name: 'Jake Turner', role: 'dispatcher', title: 'Operations Lead' });
  staff.push({ id: 'u3', name: 'Megan Ortiz', role: 'dispatcher', title: 'Dispatcher' });
  staff.push({ id: 'u4', name: 'Dan Fischer', role: 'finance', title: 'Finance' });
  staff.push({ id: 't1', name: 'Mike Reyes', role: 'technician', title: IND.titles[0], skills: IND.t1Skills });
  for (let i = 2; i <= IND.staffCount; i++) staff.push({ id: 't' + i, name: person(), role: 'technician', title: IND.titles[i < 7 ? 0 : 1], skills: pick(IND.skills) });
  const techs = staff.filter((s) => s.role === 'technician');
  techs.forEach((t) => (t.rate = t.id === 't1' ? 34 : between(24, 36)));

  const address = () => { const st = pick(IND.streets); return `${between(1, 98) * 100 + between(0, 99)} ${st[0]}, Austin, TX ${st[1]}`; };
  const slug = (n) => n.toLowerCase().replace(/[^a-z]/g, '');
  const list = [[IND.first.name, IND.first.kind], ...IND.clients];
  const customers = list.map(([name, kind], i) => {
    const contact = person();
    const n = between(1, 4);
    const sites = Array.from({ length: n }, (_, k) => ({ id: `s${i}-${k}`, name: k === 0 ? IND.siteNames[0] : `${IND.siteNames[1]} ${k + 1}`, address: address() }));
    return { id: 'c' + (i + 1), name, kind, contact, email: slug(contact.split(' ')[0]) + '@' + slug(name) + '.example', phone: `(512) 555-01${String(between(10, 99))}`, sites, since: new Date(TODAY - between(200, 1400) * DAY).toISOString() };
  });
  Object.assign(customers[0], { contact: IND.first.contact, email: IND.first.email, phone: IND.first.phone });

  const jobs = [];
  let n = 10000;
  const now = SEED_NOW;
  const custWeight = 1.6;
  for (let d = -183; d <= 14; d++) {
    const day = new Date(TODAY.getTime() + d * DAY);
    const dow = day.getDay();
    const count = d === 0 ? 20 : dow === 0 ? between(1, 3) : dow === 6 ? between(3, 6) : between(14, 22);
    const starts = Array.from({ length: count }, () => (7 + between(0, 9)) * 2 + (r() < 0.5 ? 0 : 1)).sort((a, b) => a - b);
    const busy = {};
    for (let k = 0; k < count; k++) {
      const svc = pick(HISTORY);
      const cust = customers[1 + Math.floor(Math.pow(r(), custWeight) * (customers.length - 1))];
      const site = pick(cust.sites);
      const slot = starts[k] / 2;
      let tech = techs[Math.floor(r() * techs.length)];
      for (let tries = 0; tries < 12 && (busy[tech.id] || 0) > slot; tries++) tech = techs[Math.floor(r() * techs.length)];
      busy[tech.id] = slot + svc.hrs + 0.5;
      const start = new Date(day.getTime() + slot * 3600000);
      let status;
      if (d < -40) status = r() < 0.995 ? 'paid' : 'invoiced';
      else if (d < -10) status = r() < 0.88 ? 'paid' : 'invoiced';
      else if (d < 0) status = pick(['done', 'invoiced', 'invoiced', 'paid', 'paid']);
      else if (d === 0) status = start.getTime() + svc.hrs * 3600000 < now ? 'done' : start.getTime() < now ? 'in_progress' : 'scheduled';
      else status = r() < 0.9 ? 'scheduled' : 'new';
      if (r() < 0.015 && d < 0) status = 'cancelled';
      if (d === 0) { n++; between(svc.price[0], svc.price[1]); continue; } // today comes from the planner, below
      jobs.push({
        id: 'J-' + n++, customerId: cust.id, siteId: site.id, title: svc.name,
        techId: status === 'new' ? null : tech.id, status, start: start.toISOString(), hours: svc.hrs,
        price: Math.round(between(svc.price[0], svc.price[1]) / 5) * 5,
        notes: '', photos: [], signature: null, checkin: null, checklist: null,
        approved: true, invoiceNo: ['invoiced', 'paid'].includes(status) ? 'INV-' + (n + 31000) : null,
        paidAt: status === 'paid' ? new Date(start.getTime() + between(3, 30) * DAY).toISOString() : null,
        v: 1,
      });
    }
  }
  // Real blocks of Austin for every address, and today's visits as the route
  // planner left them this morning. The live map shows the same day.
  for (const c of customers) for (const x of c.sites) if (PLACES[x.id]) x.address = PLACES[x.id][0];
  for (const [id, siteId, name, mins, techId, m] of VISITS) {
    const cust = customers.find((c) => c.sites.some((x) => x.id === siteId)), svc = SERVICES.find((x) => x.name === name), a = new Date(TODAY); a.setHours(0, m, 0, 0);
    const from = a.getTime(), to = from + mins * 60000, status = to < now ? 'done' : from < now ? 'in_progress' : 'scheduled';
    if (techId === 't1' && to > now - 30 * 60000 && from < now + 150 * 60000) continue; // Mike's next visit is always the story's
    jobs.push({ id, customerId: cust.id, siteId, title: name, techId, status, start: a.toISOString(), hours: Math.round(mins / 6) / 10, price: Math.round((svc.price[0] + (svc.price[1] - svc.price[0]) * ((m * 7 + mins) % 100) / 100) / 5) * 5, notes: '', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, v: 1 });
  }
  // The first customer's history, so their portal has invoices and past work.
  const first = customers[0];
  for (let k = 0; k < 9; k++) {
    const svc = pick(HISTORY), when = new Date(TODAY.getTime() - between(2, 170) * DAY + (8 + between(0, 8)) * 3600000);
    const age = (TODAY - when) / DAY;
    const status = age < 12 && k < 3 ? 'invoiced' : 'paid';
    jobs.push({ id: 'J-' + n++, customerId: first.id, siteId: pick(first.sites).id, title: svc.name, techId: pick(techs).id, status, start: when.toISOString(), hours: svc.hrs, price: Math.round(between(svc.price[0], svc.price[1]) / 5) * 5, notes: '', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: 'INV-' + (n + 31000), paidAt: status === 'paid' ? new Date(when.getTime() + between(3, 20) * DAY).toISOString() : null, v: 1 });
  }
  // A few hand-placed jobs that the story uses, all for the first customer and Mike.
  const base = new Date(now); base.setMinutes(base.getMinutes() < 30 ? 30 : 60, 0, 0);
  const at = (h, m = 0) => new Date(base.getTime() + h * 3600000 + m * 60000).toISOString();
  const S = IND.story;
  const blank = { photos: [], signature: null, checkin: null, checklist: null, invoiceNo: null, paidAt: null, v: 1 };
  jobs.push({ id: 'J-20481', customerId: first.id, siteId: first.sites[0].id, title: S.main.title, techId: 't1', status: 'scheduled', start: at(0, 30), hours: 2, price: S.main.price, notes: S.main.notes, approved: true, ...blank });
  jobs.push({ id: 'J-20482', customerId: first.id, siteId: first.sites[0].id, title: S.second.title, techId: 't1', status: 'scheduled', start: at(3), hours: 2, price: S.second.price, notes: S.second.notes, approved: true, ...blank });
  const mikeToday = jobs.filter((j) => j.techId === 't1' && sameDay(j.start, TODAY) && !j.id.startsWith('J-2048'));
  mikeToday.forEach((j, i) => { if (i > 1) j.techId = 't2'; });
  const rest = seedBusiness(r, pick, between, customers, techs, at);
  const { morePos, made, ...more } = seedMore({ staff, customers, jobs, today: TODAY, now, blank });
  rest.pos.push(...morePos);
  return { staff, customers, jobs, ...rest, ...more };
}


// Quotes, recurring contracts, stock and purchase orders. Seeded the same way
// as the jobs, so every visitor sees the same company.
export const CATALOG = IND.parts.map(([sku, name, cost, stock, reorder, supplier, use]) => ({ sku, name, cost, stock, reorder, supplier, use }));
export const LABOR_RATE = 95; // what the client pays per hour on a quote
export const svcByName = (n) => SERVICES.find((s) => s.name === n);
export function defaultParts(svc) { return CATALOG.filter((p) => p.use[svc]).map((p) => ({ sku: p.sku, qty: p.use[svc] })); }
export function quoteLines(svcName) {
  const svc = svcByName(svcName) || SERVICES[0];
  const parts = defaultParts(svc.name).map((x) => { const p = CATALOG.find((c) => c.sku === x.sku); return { d: p.name, q: x.qty, p: Math.round(p.cost * 1.6) }; });
  return [{ d: `Labor, ${IND.worker}`, q: svc.hrs, p: LABOR_RATE }, ...parts];
}
export const linesTotal = (lines) => lines.reduce((s, l) => s + l.q * l.p, 0);

function seedBusiness(r, pick, between, customers, techs, at) {
  const D = 86400000, iso = (t) => new Date(t).toISOString();
  const quotes = [];
  let q = 3100;
  const qStat = ['accepted', 'accepted', 'accepted', 'declined', 'sent', 'sent', 'sent', 'requested', 'draft', 'accepted', 'sent', 'expired'];
  qStat.forEach((status, i) => {
    const c = customers[1 + Math.floor(r() * (customers.length - 1))];
    const svc = pick(HISTORY.filter((x) => x.hrs >= 3));
    const lines = quoteLines(svc.name);
    const created = TODAY.getTime() - between(1, 26) * D;
    quotes.push({ id: 'Q-' + q++, customerId: c.id, siteId: c.sites[0].id, title: svc.name, svc: svc.name, status, lines, total: linesTotal(lines), request: '', createdAt: iso(created), sentAt: status === 'requested' || status === 'draft' ? null : iso(created + D), acceptedAt: status === 'accepted' ? iso(created + between(2, 5) * D) : null, signature: null, signedBy: status === 'accepted' ? c.contact : null, jobId: null, by: 'u2' });
  });
  const S = IND.story;
  const lines = quoteLines(S.quote.title);
  quotes.push({ id: 'Q-' + q++, customerId: customers[0].id, siteId: customers[0].sites[0].id, title: S.quote.title, svc: S.quote.title, status: 'sent', lines, total: linesTotal(lines), request: S.quote.notes, createdAt: iso(TODAY.getTime() - 2 * D), sentAt: iso(TODAY.getTime() - D), acceptedAt: null, signature: null, signedBy: null, jobId: null, by: 'u2', validUntil: iso(TODAY.getTime() + 29 * D) });

  const contracts = [];
  const per = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3 };
  const fc = IND.firstContract;
  contracts.push({ id: 'CT-101', customerId: customers[0].id, siteId: customers[0].sites[0].id, name: fc[2], svc: fc[0], every: fc[1], price: fc[3], start: iso(TODAY.getTime() - 220 * D), next: iso(TODAY.getTime() + 9 * D + 9 * 3600000), active: true, visits: 7 });
  for (let i = 0; i < 15; i++) {
    const [svc, every] = pick(IND.contracts);
    const c = customers[1 + Math.floor(r() * (customers.length - 1))];
    const base = svcByName(svc);
    contracts.push({ id: 'CT-' + (102 + i), customerId: c.id, siteId: c.sites[0].id, name: `${every[0].toUpperCase() + every.slice(1)} ${svc.toLowerCase()}`, svc, every, price: Math.round(between(base.price[0], base.price[1]) * 0.9 / 5) * 5, start: iso(TODAY.getTime() - between(30, 700) * D), next: iso(TODAY.getTime() + between(i < 4 ? 1 : 3, i < 4 ? 6 : 40) * D + (8 + between(0, 6)) * 3600000), active: r() > 0.08, visits: between(2, 30) });
  }
  contracts.forEach((c) => (c.monthly = Math.round(c.price * per[c.every])));

  const stock = Object.fromEntries(CATALOG.map((p) => [p.sku, p.stock]));
  const pos = [];
  const low = CATALOG.find((p) => p.stock - 1 <= p.reorder && p.stock > p.reorder && !Object.keys(p.use).includes(S.main.title)) || CATALOG[CATALOG.length - 1];
  pos.push({ id: 'PO-2207', supplier: low.supplier, lines: [{ sku: low.sku, qty: low.reorder * 3 }], status: 'sent', createdAt: iso(TODAY.getTime() - 2 * D), sentAt: iso(TODAY.getTime() - 2 * D), receivedAt: null, auto: false, by: 'u4' });
  const p2 = CATALOG[1];
  pos.push({ id: 'PO-2206', supplier: p2.supplier, lines: [{ sku: p2.sku, qty: p2.reorder * 2 }, { sku: CATALOG[0].sku, qty: 10 }], status: 'received', createdAt: iso(TODAY.getTime() - 9 * D), sentAt: iso(TODAY.getTime() - 9 * D), receivedAt: iso(TODAY.getTime() - 6 * D), auto: true, by: 'system' });
  return { quotes, contracts, pos, stock, tsok: [], autos: [], runs: [], reviews: [] };
}

export function sameDay(iso, d) { const x = new Date(iso); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate(); }

// ---------- store ----------
// The company is an event log: the seed above, plus every change anyone makes,
// in order. Changes are kept on this device, shared with other tabs through
// BroadcastChannel, and in a live session sent to the server and on to every
// other device.
const KEY = live.room() ? 'corva-room-' + live.room() : `corva-demo-v3-${TODAY.toISOString().slice(0, 10)}`;
const listeners = new Set();
const chan = 'BroadcastChannel' in self ? new BroadcastChannel('corva-demo-' + KEY) : null;

export const db = { staff: [], customers: [], jobs: [], quotes: [], contracts: [], pos: [], stock: {}, tsok: [], autos: [], runs: [], reviews: [], acts: [], agents: [], calls: [], leads: [], posts: [], bills: [], shop: [], byId: new Map(), events: [], sync: [], log: [], ids: new Set() };
export const COLLS = ['quotes', 'contracts', 'pos', 'tsok', 'autos', 'runs', 'reviews', 'customers', 'acts', 'agents', 'calls', 'leads', 'posts', 'bills', 'shop'];
export const rec = (coll, id) => db[coll].find((x) => x.id === id);

function index() { db.byId = new Map(db.jobs.map((j) => [j.id, j])); db.staffById = new Map(db.staff.map((s) => [s.id, s])); db.custById = new Map(db.customers.map((c) => [c.id, c])); }

export const refused = [];
function applyEvent(e) {
  const why = check(e);
  if (why) { refused.push({ why, type: e?.type, at: new Date() }); trace('security', `Refused a change (${why}). It was not stored or shown.`); return false; }
  if (e.id) { if (db.ids.has(e.id)) return false; db.ids.add(e.id); }
  if (e.type === 'job.create') { if (db.byId.has(e.job.id)) return false; db.jobs.push({ ...e.job }); db.byId.set(e.job.id, db.jobs[db.jobs.length - 1]); }
  else if (e.type === 'job.update') {
    const j = db.byId.get(e.jobId);
    if (j) {
      if (e.patch.parts && !j.partsUsed) e.patch.parts.forEach((p) => (db.stock[p.sku] = (db.stock[p.sku] ?? 0) - p.qty));
      Object.assign(j, e.patch); if (e.patch.parts) j.partsUsed = true; j.v = (j.v || 1) + 1;
    }
  }
  else if (e.type === 'rec.create') { if (!COLLS.includes(e.coll) || rec(e.coll, e.recId)) return false; db[e.coll].push({ ...e.rec }); if (e.coll === 'customers') db.custById.set(e.recId, rec('customers', e.recId)); }
  else if (e.type === 'rec.update') {
    const x = COLLS.includes(e.coll) && rec(e.coll, e.recId); if (!x) return false;
    if (e.coll === 'pos' && e.patch.status === 'received' && x.status !== 'received') x.lines.forEach((l) => (db.stock[l.sku] = (db.stock[l.sku] ?? 0) + l.qty));
    Object.assign(x, e.patch);
  }
  else if (e.type === 'sync.log') db.sync.unshift(e.entry);
  else return false;
  if (e.type !== 'sync.log') db.events.unshift(e);
  db.log.push(e);
  return true;
}

export function load() {
  const tBoot = performance.now();
  const seed = buildSeed();
  Object.assign(db, seed, { events: [], sync: [], log: [], ids: new Set() });
  db.stock = { ...seed.stock };
  index();
  seedSyncLog();
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { saved = []; }
  saved.forEach(applyEvent);
  let fromServer = 0;
  live.initialEvents().forEach((e) => { if (applyEvent(e)) fromServer++; });
  if (fromServer) persist();
  trace('boot', `Built ${IND.company} from the seed: ${db.jobs.length.toLocaleString('en-US')} jobs, ${db.customers.length} ${IND.customersLabel.toLowerCase()}, ${db.staff.length} people. Replayed ${db.log.length} change${db.log.length === 1 ? '' : 's'} on top${live.room() ? `, ${fromServer} of them from the live session` : ''}.`, { ms: performance.now() - tBoot, boot: true });
  live.setReceiver(receive);
}

function seedSyncLog() {
  const paid = db.jobs.filter((j) => j.status === 'paid').sort((a, b) => b.paidAt.localeCompare(a.paidAt)).slice(0, 6);
  paid.forEach((j, i) => db.sync.push({ t: new Date(Date.now() - (i + 1) * 3600000 * 5).toISOString(), app: i % 2 ? 'Xero' : 'QuickBooks', msg: `Invoice ${j.invoiceNo} marked paid`, ok: true }));
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db.log)); } catch { /* storage full: keep in memory */ }
}
// Runs something against the company and puts everything back after. Nothing is
// saved, sent or shown. The assistant's practice conversations use it.
let quiet = false;
export function sandbox(run) {
  const keep = { jobs: db.jobs.map((j) => ({ ...j })), stock: { ...db.stock }, sync: db.sync.slice(), events: db.events.slice(), log: db.log.slice(), ids: new Set(db.ids), ...Object.fromEntries(COLLS.map((c) => [c, db[c].map((x) => ({ ...x }))])) };
  quiet = true;
  try { return run(); } finally { quiet = false; Object.assign(db, keep); index(); }
}
// Runs a change through the same door as one arriving from another device.
// "Try an attack" uses it to show that forged changes are turned away.
export const tryChange = (e) => applyEvent(e);
export const ownEvents = () => db.log.slice();

let seq = 0;
export function commit(e, { broadcast = true } = {}) {
  e.id = e.id || Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
  e.t = e.t || new Date().toISOString();
  const t0 = performance.now();
  applyEvent(e);
  if (quiet) return e;
  persist();
  if (broadcast && chan) chan.postMessage(e);
  emit(e);
  if (e.type !== 'sync.log') trace('event', describe(e), { ms: performance.now() - t0, e });
  else trace('integration', `${e.entry.app}: ${e.entry.msg}`);
  live.send(e);
  if (e.type === 'job.update' && e.patch.parts) setTimeout(reorderCheck, 900);
  return e;
}

// When a part drops to its reorder point, draft a purchase order to the
// supplier, unless one is already open for that part.
function reorderCheck() {
  for (const p of CATALOG) {
    if ((db.stock[p.sku] ?? 0) > p.reorder) continue;
    if (db.pos.some((o) => o.status !== 'received' && o.lines.some((l) => l.sku === p.sku))) continue;
    const qty = Math.max(p.reorder * 3 - (db.stock[p.sku] ?? 0), 2);
    const draft = db.pos.find((o) => o.status === 'draft' && o.supplier === p.supplier);
    if (draft) updateRec('pos', draft.id, { lines: [...draft.lines, { sku: p.sku, qty }] }, 'system', `added ${p.name} to ${draft.id}`);
    else createRec('pos', nextId('pos', 'PO-'), { supplier: p.supplier, lines: [{ sku: p.sku, qty }], status: 'draft', createdAt: new Date().toISOString(), sentAt: null, receivedAt: null, auto: true, by: 'system' }, 'system', `drafted a purchase order to ${p.supplier}: ${p.name} is down to ${db.stock[p.sku]}`);
  }
}

export function nextId(coll, prefix) { return prefix + (Math.max(0, ...db[coll].map((x) => +x.id.replace(/\D/g, ''))) + 1); }
export function createRec(coll, recId, recObj, actor, label) { return commit({ type: 'rec.create', coll, recId, rec: { id: recId, ...recObj }, actor, label }); }
export function updateRec(coll, recId, patch, actor, label) {
  const x = rec(coll, recId); const prev = {};
  for (const k of Object.keys(patch)) prev[k] = x?.[k];
  return commit({ type: 'rec.update', coll, recId, patch, prev, actor, label });
}

// An event that arrived from another tab or another device.
function receive(e, via) {
  if (!applyEvent(e)) return;
  persist();
  emit(e);
  trace(via, `${via === 'net' ? 'From another device' : 'From another tab'}: ${e.type === 'sync.log' ? e.entry.app + ' ' + e.entry.msg : describe(e)}`, { e });
}

export function describe(e) {
  const who = e.actor?.startsWith('client:') ? db.custById.get(e.actor.slice(7))?.contact : db.staffById.get(e.actor)?.name;
  if (e.type === 'job.create') return `${who || 'Someone'} created ${e.jobId} (${e.job.title})`;
  if (e.type.startsWith('rec.')) return `${who || 'System'} ${e.label} · ${e.recId}`;
  const j = db.byId.get(e.jobId);
  return `${who || 'Someone'} ${e.label} on ${e.jobId} · changed ${Object.keys(e.patch).join(', ')} · now v${j?.v ?? '?'}${e.offline ? ' · made offline' : ''}`;
}

export function updateJob(jobId, patch, actor, label, extra = {}) {
  const j = db.byId.get(jobId);
  const prev = {};
  for (const k of Object.keys(patch)) prev[k] = j[k];
  return commit({ type: 'job.update', jobId, patch, prev, actor, label, baseV: j.v, ...extra });
}

export function createJob(job, actor) {
  const max = Math.max(...db.jobs.map((j) => +j.id.slice(2)));
  job.id = 'J-' + (max + 1);
  job.v = 1;
  return commit({ type: 'job.create', job, jobId: job.id, actor, label: 'created job' });
}

export function undo(eventId, actor) {
  const e = db.events.find((x) => x.id === eventId);
  if (!e || e.type !== 'job.update') return;
  return commit({ type: 'job.update', jobId: e.jobId, patch: e.prev, prev: e.patch, actor, label: 'undid: ' + e.label });
}

export function logSync(app, msg, ok = true) {
  if (quiet) return;
  commit({ type: 'sync.log', entry: { t: new Date().toISOString(), app, msg, ok, own: true } });
}

export function clearLocal() {
  Object.keys(localStorage).filter((k) => k.startsWith('corva-demo-') || k.startsWith('corva-outbox-') || (live.room() && k.endsWith(live.room()))).forEach((k) => localStorage.removeItem(k));
}
export function reset() {
  clearLocal();
  if (live.room()) return live.resetRoom();
  if (chan) chan.postMessage({ type: 'reset' });
  location.reload();
}

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(e) { listeners.forEach((fn) => fn(e)); }

if (chan) chan.onmessage = (m) => { const e = m.data; if (e.type === 'reset') return location.reload(); receive(e, 'tab'); };

// ---------- helpers ----------
export const fmtMoney = (n) => '$' + Math.round(n).toLocaleString('en-US');
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const ago = (iso) => {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago';
  return Math.round(s / 86400) + 'd ago';
};
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const initials = (name) => name.split(' ').map((p) => p[0]).join('').slice(0, 2);
export const customer = (id) => db.custById.get(id);
export const person = (id) => db.staffById.get(id);
export const site = (j) => customer(j.customerId).sites.find((s) => s.id === j.siteId);
export { DAY };
