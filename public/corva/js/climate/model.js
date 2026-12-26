// One floor of Lakeside Hotels, watched live: the temperature and wifi speed in
// every room, plus the network cabinet, the kitchen fridge and the hot water.
// Everything here is simulated, with one planted problem: a valve on the roof
// stuck almost shut, so the pipe to rooms 212 to 216 brings too little cold.
// Finding it is real work: cause() only sees which rooms are warm.
//
// Temperatures are in °F inside, whatever the visitor chose to see.

import { db, site, updateJob } from '../data.js';
import { candidates } from '../smart.js';
import { spot } from '../biz.js';
import { propose } from '../ai/team.js';

export const HOTEL = 'c1', FLOOR = 's0-0', OUTSIDE = 91, MIN = 60, MAX = 86;
export const LIVE = 2; // minutes in the building for each second on screen
export const EVERY = 3, SPAN = 180; // the charts keep a point every 3 minutes, for 3 hours
const SINCE = 150; // the valve stuck this many minutes before the page opened
export const PIPES = [['201', '202', '203', '204', '205', '206'], ['207', '208', '209', '210', '211'], ['212', '213', '214', '215', '216']];
const STUCK = 2;
export const FIX = { sku: 'VLV-BR', qty: 1, hours: 0.5, price: 380, single: 140 }; // single: a visit to look at one unit

// ---------- the rooms ----------
const LEAK = 60, CAP = 0.75, THROUGH = 0.244; // minutes for outside heat to get in, °F a minute at full power, what the stuck valve lets past
const FAN = { auto: 1, low: 0.6, medium: 0.8, high: 1 };
// How hard a unit works, 0 to 1: enough to hold the heat out, more if the room is off target.
function effort(r, temp) {
  if (!r.on || r.mode === 'fan') return 0;
  const way = r.mode === 'heat' ? -1 : 1, hold = ((OUTSIDE - temp) / LEAK / CAP) * way;
  return Math.max(0, Math.min(r.eco ? 0.6 : 1, hold + ((temp - r.set) * way) / 2));
}
const move = (r, temp, cold, dt) => temp + dt * ((OUTSIDE - temp) / LEAK - (r.mode === 'heat' ? -1 : 1) * effort(r, temp) * cold * FAN[r.fan] * CAP);
function step(r, dt, broken) { r.temp = move(r, r.temp, broken ? THROUGH * r.own : 1, dt); r.should = move(r, r.should, 1, dt); }
export function power(r) { return r.on ? 0.04 * FAN[r.fan] + 1.15 * effort(r, r.temp) : 0; }

const SET = { 212: 71, 213: 70, 214: 70, 215: 69, 216: 72 };
function make(id, i) {
  const pipe = PIPES.findIndex((p) => p.includes(id)), set = SET[id] || [70, 72, 69, 71, 73, 70, 72, 68][(i * 5) % 8];
  const r = { id, pipe, set, asked: set, on: true, mode: 'cool', fan: 'auto', air: 'swing', eco: i % 4 === 1 && pipe !== STUCK, temp: set, should: set, own: id === '214' ? 1 : 0.94 + ((i * 7) % 5) * 0.03, wifi: 188 + ((i * 47) % 71), hist: [] };
  for (let m = -SPAN; m <= 0; m++) {
    if ((m + SPAN) % EVERY === 0) r.hist.push([r.temp, r.should]);
    if (m < 0) step(r, 1, pipe === STUCK && m >= -SINCE);
  }
  r.stuck = r.temp; return r;
}
export const rooms = [];
// The cabinet with the network gear is cooled by the same pipe. Too hot, and the gear slows itself down.
export const cabinet = { temp: 0 };
const HOT = 97, COOL = 72;
export let clock = 0, left = 0;
export function open() {
  if (rooms.length) return rooms;
  for (let i = 0; i < 16; i++) rooms.push(make(String(201 + i), i));
  cabinet.temp = broken() ? HOT : COOL;
  if (!broken()) for (const r of rooms) r.temp = r.set;
  return rooms;
}
export const room = (id) => open().find((r) => r.id === id);
export function tick(minutes) {
  const bad = broken(); clock += minutes; left += minutes;
  for (const r of open()) step(r, minutes, bad && r.pipe === STUCK);
  cabinet.temp += ((bad ? HOT : COOL) - cabinet.temp) * Math.min(1, minutes / 9);
  if (left >= EVERY) { left %= EVERY; for (const r of rooms) { r.hist.push([r.temp, r.should]); if (r.hist.length > SPAN / EVERY + 2) r.hist.shift(); } }
}
const sway = (n) => Math.sin(clock / 7 + n) * 0.6 + Math.sin(clock / 2.3 + n * 2.7) * 0.4;
export function wifi(r) {
  const slow = r.pipe === STUCK ? Math.max(0.1, Math.min(1, 1 - (0.9 * (cabinet.temp - 84)) / 12)) : 1;
  return Math.round(r.wifi * slow * (1 + sway(+r.id) * 0.03));
}
export const fridge = () => 37 + sway(3) * 0.4, water = () => 124 + sway(9) * 0.8;

// ---------- finding the cause ----------
export const isWarm = (r) => r.on && r.mode === 'cool' && r.temp > r.set + 4;
// What the unit in the room says about itself. All normal, except what arrives through the pipe.
export const READINGS = [['Fan', '101% of normal'], ['Filter', 'Clean'], ['Electronics', 'No errors'], ['Cold arriving', '24% of normal']];
// Bayes over everything that could make rooms warm: units breaking one by one,
// the machine on the roof, or one pipe's valve. warm: the ids of the warm rooms.
const ONE = 0.02, BOTH = 0.97, chance = (k, ids, hit, p, q) => ids.reduce((l, id) => l + Math.log(hit(id) ? (k.has(id) ? p : 1 - p) : (k.has(id) ? q : 1 - q)), 0);
export function cause(warm) {
  const k = new Set(warm), all = PIPES.flat(), n = k.size;
  const s = [
    { id: 'units', name: n === 1 ? 'The unit in the room' : `${['No', 'One', 'Two', 'Three', 'Four', 'Five'][n] || n} units broke at once`, l: Math.log(0.95) + chance(k, all, () => false, 0, ONE) },
    { id: 'roof', name: 'The rooftop machine', l: Math.log(0.01) + chance(k, all, () => true, BOTH, 0) },
    ...PIPES.map((p, i) => ({ id: 'pipe' + i, name: 'One stuck valve', pipe: i, l: Math.log(0.01) + chance(k, all, (id) => p.includes(id), BOTH, ONE) })),
  ];
  const top = Math.max(...s.map((x) => x.l)), sum = s.reduce((a, x) => a + Math.exp(x.l - top), 0);
  return s.map((x) => ({ ...x, p: Math.exp(x.l - top) / sum })).sort((a, b) => b.p - a.p);
}
// The rooms on the bad pipe, as they were when it was noticed.
export const hit = () => open().filter((r) => r.pipe === STUCK);

// ---------- where it stands ----------
// Read from the company's own records, so the phone, the office and a reload
// all agree: found, waiting (for a yes), booked, onsite or fixed.
export const act = () => db.acts.find((a) => a.kind === 'fix_valve' && a.status !== 'declined');
export const job = () => db.jobs.find((j) => j.valve && j.status !== 'cancelled');
export function phase() {
  const a = act(); if (!a) return 'found';
  if (a.status === 'waiting') return 'waiting';
  const j = job(); if (!j) return 'found';
  return ['done', 'invoiced', 'paid'].includes(j.status) ? 'fixed' : j.status === 'in_progress' ? 'onsite' : 'booked';
}
export const broken = () => phase() !== 'fixed';

// ---------- what Building watch does about it ----------
const plain = { customerId: HOTEL, siteId: FLOOR, title: 'AC unit repair' };
// If Mike is still due at this hotel, the roof goes on the end of that visit.
export function slot() {
  const main = db.byId.get('J-20481');
  if (main && ['scheduled', 'in_progress'].includes(main.status)) return { tech: main.techId, start: new Date(new Date(main.start).getTime() + main.hours * 3600000).toISOString(), after: main.id };
  for (let d = 1; d < 8; d++) for (const h of [9, 11, 13, 15]) {
    const at = new Date(Date.now() + d * 86400000); at.setHours(h, 0, 0, 0);
    const best = candidates({ ...plain, id: 'none', hours: 1 }, at.toISOString()).ranked[0];
    if (best) return { tech: best.tech.id, start: at.toISOString(), after: null };
  }
  return { tech: null, start: new Date(Date.now() + 86400000).toISOString(), after: null };
}
export function handle() {
  if (phase() !== 'found') return null;
  const ids = hit().map((r) => r.id), [best] = cause(ids), s = slot();
  return propose('climate', {
    kind: 'fix_valve', tool: 'book_repair', what: 'Book one repair for a stuck valve on the roof of Lakeside Hotels',
    why: `Rooms ${ids[0]} to ${ids.at(-1)} got warm at the same time and share one pipe. Their own units are fine`, value: FIX.price, conf: best.p,
    data: { who: HOTEL, site: FLOOR, svc: plain.title, tech: s.tech, after: s.after, start: s.start, hours: FIX.hours, price: FIX.price, need: [{ sku: FIX.sku, qty: FIX.qty }], note: `On the roof, not in the rooms: the valve for rooms ${ids[0]} to ${ids.at(-1)} is stuck almost shut. Replace its motor and check it opens fully.` },
  });
}
// The demo's shortcut: the visit happens now, through the same changes the
// field app would send.
export function arrive() {
  const j = job(); if (!j || j.status !== 'scheduled') return;
  const p = spot(site(j));
  updateJob(j.id, { status: 'in_progress', checkin: { lat: p.lat, lng: p.lon, acc: 6, real: false, t: new Date().toISOString() } }, j.techId, 'checked in on site');
}
export function finish() {
  const j = job(); if (!j || j.status !== 'in_progress') return;
  updateJob(j.id, { status: 'done', parts: j.need, doneAt: new Date().toISOString(), notes: `${j.notes}\nReplaced the valve motor. It opens fully again.` }, j.techId, 'completed the job');
}
