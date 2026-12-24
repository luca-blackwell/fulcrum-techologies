// Four forecasts, each with its reasons. Two are logistic regressions trained
// offline (w-tables.js). One, who is about to leave, is fitted right here on
// this company's own visits. One, when an invoice gets paid, is counted from
// each customer's own past.

import { db, TODAY, DAY, svcByName, linesTotal, quoteLines, CATALOG, LABOR_RATE } from '../data.js';
import { allAssets, assetState, reviews } from '../smart.js';
import { sigmoid } from './net.js';
import { TABLES } from './w-tables.js';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const DONE = ['done', 'invoiced', 'paid'];
export const FACTS = { win: TABLES.win, fail: TABLES.fail };
const score = (x, w) => x.reduce((s, v, i) => s + v * w[i], w[x.length]);

// ---------- which unit fails next ----------
// 90 days ahead. Age counts twice, once squared, because wear speeds up.
export function failures() {
  const { w, kinds } = TABLES.fail;
  return allAssets().map((a) => {
    const s = assetState(a), age = s.age, since = s.last ? Math.min(14, (TODAY - new Date(s.last.start)) / DAY / 30.4) : 8 + (hash(a.id) % 6);
    const fixes = s.done.filter((j) => /repair|Leak|Emergency/.test(j.title)).length, hot = a.type === 'Rooftop AC unit' && hash(a.id + 'sun') % 3 === 0;
    const x = [age / 10, (age / 10) ** 2, since / 6, Math.min(4, fixes), hot ? 1 : 0, ...kinds.map((k) => (k === a.type ? 1 : 0))], p = sigmoid(score(x, w));
    // A reason is how much the chance drops when that one fact is put back to normal.
    const drop = (i, v) => { const y = x.slice(); (Array.isArray(i) ? i : [i]).forEach((k, n) => (y[k] = Array.isArray(v) ? v[n] : v)); return p - sigmoid(score(y, w)); };
    const why = [[drop([0, 1], [0.4, 0.16]), `${age} years old`], [drop(2, 0.3), s.last ? `last serviced ${Math.round(since)} month${Math.round(since) === 1 ? '' : 's'} ago` : 'no service on record'], [drop(3, 0), `${fixes} repair${fixes === 1 ? '' : 's'} in six months`], [drop(4, 0), 'sits in full sun']].filter(([d]) => d > 0.015).sort((m, n) => n[0] - m[0]).map(([d, t]) => ({ d, t }));
    const svc = a.svcs[0], cost = Math.round(((svcByName(svc)?.price[1] || 300) * 1.5 + 400) / 10) * 10;
    return { a, s, p, why, svc, risk: p * cost, cost, planned: s.next };
  }).sort((m, n) => n.p - m.p);
}

// ---------- who is about to leave ----------
// The BG/NBD model: every customer buys at their own pace and may quietly stop
// after any visit. Four numbers describe the whole customer base. They are
// found by searching for the values that make the real history most likely.
const LG = (z) => { const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - LG(1 - z); z -= 1; let x = 0.99999999999980993; g.forEach((v, i) => (x += v / (z + i + 1))); const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x); };
function like([r, al, a, b], D) {
  let s = 0;
  for (const { x, tx, T } of D) {
    const A = LG(r + x) - LG(r) + r * Math.log(al) + LG(a + b) + LG(b + x) - LG(b) - LG(a + b + x), one = -(r + x) * Math.log(al + T), two = x > 0 ? Math.log(a) - Math.log(b + x - 1) - (r + x) * Math.log(al + tx) : -Infinity, m = Math.max(one, two);
    s += A + m + Math.log(Math.exp(one - m) + Math.exp(two - m));
  }
  return s;
}
export function fit(D) {
  let p = [1, 4, 0.5, 8].map(Math.log), f = (q) => -like(q.map((v) => Math.exp(Math.max(-6, Math.min(6, v)))), D) + 0.02 * q.reduce((s, v) => s + v * v, 0), best = f(p), step = 0.6, n = 0;
  while (step > 0.004 && n < 1500) { let moved = false; for (let i = 0; i < 4; i++) for (const d of [step, -step]) { const q = p.slice(); q[i] += d; const v = f(q); n++; if (v < best) { best = v; p = q; moved = true; } } if (!moved) step /= 2; }
  return { p: p.map(Math.exp), tries: n };
}
let memo = null;
export function churn() {
  const key = db.log.length + ':' + db.jobs.length; if (memo?.key === key) return memo;
  const t0 = performance.now(), now = Date.now(), WEEK = 7 * DAY, rv = reviews();
  const rows = db.customers.map((c) => {
    // Visits on the same day count once. Time is in weeks.
    const js = db.jobs.filter((j) => j.customerId === c.id && DONE.includes(j.status) && new Date(j.start) <= now), days = [...new Set(js.map((j) => new Date(j.start).toDateString()))].map((d) => +new Date(d)).sort((a, b) => a - b);
    if (days.length < 3) return null;
    return { c, js, x: days.length - 1, tx: (days.at(-1) - days[0]) / WEEK, T: Math.max((now - days[0]) / WEEK, (days.at(-1) - days[0]) / WEEK), quiet: Math.floor((now - days.at(-1)) / DAY), pace: (days.at(-1) - days[0]) / DAY / (days.length - 1) };
  }).filter(Boolean);
  const { p: [r, al, a, b], tries } = fit(rows);
  for (const k of rows) {
    k.alive = 1 / (1 + (a / (b + k.x - 1)) * Math.pow((al + k.T) / (al + k.tx), r + k.x)); k.gone = 1 - k.alive;
    const bad = rv.filter((v) => v.customerId === k.c.id && v.stars <= 3 && now - new Date(v.at) < 60 * DAY), half = (lo, hi) => k.js.filter((j) => { const d = (now - new Date(j.start)) / DAY; return d >= lo && d < hi; }), calls = db.calls.filter((v) => v.from === k.c.name && v.topic === 'Complaint'), now45 = half(0, 45).length, was45 = half(45, 90).length;
    k.year = k.js.reduce((s, j) => s + j.price, 0) * 2; k.why = [];
    if (k.quiet > k.pace * 2.2) k.why.push(`nothing for ${k.quiet} days, normally every ${Math.max(1, Math.round(k.pace))}`);
    if (calls.length) k.why.push(`${calls[0].who.split(' ')[0]} called to complain`);
    if (bad.length) k.why.push(`${bad.length} review${bad.length > 1 ? 's' : ''} of 3 stars or less`);
    if (was45 > 3 && now45 < was45 * 0.6) k.why.push(`${now45} jobs in 45 days, ${was45} in the 45 before`);
    if (!k.why.length) k.why.push('comes as often as usual');
  }
  rows.sort((m, n) => n.gone * n.year - m.gone * m.year);
  return (memo = { key, rows, params: { r, al, a, b }, tries, ms: performance.now() - t0 });
}

// ---------- what price wins ----------
export function win(q, total) {
  const c = db.customers.find((x) => x.id === q.customerId), base = linesTotal(quoteLines(q.svc)), ratio = total / Math.max(1, base), past = db.jobs.filter((j) => j.customerId === q.customerId && DONE.includes(j.status)).length;
  const days = Math.max(0, (Date.now() - new Date(q.createdAt)) / DAY), rush = /soon as possible|emergency|urgent/i.test(q.request || '');
  const x = [(ratio - 1) * 10, Math.max(0, ratio - 1.12) * 10, Math.min(14, days) / 3, past > 0 ? 1 : 0, Math.min(20, past) / 5, Math.max(-2, Math.min(2, Math.log(base / 700))), rush ? 1 : 0, 1], w = TABLES.win.w, p = sigmoid(score(x, w));
  return { p, x, ratio, base, past, days, rush, c };
}
export const costOf = (lines) => lines.reduce((s, l) => s + l.q * (l.p === LABOR_RATE || /^Labor/.test(l.d) ? 32 * 1.3 : (CATALOG.find((c) => c.name === l.d)?.cost ?? l.p / 1.6)), 0) + 22;
// Every price from 12% under to 18% over the price list. The best one earns
// the most on average: chance of winning times what is left after costs.
export function advise(q, lines) {
  const cost = costOf(lines), base = linesTotal(quoteLines(q.svc)), curve = [];
  for (let k = -12; k <= 18; k++) { const total = Math.round(base * (1 + k / 100) / 5) * 5, r = win(q, total); curve.push({ total, p: r.p, earn: r.p * (total - cost), k }); }
  const best = curve.reduce((a, b) => (b.earn > a.earn ? b : a)), me = win(q, linesTotal(lines)), w = TABLES.win.w, why = [];
  why.push([me.x[2] * w[2], me.days < 0.1 ? 'answered within the hour' : me.days < 1 ? `answered in ${Math.max(1, Math.round(me.days * 24))} hours` : `${Math.round(me.days)} days without an answer`]);
  if (me.past) why.push([w[3] + me.x[4] * w[4], `${me.past} jobs done for them before`]); else why.push([-0.4, 'new customer']);
  why.push([me.x[5] * w[5], me.x[5] > 0.2 ? 'larger job, people compare more' : 'small job, quick decision']); if (me.rush) why.push([w[6], 'they need it soon']);
  return { curve, best, me, cost, base, earn: me.p * (linesTotal(lines) - cost), why: why.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])) };
}

// ---------- when an invoice gets paid ----------
export function payday(j) {
  const past = db.jobs.filter((x) => x.customerId === j.customerId && x.paidAt).map((x) => (new Date(x.paidAt) - new Date(x.start)) / DAY).sort((a, b) => a - b), age = (Date.now() - new Date(j.start)) / DAY;
  if (past.length < 3) return { typical: 14, slow: 30, age, n: past.length, odd: age > 30 };
  const q = (f) => past[Math.min(past.length - 1, Math.floor(past.length * f))];
  return { typical: Math.round(q(0.5)), slow: Math.round(q(0.9)), age, n: past.length, odd: age > q(0.9) };
}
