// Finding new customers: a sentence becomes a filter, the filter finds
// companies, each one gets a score with reasons, and then their decision
// maker, email address and phone are looked up. The companies are made up and
// the data providers are simulated. The parsing, the scoring, the way an email
// address is worked out and the order in which providers are asked are real.

import { db, DAY } from '../data.js';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const KINDS = { Hotel: ['hotel', 'inn', 'resort'], 'Apartment building': ['apartment', 'housing', 'residential'], 'Dental office': ['dental', 'dentist'], School: ['school', 'academy', 'college'], Restaurant: ['restaurant', 'kitchen', 'food', 'cafe'], Gym: ['gym', 'fitness'], Warehouse: ['warehouse', 'storage', 'logistics'], 'Office building': ['office', 'landlord'], 'Medical clinic': ['clinic', 'medical', 'health', 'doctor'], 'Senior living': ['senior', 'care home', 'nursing'] };
const PLACES = ['Austin', 'Round Rock', 'Cedar Park', 'Georgetown', 'San Marcos', 'Pflugerville', 'Lakeway', 'Buda'];
// [what was seen, how much it says about needing help soon]
const SIGNALS = [['Hiring a maintenance manager', 22], ['Building permit for new air conditioning', 26], ['Reviews mention warm rooms', 20], ['Opened a second location', 16], ['Failed a fire inspection, public record', 28], ['Their provider closed last month', 30], ['Building from before 1985', 12], ['New owner since September', 14], ['Nothing special seen', 0]];
const A = ['Cypress', 'Barton', 'Saddle', 'Windmill', 'Copperfield', 'Harbor', 'Silver Oak', 'Limestone', 'Magnolia', 'Prairie', 'Canyon', 'Twin Creek', 'Sunset', 'Granite', 'Willow', 'Mission', 'Falcon', 'Juniper Hill', 'Stonegate', 'River Bend', 'Larkspur', 'Red Barn', 'Meadow', 'Old Mill'];
const B = { Hotel: ['Hotel', 'Inn'], 'Apartment building': ['Apartments', 'Residences'], 'Dental office': ['Dental'], School: ['Academy', 'School'], Restaurant: ['Kitchen', 'Grill'], Gym: ['Fitness'], Warehouse: ['Storage', 'Logistics'], 'Office building': ['Offices', 'Business Park'], 'Medical clinic': ['Clinic', 'Family Health'], 'Senior living': ['Senior Living'] };
const FIRST = ['Laura', 'Peter', 'Monica', 'Raymond', 'Denise', 'Victor', 'Angela', 'Curtis', 'Paula', 'Gavin', 'Irene', 'Marcus', 'Joanna', 'Trevor', 'Bianca', 'Howard'], LAST = ['Keller', 'Dawson', 'Ibarra', 'Nolan', 'Freeman', 'Osborne', 'Pratt', 'Vaughn', 'Mercer', 'Lindgren', 'Castillo', 'Avery', 'Boyle', 'Stanton', 'Reyna', 'Whitlock'];
const ROLE = { small: 'Owner', mid: 'Operations manager', big: 'Facilities director' };

export const UNIVERSE = Array.from({ length: 96 }, (_, i) => {
  const kinds = Object.keys(KINDS), kind = kinds[i % 10], h = hash('co' + i), name = `${A[(i * 7 + (i / 24 | 0)) % 24]} ${B[kind][h % B[kind].length]}`, people = [14, 22, 35, 48, 60, 75, 90, 130, 180, 260][(h >>> 4) % 10];
  const s = SIGNALS[(h >>> 9) % SIGNALS.length], who = `${FIRST[(h >>> 13) % 16]} ${LAST[(h >>> 17) % 16]}`;
  return { key: 'co' + i, name, kind, city: PLACES[(h >>> 7) % 8], people, sites: 1 + (h >>> 20) % 6, signal: s[0], heat: s[1], who, title: people < 30 ? ROLE.small : people < 100 ? ROLE.mid : ROLE.big, web: name.toLowerCase().replace(/[^a-z]/g, '') + '.example' };
}).filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i);

export function readAsk(text) {
  const s = ` ${text.toLowerCase()} `, kinds = Object.keys(KINDS).filter((k) => KINDS[k].some((w) => s.includes(w))), city = PLACES.filter((p) => s.includes(p.toLowerCase()));
  const over = s.match(/(?:more than|over|above|at least|from|\bmin)\s*(\d+)/), under = s.match(/(?:less than|under|below|up to|fewer than|at most)\s*(\d+)/), many = s.match(/(\d+)\s*(?:or more|\+)/);
  const signal = SIGNALS.map((x) => x[0]).filter((x) => (/hir/.test(s) && /Hiring/.test(x)) || (/permit/.test(s) && /permit/.test(x)) || (/inspection|fire/.test(s) && /inspection/.test(x)) || (/old|before/.test(s) && /before 1985/.test(x)) || (/review|warm/.test(s) && /Reviews/.test(x)) || (/provider/.test(s) && /provider/.test(x)));
  return { kinds, city: city.filter((c) => c !== 'Austin' || !/near austin|around austin/.test(s)), min: over ? +over[1] : many ? +many[1] : 0, max: under ? +under[1] : Infinity, signal };
}
export const askText = (f) => [f.kinds.length ? f.kinds.join(' or ') : 'Any kind of business', f.min ? `${f.min}+ people` : '', f.max < Infinity ? `up to ${f.max} people` : '', f.city.length ? f.city.join(' or ') : 'Austin area', f.signal.join(' or ')].filter(Boolean);

// The score out of 100, and what each part adds.
export function scoreCompany(c) {
  const good = db.customers.map((x) => ({ kind: x.kind.toLowerCase(), n: db.jobs.filter((j) => j.customerId === x.id).length })), alike = good.filter((g) => KINDS[c.kind]?.some((w) => g.kind.includes(w)));
  const parts = [[Math.min(24, 8 + alike.length * 8), alike.length ? `like ${alike.length} of our customers` : 'a new kind of customer'], [Math.round(Math.min(20, Math.log2(c.people / 10) * 5)), `${c.people} people`], [Math.min(15, c.sites * 4), `${c.sites} building${c.sites > 1 ? 's' : ''}`], [c.heat, c.signal[0].toLowerCase() + c.signal.slice(1)], [c.city === 'Austin' ? 10 : ['Round Rock', 'Pflugerville', 'Lakeway', 'Cedar Park'].includes(c.city) ? 7 : 3, `in ${c.city}`]];
  return { score: Math.min(99, parts.reduce((s, p) => s + Math.max(0, p[0]), 0)), parts: parts.filter((p) => p[0] > 0).sort((a, b) => b[0] - a[0]) };
}
export function search(f) {
  const steps = [['Companies in the area', UNIVERSE]], add = (t, fn) => steps.push([t, steps.at(-1)[1].filter(fn)]);
  if (f.kinds.length) add(f.kinds.join(' or '), (c) => f.kinds.includes(c.kind)); if (f.min || f.max < Infinity) add(f.min ? `${f.min}+ people` : `up to ${f.max} people`, (c) => c.people >= f.min && c.people <= f.max);
  if (f.city.length) add(f.city.join(' or '), (c) => f.city.includes(c.city)); if (f.signal.length) add(f.signal.join(' or '), (c) => f.signal.includes(c.signal));
  add('Not already a customer or a lead', (c) => !db.leads.some((l) => l.name === c.name) && !db.customers.some((l) => l.name === c.name));
  return { steps: steps.map(([t, l]) => [t, l.length]), list: steps.at(-1)[1].map((c) => ({ ...c, ...scoreCompany(c) })).sort((a, b) => b.score - a.score) };
}

// ---------- the email address ----------
// Companies write addresses in one way. The addresses already on the website
// show which way it is, so the right one can be worked out before paying anyone.
const PATTERNS = [['first', 0.36, (f, l) => f], ['first.last', 0.31, (f, l) => `${f}.${l}`], ['flast', 0.2, (f, l) => f[0] + l], ['firstl', 0.06, (f, l) => f + l[0]], ['last', 0.04, (f, l) => l], ['first_last', 0.03, (f, l) => `${f}_${l}`]];
const split = (who) => who.toLowerCase().split(' ');
export function secret(c) { const h = hash(c.name + 'mail'), k = h % 100, p = PATTERNS[k < 38 ? 0 : k < 70 ? 1 : k < 90 ? 2 : k < 96 ? 3 : 4]; return { p, open: (h >>> 8) % 7 === 0, pub: (h >>> 12) % 5 !== 0, phoneAt: (h >>> 16) % 4 }; }
export function guess(c) {
  const s = secret(c), other = `${FIRST[hash(c.name) % 16]} ${LAST[hash(c.name + 'x') % 16]}`, seen = s.pub ? `${s.p[2](...split(other))}@${c.web}` : null;
  const raw = PATTERNS.map(([k, prior, f]) => ({ k, addr: `${f(...split(c.who))}@${c.web}`, w: prior * (seen ? (seen === `${f(...split(other))}@${c.web}` ? 0.97 : 0.03) : 1) })), sum = raw.reduce((a, x) => a + x.w, 0);
  return { seen, other, list: raw.map((x) => ({ ...x, p: x.w / sum })).sort((a, b) => b.p - a.p) };
}
// Is there really a mailbox behind it? The mail server is asked, nothing is sent.
export function verify(c, addr) {
  const s = secret(c), right = `${s.p[2](...split(c.who))}@${c.web}`;
  if (s.open) return { ok: addr === right, sure: 0.72, note: 'This server says yes to every address, so it stays marked "risky"', risky: true };
  return { ok: addr === right, sure: addr === right ? 0.97 : 0, note: addr === right ? 'The mail server knows this address' : 'No such mailbox' };
}
// Cheapest source first, stop at the first answer that passes the check.
export function enrich(c) {
  const g = guess(c), steps = []; let email = null, sure = 0, risky = false, credits = 0;
  steps.push({ tool: 'Company website', cost: 0, got: g.seen ? `Found ${g.seen}, so they write addresses as ${g.list[0].k}` : 'No address on the site, so only the usual patterns are left' });
  for (const x of g.list.slice(0, 3)) { if (x.p < 0.12) break; const v = verify(c, x.addr); credits += 0.1; steps.push({ tool: 'Mailbox check', cost: 0.1, got: `${x.addr}: ${v.note}`, ok: v.ok }); if (v.ok) { email = x.addr; sure = v.sure; risky = !!v.risky; break; } }
  for (const [tool, cost, hit] of [['Hunter', 1, 0.6], ['Apollo', 2, 0.8], ['Prospeo', 3, 1]]) { if (email) break; credits += cost; const ok = (hash(c.name + tool) % 100) / 100 < hit; steps.push({ tool, cost, got: ok ? 'Found, and the mailbox exists' : 'Nothing found', ok }); if (ok) { const s = secret(c); email = `${s.p[2](...split(c.who))}@${c.web}`; sure = 0.95; } }
  let phone = null; const k = secret(c).phoneAt;
  for (const [i, [tool, cost]] of [['Company website', 0], ['Google Maps', 0.2], ['Apollo', 2]].entries()) { credits += cost; const ok = i >= Math.min(2, k); steps.push({ tool, cost, got: ok ? 'Phone number found' : 'No phone number', ok }); if (ok) { phone = `(512) 555-01${String(hash(c.name + 'ph') % 90 + 10)}`; break; } }
  return { email, sure, risky, phone, steps, credits: Math.round(credits * 10) / 10, guess: g, all: 6 + 2.4 };
}
export const chance = (l) => { const base = { new: 0.06, contacted: 0.12, replied: 0.31, meeting: 0.55, won: 1, lost: 0 }[l.stage], k = l.score ? (l.score - 55) / 100 : 0; if (l.stage === 'won' || l.stage === 'lost') return base; const stale = Math.min(0.5, Math.max(0, (Date.now() - new Date(l.at)) / DAY - 7) * 0.02); return Math.max(0.02, Math.min(0.92, base * (1 + k) * (1 - stale))); };
