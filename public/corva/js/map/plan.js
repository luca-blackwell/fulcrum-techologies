// Planning the day: who goes where, in which order, by which streets.
//
// It is a vehicle routing problem with time windows and skills. The search is
// "ruin and recreate": take a few visits out of the plan, put each one back
// where it hurts least (the one that would regret waiting goes first), and keep
// the result if it is better, or sometimes when it is a little worse, so the
// search does not get stuck. Times are minutes after midnight. Pure.

import { reach, steps } from './net.js';

export const OPEN = 7 * 60, CLOSE = 17 * 60;
// Traffic over the day: the morning and evening rush make every drive longer.
export const rush = (t) => 1.08 + 0.3 * Math.exp(-(((t - 480) / 55) ** 2)) + 0.42 * Math.exp(-(((t - 1035) / 75) ** 2));

export function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Drive times between places, with the streets as they are now. Filled in when asked. */
export function makeDrives(g, slow = null) {
  const memo = new Map(), from = (n) => { let r = memo.get(n); if (!r) memo.set(n, (r = reach(g, n, slow))); return r; };
  return { slow, min: (a, b) => (a === b ? 0 : from(a).T[b] / 60), arcs: (a, b) => (a === b ? [] : steps(g, from(a), b)) };
}

/**
 * One van's day. `s` is where it is and when it is free. Returns what the order
 * costs: minutes of driving, minutes customers wait past their window, overtime.
 */
export function follow(s, jobs, D, hq, detail = false) {
  let t = s.t, n = s.n, drive = 0, late = 0, wait = 0, lates = 0; const legs = detail ? [] : null;
  for (const j of jobs) {
    const go = Math.max(t, detail && n !== j.n ? j.w0 - D.min(n, j.n) * rush(j.w0) - 4 : t), d = D.min(n, j.n) * rush(go) + (n === j.n ? 0 : 2), at = go + d, start = Math.max(at, j.w0), over = Math.max(0, start - j.w1);
    drive += d; wait += start - at + go - t; late += over; if (over > 1) lates++;
    if (detail) legs.push({ j, from: n, go, at, start, end: start + j.mins, late: over });
    t = start + j.mins; n = j.n;
  }
  const back = n === hq ? 0 : D.min(n, hq) * rush(t); drive += back;
  if (detail && back) legs.push({ j: null, from: n, go: t, at: t + back });
  const over = Math.max(0, t + back - CLOSE);
  // Work is shared out, so every van keeps some slack for an emergency.
  const work = jobs.reduce((x, j) => x + j.mins, 0) / 60;
  return { cost: drive + late * 4 + over * 1.5 + wait * 0.08 + work * work * 1.5, drive, late, lates, over, legs, end: t + back };
}

/** `vans`: { id, can(job), s: {t, n}, jobs, keep }. The first `keep` visits stay where they are. */
export function improve(vans, D, hq, { tries = 2000, seed = 3, extra = [], heat = 14, move = 0 } = {}) {
  const r = rng(seed), home = new Map(vans.flatMap((v) => v.jobs.map((j) => [j.id, v.id])));
  const cost = (v, jobs) => follow(v.s, jobs, D, hq).cost + (move ? jobs.reduce((s, j) => s + (home.has(j.id) && home.get(j.id) !== v.id ? move : 0), 0) : 0);
  let cur = vans.map((v) => v.jobs.slice()), C = vans.map((v, i) => cost(v, cur[i])), pool = extra.slice(), looked = 0;
  const place = (left) => {
    while (left.length) {
      let pick = null;
      for (const j of left) {
        let a = null, b = Infinity;
        vans.forEach((v, i) => {
          if (!v.can(j)) return; let low = null;
          for (let k = v.keep || 0; k <= cur[i].length; k++) { const l = cur[i].slice(); l.splice(k, 0, j); const c = cost(v, l) - C[i]; if (!low || c < low.c) low = { c, i, k }; }
          if (!low) return; if (!a || low.c < a.c) { b = a ? a.c : Infinity; a = low; } else if (low.c < b) b = low.c;
        });
        if (!a) continue; const regret = Math.min(b, a.c + 500) - a.c; if (!pick || regret > pick.regret) pick = { j, a, regret };
      }
      if (!pick) return false;
      cur[pick.a.i].splice(pick.a.k, 0, pick.j); C[pick.a.i] += pick.a.c; left.splice(left.indexOf(pick.j), 1);
    }
    return true;
  };
  place(pool); const total = () => C.reduce((s, x) => s + x, 0);
  let best = { cost: total(), jobs: cur.map((l) => l.slice()) }, now = best.cost;
  for (let n = 0; n < tries; n++) {
    const was = cur.map((l) => l.slice()), wasC = C.slice(), free = cur.flatMap((l, i) => l.slice(vans[i].keep || 0).filter((j) => !j.fixed).map((j) => ({ j, i }))); if (!free.length) break;
    // Visits close to each other are the ones worth swapping.
    const seedJob = free[Math.floor(r() * free.length)].j, near = free.sort((a, b) => D.min(seedJob.n, a.j.n) - D.min(seedJob.n, b.j.n) + (r() - 0.5) * 10).slice(0, 2 + Math.floor(r() * 5));
    for (const { j, i } of near) cur[i] = cur[i].filter((x) => x !== j);
    near.forEach(({ i }) => (C[i] = cost(vans[i], cur[i])));
    looked++;
    const ok = place(near.map((x) => x.j)), c = total();
    if (ok && c < best.cost - 1e-6) best = { cost: c, jobs: cur.map((l) => l.slice()) };
    if (ok && (c < now || r() < Math.exp((now - c) / (heat * (1 - n / tries) + 0.01)))) now = c; else { cur = was; C = wasC; }
  }
  return { ...best, looked };
}
