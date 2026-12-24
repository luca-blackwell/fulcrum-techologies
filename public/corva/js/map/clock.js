// The day on the map: where every van is at any minute, on which street, and
// what the planner changed. Read from day.gz (made by tools/corva-map/day.mjs).
// Pure: the page and the tests use the same code.

import { line, xy, snap, milesOf } from './net.js';
import { PLACES, HQ } from '../places.js';

export const START = 702.4, LAST = 1040, FIRST = 420;
export const clockOf = (m) => { const h = Math.floor(m / 60), x = Math.floor(m % 60); return `${h % 12 || 12}:${String(x).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

export function makeDay(g, data) {
  const jobs = new Map(data.jobs.map(([id, site, svc, mins, asked, w0, w1]) => [id, { id, site, svc, mins, asked, w0, w1, at: xy(PLACES[site][1], PLACES[site][2]) }]));
  const hq = xy(HQ[1], HQ[2]), n0 = snap(g, ...hq), yard = [g.X[n0], g.Y[n0]];
  // How much slower each street is while something is going on.
  const worlds = data.worlds.map((ks) => { const m = new Map(); for (const k of ks) for (const [es, x] of data.slow[k]) for (const e of es) m.set(e, Math.max(m.get(e) || 1, x ?? Infinity)); return m; });
  const plans = []; let cur = {}; for (const v of data.versions) { cur = { ...cur, ...v.vans }; plans.push({ t: v.t, vans: cur }); }
  const ids = Object.keys(plans[0].vans), kept = new WeakMap();

  // A drive as one line: points, the minute each is passed, metres so far.
  function path(item) {
    let r = kept.get(item); if (r) return r; const p = [], t = [], m = [0];
    for (const [t0, t1, w, arcs] of item[2]) { const l = line(g, arcs, worlds[w]); l.p.forEach((c, i) => { if (!i && p.length) return; p.push(c); t.push(t0 + ((t1 - t0) * l.t[i]) / (l.sec || 1)); }); }
    for (let i = 1; i < p.length; i++) m.push(m[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    r = { p, t, m, from: t[0], to: t.at(-1), arcs: item[2].flatMap((q) => q[3]) }; kept.set(item, r); return r;
  }
  const begins = (i) => (i[0] === 'd' ? i[2][0][0] : i[2]), ends = (i) => (i[0] === 'd' ? i[2].at(-1)[1] : i[3]);
  const plan = (t, booked) => (booked ? data.booked : plans.findLast((p) => p.t <= t).vans);

  /** Where one van is: {x, y, turn, state, job, path, done, eta}. */
  function van(id, t, booked) {
    const items = plan(t, booked)[id]; let k = -1; while (k + 1 < items.length && begins(items[k + 1]) <= t) k++;
    const next = items.slice(k + 1).find((i) => i[0] === 'w'), it = items[k], out = { id, k, items, next: next && jobs.get(next[1]), nextAt: next?.[2] };
    if (it?.[0] === 'd' && ends(it) > t) {
      const l = path(it); let a = 0, b = l.t.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (l.t[c] <= t) a = c; else b = c; }
      const f = Math.min(1, Math.max(0, (t - l.t[a]) / (l.t[b] - l.t[a] || 1))), p = l.p[a], q = l.p[b];
      return { ...out, x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f, turn: Math.atan2(q[1] - p[1], q[0] - p[0]), state: 'driving', job: jobs.get(it[1]) || null, path: l, done: l.m[a] + (l.m[b] - l.m[a]) * f, eta: ends(it), start: next?.[2] };
    }
    let last = null; for (let i = k; i >= 0; i--) if (items[i][0] === 'd') { last = path(items[i]); break; }
    const p = last ? last.p.at(-1) : yard, q = last ? last.p.at(-2) || p : p, turn = Math.atan2(p[1] - q[1], p[0] - q[0]), base = { ...out, x: p[0], y: p[1], turn };
    if (it?.[0] === 'w' && ends(it) > t) return { ...base, state: 'working', job: jobs.get(it[1]), until: ends(it) };
    if (it?.[0] === 'd' && it[1]) return { ...base, state: 'arrived', job: jobs.get(it[1]) };
    return { ...base, state: k < 0 ? 'yard' : it[0] === 'd' ? 'home' : 'between', job: null };
  }
  /** Every visit and how it stands at this minute. */
  function visits(t, booked) {
    const out = []; for (const [id, items] of Object.entries(plan(t, booked))) for (const i of items) if (i[0] === 'w') { const j = jobs.get(i[1]); out.push({ job: j, van: id, start: i[2], end: i[3], state: i[3] <= t ? 'done' : i[2] <= t ? 'now' : 'next', late: i[2] > j.w1 + 1 ? i[2] - j.w1 : 0 }); }
    return out;
  }
  /** What a technician has done so far: minutes working and driving, miles, visits, late visits. */
  function tally(id, t, booked) {
    const o = { id, work: 0, drive: 0, miles: 0, visits: 0, late: 0 };
    for (const i of plan(t, booked)[id]) {
      const a = begins(i), b = Math.min(t, ends(i)); if (a >= t) break;
      if (i[0] === 'w') { o.work += b - a; o.visits++; if (i[2] > jobs.get(i[1]).w1 + 1) o.late++; } else { o.drive += b - a; const l = path(i), k = l.t.findLastIndex((x) => x <= t); o.miles += milesOf(l.m[Math.max(0, k)]); }
    }
    return o;
  }
  const event = (t) => data.events.findLast((e) => e.t <= t);
  return { g, data, jobs, ids, yard, plan, van, visits, tally, event, path, worlds, world: (t) => worlds[event(t)?.w ?? 0], events: data.events, node: (x, y) => snap(g, x, y) };
}
/** A loose list of stretches as lines. */
export const linesOf = (g, arcs) => arcs.map((q) => ({ p: g.shape(q >> 1) }));
