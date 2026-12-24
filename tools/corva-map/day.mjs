// Writes Corva's day: 68 visits, the plan made at 6:45 AM, and what the planner
// changed when the day went wrong. Uses the same code as the page.
//   node tools/corva-map/day.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import '../../test/corva/page.mjs';
const ROOT = new URL('../../public/corva/', import.meta.url);
const { parse, unzip, snap, xy, reach, street, milesOf } = await import(new URL('js/map/net.js', ROOT));
const { makeDrives, follow, improve, rng, OPEN, rush } = await import(new URL('js/map/plan.js', ROOT));
const { HQ, PLACES, NEW } = await import(new URL('js/places.js', ROOT));
const { db, load } = await import(new URL('js/data.js', ROOT));
const { canDo, skillFor } = await import(new URL('js/smart.js', ROOT));
load();
const g = parse(await unzip(readFileSync(new URL('map/roads.gz', ROOT)))), node = (p) => snap(g, ...xy(p[1], p[2])), hq = node(HQ);
const techs = db.staff.filter((s) => s.role === 'technician'), len = (arcs) => arcs.reduce((s, q) => s + g.len[q >> 1], 0);

// ---------- the visits ----------
const MINS = { 'Boiler service': 90, 'AC unit repair': 120, 'Electrical inspection': 90, 'Leak repair': 90, 'Fire alarm test': 90, 'Ventilation clean': 150, 'LED lighting retrofit': 180, 'Emergency service call': 60, 'Elevator safety check': 120, 'Water heater install': 180 };
// site, service, hour the customer asked for
const ASKED = [
  ['s0-1', 'AC unit repair', 8], ['s1-0', 'Electrical inspection', 8.5], ['s1-1', 'LED lighting retrofit', 9], ['s1-2', 'Leak repair', 13], ['s3-0', 'LED lighting retrofit', 7.5], ['s3-1', 'Fire alarm test', 10],
  ['s3-2', 'Electrical inspection', 13], ['s3-3', 'AC unit repair', 13.5], ['s4-0', 'Ventilation clean', 8], ['s4-1', 'Electrical inspection', 11], ['s4-2', 'Boiler service', 13], ['s5-0', 'Fire alarm test', 8],
  ['s6-0', 'Leak repair', 8.5], ['s6-1', 'Fire alarm test', 13], ['s6-2', 'Boiler service', 11], ['s6-3', 'Electrical inspection', 14.5], ['s7-0', 'Ventilation clean', 12.5], ['s7-1', 'LED lighting retrofit', 8], ['s7-3', 'Leak repair', 11],
  ['s8-0', 'Elevator safety check', 9], ['s8-1', 'Water heater install', 7.5], ['s9-0', 'Emergency service call', 10.5], ['s9-1', 'Leak repair', 14.5], ['s9-2', 'AC unit repair', 11], ['s11-0', 'Fire alarm test', 11], ['s11-1', 'Emergency service call', 8],
  ['s11-2', 'Electrical inspection', 14], ['s12-0', 'LED lighting retrofit', 13], ['s12-1', 'Emergency service call', 12], ['s12-2', 'LED lighting retrofit', 12.5], ['s13-0', 'AC unit repair', 8], ['s14-0', 'Elevator safety check', 12.5],
  ['s14-2', 'Water heater install', 11], ['s16-0', 'Electrical inspection', 15], ['s16-2', 'Ventilation clean', 9.5], ['s17-1', 'Emergency service call', 14.5], ['s18-0', 'Leak repair', 15], ['s20-0', 'Ventilation clean', 14], ['s20-2', 'AC unit repair', 14.5], ['s22-1', 'Boiler service', 9.5], ['s23-0', 'Emergency service call', 15.5],
  ['s20-1', 'Electrical inspection', 9], ['s20-3', 'LED lighting retrofit', 10.5], ['s16-1', 'Electrical inspection', 10.5], ['s16-3', 'LED lighting retrofit', 9], ['s17-0', 'Electrical inspection', 11], ['s18-1', 'LED lighting retrofit', 11.5], ['s19-1', 'Elevator safety check', 10.5],
  ['s21-0', 'Electrical inspection', 12.5], ['s21-2', 'Electrical inspection', 10], ['s22-0', 'LED lighting retrofit', 8.5], ['s22-2', 'Electrical inspection', 12], ['s12-3', 'Electrical inspection', 10.5], ['s9-3', 'Emergency service call', 11], ['s7-2', 'LED lighting retrofit', 12.5], ['s14-3', 'Elevator safety check', 8.5], ['s14-1', 'Electrical inspection', 14], ['s21-1', 'Boiler service', 14.5],
  ['s3-0', 'Elevator safety check', 11.5], ['s4-2', 'Electrical inspection', 10], ['s8-0', 'Electrical inspection', 14], ['s14-2', 'Fire alarm test', 9.5], ['s22-1', 'Electrical inspection', 12.5], ['s6-2', 'Electrical inspection', 8.5],
];
const jobs = ASKED.map(([s, svc, h], i) => ({ id: 'J-' + (20101 + i), s, svc, mins: Math.round(MINS[svc] * 0.85 + ((i * 7) % 5) * 5 - 10), n: node(PLACES[s]), asked: h * 60, w0: h * 60 - 60, w1: h * 60 + 60 }));
const mike = [
  { id: 'J-20100', s: 's2-0', svc: 'AC unit repair', mins: 140, asked: 550, w0: 550, w1: 580 },
  { id: 'J-20481', s: 's0-0', svc: 'AC unit repair', mins: 120, asked: 720, w0: 720, w1: 750 },
  { id: 'J-20482', s: 's0-0', svc: 'Leak repair', mins: 120, asked: 870, w0: 870, w1: 900 },
].map((j) => ({ ...j, n: node(PLACES[j.s]), fixed: true }));
const can = (t) => (j) => !j.fixed && canDo(t, j.svc);

// ---------- the streets, hour by hour ----------
const mult = (pairs) => { const m = new Map(); for (const [es, k] of pairs) for (const e of es) m.set(e, Math.max(m.get(e) || 1, k)); return m; };
const around = (lon, lat, r) => { const [x, y] = xy(lon, lat), out = []; for (let e = 0; e < g.M; e++) if (Math.hypot(g.X[g.a[e]] - x, g.Y[g.a[e]] - y) < r) out.push(e); return out; };
const PARADE = street(g, ['Congress Avenue'], [-97.746, 30.2632, -97.739, 30.2737]);

// ---------- as booked: whoever was free when the phone rang ----------
const r = rng(41), booked = new Map(techs.map((t) => [t.id, []]));
booked.set('t1', mike.slice());
for (const j of jobs.slice().sort(() => r() - 0.5)) {
  const ok = techs.filter((t) => t.id !== 't1' && can(t)(j) && booked.get(t.id).length < 4 && !booked.get(t.id).some((x) => j.asked < x.asked + x.mins + 15 && x.asked < j.asked + j.mins + 15));
  const t = ok[Math.floor(r() * ok.length)] || techs.filter((x) => x.id !== 't1' && can(x)(j)).sort((a, b) => booked.get(a.id).length - booked.get(b.id).length)[0]; booked.get(t.id).push(j); booked.get(t.id).sort((a, b) => a.asked - b.asked);
}
const free = makeDrives(g), vansOf = (plan) => techs.map((t) => ({ id: t.id, can: t.id === 't1' ? () => false : can(t), s: { t: OPEN, n: hq }, jobs: plan.get(t.id), keep: 0 }));
const sum = (vans, D) => vans.reduce((s, v) => { const f = follow(v.s, v.jobs, D, hq); let n = v.s.n, m = 0; for (const j of [...v.jobs, { n: hq }]) { if (n !== j.n) m += len(D.arcs(n, j.n)); n = j.n; } return { drive: s.drive + f.drive, late: s.late + f.late, lates: s.lates + f.lates, over: s.over + f.over, miles: s.miles + milesOf(m) }; }, { drive: 0, late: 0, lates: 0, over: 0, miles: 0 });
const before = vansOf(booked); console.log('as booked', sum(before, free));
let t0 = performance.now(); const res = improve(before, free, hq, { tries: 4000 });
console.log('planned', res.looked, Math.round(performance.now() - t0) + 'ms'); const morning = before.map((v, i) => ({ ...v, jobs: res.jobs[i] })); console.log(sum(morning, free));

// ---------- the day itself ----------
const north = (e) => g.Y[g.b[e]] > g.Y[g.a[e]], MOPAC = street(g, ['MoPac'], [-97.785, 30.283, -97.755, 30.302]).filter((e) => !north(e));
const LAMAR = street(g, ['North Lamar Boulevard'], [-97.756, 30.2745, -97.745, 30.2815]);
const W = { clear: [], crash: [[MOPAC, 14]], parade: [[PARADE, Infinity]], storm: [[LAMAR, Infinity], [around(-97.75, 30.292, 5200), 1.3]] };
const WORLDS = [[], ['crash'], ['crash', 'parade'], ['parade'], ['parade', 'storm'], ['storm']].map((ks) => ({ ks, slow: mult(ks.flatMap((k) => W[k])) })), D = WORLDS.map((w) => makeDrives(g, w.slow));
const hm = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, 0)}`;
const VAN = new Map(techs.map((t) => [t.id, t]));

// One van's plan as pieces of driving and work, from where it is.
function lay(v, w, done = []) {
  const items = done.slice();
  for (const l of follow(v.s, v.jobs, D[w], hq, true).legs) {
    const to = l.j ? l.j.n : hq; if (to !== l.from) items.push({ k: 'd', j: l.j?.id || null, to, p: [{ t0: l.go, t1: l.j ? l.at - 2 : l.at, w, arcs: D[w].arcs(l.from, to) }] });
    if (l.j) items.push({ k: 'w', j: l.j.id, job: l.j, t0: l.start, t1: l.end });
  }
  return items;
}
const secs = (arcs, w) => { const o = []; let s = 0; for (const q of arcs) o.push((s += g.sec[q >> 1] * (WORLDS[w].slow.get(q >> 1) ?? 1))); return o; };
// Freeze everything that has happened by `T` and say where each van can change its mind.
function freeze(st, T, reroute) {
  return st.map((v) => {
    const items = [], rest = []; let s = null, going = null;
    for (const it of v.items) {
      const a = it.k === 'd' ? it.p[0].t0 : it.t0, b = it.k === 'd' ? it.p.at(-1).t1 : it.t1;
      if (it.k === 'd' && a <= T && b > T) {
        const q = it.p.at(-1), c = secs(q.arcs, q.w), f = (T - q.t0) / (q.t1 - q.t0) * c.at(-1), k = c.findIndex((x) => x > f), arc = q.arcs[k], n = arc & 1 ? g.a[arc >> 1] : g.b[arc >> 1], tn = q.t0 + ((q.t1 - q.t0) * c[k]) / c.at(-1);
        going = { ...it, p: [...it.p.slice(0, -1), { ...q, t1: tn, arcs: q.arcs.slice(0, k + 1) }], ghost: q.arcs.slice(k + 1), was: q.t1 }; s = { t: tn, n };
      } else if (a <= T) { items.push(it); s = { t: Math.max(b, s?.t || 0), n: it.k === 'w' ? it.job.n : it.to }; }
      else if (it.k === 'w') rest.push(it.job);
    }
    if (!s) s = { t: T, n: hq }; if (!going) s.t = Math.max(s.t, T);
    return { id: v.id, items, going, s, jobs: rest, keep: going?.j ? 1 : 0, can: v.can };
  });
}
// Put the frozen part and the new plan together.
function join(v, w, stubborn) {
  let items = v.items;
  if (v.going) {
    // It is on the road: on to the first visit of its new list, or home.
    const g0 = v.going, j = v.jobs[0], to = j ? j.n : hq, same = to === g0.to, arcs = stubborn && same ? g0.ghost : D[w].arcs(v.s.n, to), end = v.s.t + ((secs(arcs, w).at(-1) || 0) / 60) * rush(v.s.t);
    items = [...items, { ...g0, j: j?.id || null, to, p: [...g0.p, { t0: v.s.t, t1: end, w, arcs }] }];
    if (same) v.shift = { was: g0.was, now: end, stay: v.s.t + ((secs(g0.ghost, w).at(-1) || 0) / 60) * rush(v.s.t), old: g0.ghost, arcs };
    if (!j) return { ...v, items };
    const a = Math.max(end + 2, j.w0); items.push({ k: 'w', j: j.id, job: j, t0: a, t1: a + j.mins });
    return { ...v, items: lay({ s: { t: a + j.mins, n: j.n }, jobs: v.jobs.slice(1) }, w, items) };
  }
  return { ...v, items: lay(v, w, items) };
}
const starts = (st) => new Map(st.flatMap((v) => v.items.filter((i) => i.k === 'w').map((i) => [i.j, { van: v.id, t: i.t0, end: i.t1, job: i.job }])));
const tally = (st) => { let miles = 0, drive = 0, late = 0, lates = 0, work = 0, end = 0; const per = {}; for (const v of st) { const p = (per[v.id] = { miles: 0, drive: 0, work: 0, late: 0, visits: 0 }); for (const i of v.items) if (i.k === 'd') for (const q of i.p) { p.miles += milesOf(len(q.arcs)); p.drive += q.t1 - q.t0; } else { p.work += i.t1 - i.t0; p.visits++; const l = i.t0 - i.job.w1; if (l > 1) { p.late++; late += l; } } miles += p.miles; drive += p.drive; lates += p.late; work += p.work; end = Math.max(end, v.items.at(-1) ? (v.items.at(-1).k === 'd' ? v.items.at(-1).p.at(-1).t1 : v.items.at(-1).t1) : 0); } return { miles, drive, late, lates, work, end, per }; };

const all = [...jobs, ...mike], URGENT = { id: 'J-20499', s: 's19-0', svc: 'Leak repair', mins: 70, n: node(PLACES['s19-0']), asked: 712, w0: 712, w1: 712 + 45 };
// Make a few visits a little longer or shorter so that several vans are on the
// road when the page opens at 11:42 AM. The order of the plan stays the same.
{ const j = jobs.find((x) => x.s === 's6-1'); j.asked = 750; j.w0 = 690; }
for (const [id, end] of [['t3', 698], ['t10', 699], ['t11', 701], ['t12', 700], ['t13', 700], ['t17', 696]]) {
  const v = morning.find((x) => x.id === id), l = lay(v, 0).findLast((i) => i.k === 'w' && i.t0 < end - 25); l.job.mins = Math.round(end - l.t0);
}
const first = morning.map((v) => ({ id: v.id, can: v.can, items: lay(v, 0) }));
let ai = first, hand = first, wild = before.map((v) => ({ id: v.id, can: v.can, items: lay(v, 0) })); const events = [], history = [];
const show = (st) => { for (const v of st) console.log(v.id.padEnd(4), v.items.map((i) => (i.k === 'd' ? `${hm(i.p[0].t0)}>${hm(i.p.at(-1).t1)}` : `[${all.find((j) => j.id === i.j)?.s || 'NEW'} ${hm(i.t0)}-${hm(i.t1)}${i.t0 > i.job.w1 + 1 ? ' LATE' : ''}]`)).join(' ')); };
if (process.argv.includes('-v')) show(first);

// Best person for an emergency: everyone with the skill, how soon they could be there, and what it does to their day.
const STOCK = { t2: 2, t7: 0, t9: 3, t14: 1 }; // leak kits left in each van this morning, see VANPARTS below
function best(st, T, w) {
  return freeze(st, T).map((v) => {
    const t = VAN.get(v.id), ok = canDo(t, URGENT.svc); if (!ok || v.id === 't1') return { id: v.id, ok: false, why: v.id === 't1' ? 'has a visit with a fixed time' : 'no plumbing skill' };
    const busy = v.items.at(-1)?.k === 'w' && v.items.at(-1).t1 > T + 1, at = v.s.t + D[w].min(v.s.n, URGENT.n) * rush(v.s.t) + 2; return { id: v.id, ok: true, at: Math.round(at), drive: Math.round(D[w].min(v.s.n, URGENT.n) * rush(v.s.t)), busy, free: Math.round(v.s.t), kits: STOCK[v.id] ?? 0 };
  }).sort((a, b) => (b.ok - a.ok) || (a.at + (a.kits ? 0 : 25)) - (b.at + (b.kits ? 0 : 25)));
}
function step({ t, w, kind, extra, edit, tries = 900, seed = 5, only }) {
  const was = ai; if (edit) { ai = edit(ai); hand = edit(hand); wild = edit(wild); }
  const fr = freeze(ai, t), still = fr.map((v) => ({ ...v, jobs: v.jobs.slice() }));
  const vans = fr.map((v) => ({ ...v })); if (only) { const v = vans.find((x) => x.id === only); v.jobs.splice(0, 0, ...extra); v.keep = 1; }
  const r = improve(vans, D[w], hq, { tries, seed, extra: only ? [] : extra || [], heat: 6, move: 9 });
  const next = vans.map((v, i) => join({ ...v, jobs: r.jobs[i] }, w)), kept = still.map((v) => join(v, w, true));
  const a = starts(kept), b = starts(next), moved = [], prior = starts(was);
  for (const [id, x] of b) { const y = a.get(id); if (y && (y.van !== x.van || Math.abs(y.t - x.t) > 4)) moved.push({ id, from: y.van, to: x.van, was: Math.round(y.t), now: Math.round(x.t), late: Math.round(Math.max(0, y.t - x.job.w1)), first: Math.round(prior.get(id)?.t ?? 0) }); }
  const shifts = next.filter((v) => v.shift && v.shift.old.join() !== v.shift.arcs.join()).map((v) => ({ id: v.id, stay: Math.round(v.shift.stay), now: Math.round(v.shift.now), was: Math.round(v.shift.was), old: v.shift.old, arcs: v.shift.arcs }));
  const K = tally(kept), N = tally(next); ai = next;
  history.push([{ t }, next]);
  const e = { t, w, kind, looked: r.looked, moved, shifts, saved: { drive: Math.round(K.drive - N.drive), late: Math.round(K.late - N.late), lates: K.lates - N.lates } };
  events.push(e); console.log(hm(t), kind, JSON.stringify({ ...e, shifts: shifts.map(({ old, arcs, ...x }) => x) }));
  return e;
}
// Without the planner the vans keep their order and their usual streets, and the office fits the emergency in by hand.
const plain = (st, t, w, extra) => freeze(st, t).map((v) => { const jobs = v.jobs.slice(); if (extra && v.id === extra.id) jobs.splice(v.keep, 0, URGENT); return join({ ...v, jobs }, w, true); });
function plod(t, w, urgent) { [hand, wild] = [hand, wild].map((st) => { let id = null; if (urgent) { const ok = best(st, t, w).filter((x) => x.ok); id = ok[Math.min(1, ok.length - 1)].id; } return plain(st, t, w, id && { id }); }); }
const stretch = (id, by) => (st) => st.map((v) => { const k = v.items.findIndex((i) => i.k === 'w' && i.j === id); if (k < 0) return v; const items = v.items.map((i, n) => (n === k ? { ...i, t1: i.t1 + by, job: { ...i.job, mins: i.job.mins + by } } : i)); return { ...v, items }; });

step({ t: 704, w: 1, kind: 'crash' }); plod(704, 1);
const who = best(ai, 712, 1);
step({ t: 712, w: 1, kind: 'urgent', extra: [URGENT], only: who[0].id }); events.at(-1).who = who; plod(712, 1, true); // by hand the call goes to someone who can, not to whoever is closest
step({ t: 738, w: 2, kind: 'parade' }); plod(738, 2);
// The visit whose overrun would hurt the most customers.
const T4 = 785; let worst = null;
for (const v of ai) { const i = v.items.find((x) => x.k === 'w' && x.t0 < T4 - 10 && x.t1 > T4 + 5); if (!i || i.job.fixed) continue; const fr = freeze(stretch(i.j, 50)(ai), T4).map((x) => join(x, 3, true)), l = tally(fr); if (!worst || l.late > worst.late) worst = { late: l.late, j: i.j, van: v.id }; }
console.log('worst', worst);
step({ t: T4, w: 3, kind: 'overrun', edit: stretch(worst.j, 50), tries: 1500 }); Object.assign(events.at(-1), { job: worst.j, van: worst.van }); plod(T4, 3);
step({ t: 850, w: 4, kind: 'storm' }); plod(850, 4);
step({ t: 935, w: 0, kind: 'clear' }); plod(935, 0);
const A = tally(ai), H = tally(hand), M = tally(first), B = tally(wild);
const f = ({ per, ...x }) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Math.round(v)]));
console.log('as booked', f(B), '\nmorning plan', f(M), '\nplan, never changed', f(H), '\nwith the planner', f(A)); if (process.argv.includes('-v')) show(ai);

// ---------- write it down ----------
const r1 = (x) => Math.round(x * 100) / 100, pack = (items) => items.map((i) => (i.k === 'd' ? ['d', i.j, i.p.map((q) => [r1(q.t0), r1(q.t1), q.w, q.arcs])] : ['w', i.j, r1(i.t0), r1(i.t1)]));
const packAll = (st) => Object.fromEntries(st.map((v) => [v.id, pack(v.items)]));
// How many drives planned for later would have used streets that just closed.
const crossing = (t, es) => { const k = history.findIndex(([e]) => e.t === t), prior = history[k - 1][1], set = new Set(es); return prior.flatMap((v) => v.items).filter((i) => i.k === 'd' && i.p.at(-1).t1 > t && i.p.some((q) => q.arcs.some((a) => set.has(a >> 1)))).length; };
const per = (T) => Object.fromEntries(Object.entries(T.per).map(([k, v]) => [k, [Math.round(v.visits), Math.round(v.work), Math.round(v.drive), r1(v.miles), v.late]]));
const data = {
  jobs: [...all, URGENT].map((j) => [j.id, j.s, j.svc, j.mins, j.asked, j.w0, j.w1]), versions: [{ t: 0, vans: packAll(first) }], booked: packAll(wild),
  events: events.map(({ shifts, ...e }) => ({ ...e, shifts })), worlds: WORLDS.map((w) => w.ks), slow: W, roads: { crash: MOPAC, parade: PARADE, flood: LAMAR }, crossed: { parade: crossing(738, PARADE), flood: crossing(850, LAMAR) },
  totals: { booked: f(B), plan: f(A), still: f(H), morning: f(M) }, per: { plan: per(A), booked: per(B) }, tried: res.looked + events.reduce((s, e) => s + e.looked, 0),
};
let last = data.versions[0].vans; for (const [e, st] of history) { const now = packAll(st), diff = {}; for (const k in now) if (JSON.stringify(now[k]) !== JSON.stringify(last[k])) diff[k] = now[k]; data.versions.push({ t: e.t, vans: diff }); last = now; }
const text = JSON.stringify(data), zip = gzipSync(text, { level: 9 }); zip[9] = 255;
const rows = first.flatMap((v) => v.items.filter((i) => i.k === 'w').map((i) => [i.j, i.job.s, i.job.svc, i.job.mins, v.id, Math.round(i.t0 / 5) * 5])).filter((x) => !/^J-2048/.test(x[0]));
const today = `// Made by tools/corva-map/day.mjs. Today's visits as the planner left them at 6:45 AM: [job, site, service, minutes, technician, start in minutes after midnight].\nexport const VISITS = ${JSON.stringify(rows)};\n`;
const spots = [['hq', HQ], ...Object.entries(PLACES), ...NEW.map((p, i) => ['n' + i, p])], ns = spots.map((x) => node(x[1])), mins = Buffer.alloc(ns.length ** 2);
ns.forEach((a, i) => { const q = reach(g, a); ns.forEach((b, j) => (mins[i * ns.length + j] = Math.min(255, Math.round((q.T[b] / 60) * 1.12 * 4)))); });
const drives = `// Made by tools/corva-map/day.mjs. Minutes by road between every two places, in quarter minutes.\nexport const SPOTS = ${JSON.stringify(spots.map((x) => x[0]))};\nexport const MINS = '${mins.toString('base64')}';\n`;
const files = [['map/day.gz', zip], ['js/map/today.js', today], ['js/map/drives.js', drives]];
export { data, today };
if (!process.argv.includes('--check')) for (const [n, b] of files) { writeFileSync(new URL(n, ROOT), b); console.log(n, b.length); }
