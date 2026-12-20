// Corva Facilities: a fictional 60-person facilities maintenance company.
// The company is generated from a fixed seed relative to today, so every visitor
// sees the same believable history. Everything a visitor changes is an event in
// their own browser (their private sandbox), replayed on top of the seed.

export const TODAY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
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
const CLIENTS = [
  ['Lakeside Hotels', 'Hotel group'], ['Atlas Coworking', 'Coworking'], ['Northside Clinics', 'Urgent care'],
  ['Bluebonnet Retail', 'Retail chain'], ['Ridgeline Offices', 'Office landlord'], ['Frontier Logistics', 'Warehousing'],
  ['Pinecrest Schools', 'Charter schools'], ['Lumen Gyms', 'Gym chain'], ['Campus Row', 'Student housing'],
  ['Copper Kitchen Group', 'Restaurant group'], ['Volta Labs', 'R&D labs'], ['Hill Country Bank', 'Bank branches'],
  ['Starlight Cinemas', 'Movie theaters'], ['Brightline Dental', 'Dental offices'], ['Eastside Lofts', 'Apartments'],
  ['Cedar Spas', 'Spa & wellness'], ['Capitol Museums', 'Museums'], ['Sunbelt Parking', 'Parking garages'],
  ['Greenleaf Pharmacy', 'Pharmacies'], ['Market Street Foods', 'Grocery stores'], ['Orbit Data', 'Data center'],
  ['Lake Travis Marinas', 'Marinas'], ['Oak Hollow Senior Living', 'Senior living'], ['Nexo Studios', 'Film studios'],
];
const STREETS = [['Congress Ave','78701'],['N Lamar Blvd','78756'],['Guadalupe St','78705'],['Burnet Rd','78757'],['S 1st St','78704'],['E Riverside Dr','78741'],['W Cesar Chavez St','78703'],['Airport Blvd','78752'],['E 6th St','78702'],['Barton Springs Rd','78704'],['W Anderson Ln','78757'],['Research Blvd','78759']];
export const SERVICES = [
  { name: 'Boiler service', price: [180, 320], hrs: 2 },
  { name: 'AC unit repair', price: [240, 680], hrs: 3 },
  { name: 'Electrical inspection', price: [150, 260], hrs: 2 },
  { name: 'Leak repair', price: [120, 420], hrs: 2 },
  { name: 'Fire alarm test', price: [200, 380], hrs: 2 },
  { name: 'Elevator safety check', price: [260, 450], hrs: 3 },
  { name: 'LED lighting retrofit', price: [900, 2400], hrs: 6 },
  { name: 'Ventilation clean', price: [300, 760], hrs: 4 },
  { name: 'Emergency service call', price: [220, 540], hrs: 2 },
  { name: 'Water heater install', price: [650, 1400], hrs: 5 },
];
export const STATUSES = ['new', 'scheduled', 'in_progress', 'done', 'invoiced', 'paid'];
export const STATUS_LABEL = { new: 'New', scheduled: 'Scheduled', in_progress: 'In progress', done: 'Done', invoiced: 'Invoiced', paid: 'Paid', cancelled: 'Cancelled' };

function buildSeed() {
  const r = rng(20261220);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const between = (a, b) => Math.round(a + r() * (b - a));

  const staff = [];
  const used = new Set();
  const person = () => { let n; do { n = pick(FIRST) + ' ' + pick(LAST); } while (used.has(n)); used.add(n); return n; };
  staff.push({ id: 'u1', name: 'Rachel Brooks', role: 'owner', title: 'CEO' });
  staff.push({ id: 'u2', name: 'Jake Turner', role: 'dispatcher', title: 'Operations Lead' });
  staff.push({ id: 'u3', name: 'Megan Ortiz', role: 'dispatcher', title: 'Dispatcher' });
  staff.push({ id: 'u4', name: 'Dan Fischer', role: 'finance', title: 'Finance' });
  used.add('Rachel Brooks'); used.add('Jake Turner'); used.add('Megan Ortiz'); used.add('Dan Fischer');
  staff.push({ id: 't1', name: 'Mike Reyes', role: 'technician', title: 'Senior Technician', skills: 'HVAC · Electrical' });
  used.add('Mike Reyes');
  for (let i = 2; i <= 18; i++) staff.push({ id: 't' + i, name: person(), role: 'technician', title: i < 7 ? 'Senior Technician' : 'Technician', skills: pick(['HVAC', 'Electrical', 'Plumbing', 'Fire & safety', 'HVAC · Plumbing', 'Electrical · Lighting']) });
  const techs = staff.filter((s) => s.role === 'technician');

  const customers = CLIENTS.map(([name, kind], i) => {
    const contact = person();
    const sites = Array.from({ length: between(1, 4) }, (_, k) => ({ id: `s${i}-${k}`, name: k === 0 ? 'Head office' : `Site ${k + 1}`, address: ((st) => `${between(1, 98) * 100 + between(0, 99)} ${st[0]}, Austin, TX ${st[1]}`)(pick(STREETS)) }));
    return { id: 'c' + (i + 1), name, kind, contact, email: contact.split(' ')[0].toLowerCase() + '@' + name.toLowerCase().replace(/[^a-z]/g, '') + '.example', sites, since: new Date(TODAY - between(200, 1400) * DAY).toISOString() };
  });
  customers[0].contact = 'Sarah Collins'; customers[0].email = 'sarah@lakesidehotels.example';

  const jobs = [];
  let n = 10000;
  for (let d = -183; d <= 14; d++) {
    const day = new Date(TODAY.getTime() + d * DAY);
    const dow = day.getDay();
    const count = d === 0 ? 20 : dow === 0 ? between(1, 3) : dow === 6 ? between(3, 6) : between(14, 22);
    const starts = Array.from({ length: count }, () => (7 + between(0, 9)) * 2 + (r() < 0.5 ? 0 : 1)).sort((a, b) => a - b);
    const busy = {};
    for (let k = 0; k < count; k++) {
      const svc = pick(SERVICES);
      const cust = customers[Math.floor(Math.pow(r(), 1.6) * customers.length)];
      const site = pick(cust.sites);
      const slot = starts[k] / 2;
      let tech = techs[Math.floor(r() * techs.length)];
      for (let tries = 0; tries < 12 && (busy[tech.id] || 0) > slot; tries++) tech = techs[Math.floor(r() * techs.length)];
      busy[tech.id] = slot + svc.hrs + 0.5;
      const start = new Date(day.getTime() + slot * 3600000);
      let status;
      const now = Date.now();
      if (d < -40) status = r() < 0.995 ? 'paid' : 'invoiced';
      else if (d < -10) status = r() < 0.88 ? 'paid' : 'invoiced';
      else if (d < 0) status = pick(['done', 'invoiced', 'invoiced', 'paid', 'paid']);
      else if (d === 0) status = start.getTime() + svc.hrs * 3600000 < now ? 'done' : start.getTime() < now ? 'in_progress' : 'scheduled';
      else status = r() < 0.9 ? 'scheduled' : 'new';
      if (r() < 0.015 && d < 0) status = 'cancelled';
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
  // A few hand-placed jobs that the story uses, all for Lakeside Hotels and Mike.
  const marina = customers[0];
  const base = new Date(); base.setMinutes(base.getMinutes() < 30 ? 30 : 60, 0, 0);
  const at = (h, m = 0) => new Date(base.getTime() + h * 3600000 + m * 60000).toISOString();
  jobs.push({ id: 'J-20481', customerId: marina.id, siteId: marina.sites[0].id, title: 'AC unit repair', techId: 't1', status: 'scheduled', start: at(0, 30), hours: 2, price: 480, notes: 'Room 412 unit blowing warm air. Guest arriving this evening.', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, v: 1 });
  jobs.push({ id: 'J-20482', customerId: marina.id, siteId: marina.sites[0].id, title: 'Leak repair', techId: 't1', status: 'scheduled', start: at(3), hours: 2, price: 260, notes: 'Kitchen, under the main sink.', photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null, v: 1 });
  jobs.push({ id: 'J-20483', customerId: marina.id, siteId: marina.sites[0].id, title: 'LED lighting retrofit', techId: null, status: 'new', start: new Date(TODAY.getTime() + 3 * DAY + 9 * 3600000).toISOString(), hours: 6, price: 1840, notes: 'Quote for lobby and corridors, floors 1–4.', photos: [], signature: null, checkin: null, checklist: null, approved: false, invoiceNo: null, paidAt: null, v: 1 });
  const marcToday = jobs.filter((j) => j.techId === 't1' && sameDay(j.start, TODAY) && !j.id.startsWith('J-2048'));
  marcToday.forEach((j, i) => { if (i > 1) j.techId = 't2'; });
  return { staff, customers, jobs };
}

export function sameDay(iso, d) { const x = new Date(iso); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate(); }

// ---------- store ----------
const KEY = 'corva-demo-v1-' + TODAY.toISOString().slice(0, 10);
const listeners = new Set();
const chan = 'BroadcastChannel' in self ? new BroadcastChannel('corva-demo') : null;

export const db = { staff: [], customers: [], jobs: [], byId: new Map(), events: [], sync: [] };

function index() { db.byId = new Map(db.jobs.map((j) => [j.id, j])); db.staffById = new Map(db.staff.map((s) => [s.id, s])); db.custById = new Map(db.customers.map((c) => [c.id, c])); }

function applyEvent(e) {
  if (e.type === 'job.create') { db.jobs.push({ ...e.job }); db.byId.set(e.job.id, db.jobs[db.jobs.length - 1]); }
  else if (e.type === 'job.update') { const j = db.byId.get(e.jobId); if (j) { Object.assign(j, e.patch); j.v = (j.v || 1) + 1; } }
  else if (e.type === 'sync.log') db.sync.unshift(e.entry);
  if (e.type !== 'sync.log') db.events.unshift(e);
}

export function load() {
  const seed = buildSeed();
  Object.assign(db, seed, { events: [], sync: [] });
  index();
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { saved = []; }
  saved.forEach(applyEvent);
  if (!db.sync.length) seedSyncLog();
}

function seedSyncLog() {
  const paid = db.jobs.filter((j) => j.status === 'paid').sort((a, b) => b.paidAt.localeCompare(a.paidAt)).slice(0, 6);
  paid.forEach((j, i) => db.sync.push({ t: new Date(Date.now() - (i + 1) * 3600000 * 5).toISOString(), app: i % 2 ? 'Xero' : 'QuickBooks', msg: `Invoice ${j.invoiceNo} marked paid`, ok: true }));
}

function persist() {
  const own = db.events.filter((e) => !e.seed).slice().reverse();
  const sync = db.sync.filter((s) => s.own).slice().reverse().map((entry) => ({ type: 'sync.log', entry }));
  try { localStorage.setItem(KEY, JSON.stringify([...own, ...sync])); } catch { /* storage full: keep in memory */ }
}

let seq = 0;
export function commit(e, { broadcast = true } = {}) {
  e.id = e.id || Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
  e.t = e.t || new Date().toISOString();
  applyEvent(e);
  persist();
  if (broadcast && chan) chan.postMessage(e);
  emit(e);
  return e;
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
  commit({ type: 'sync.log', entry: { t: new Date().toISOString(), app, msg, ok, own: true } });
}

export function reset() { localStorage.removeItem(KEY); if (chan) chan.postMessage({ type: 'reset' }); location.reload(); }

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(e) { listeners.forEach((fn) => fn(e)); }

if (chan) chan.onmessage = (m) => { const e = m.data; if (e.type === 'reset') return location.reload(); applyEvent(e); emit(e); };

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
