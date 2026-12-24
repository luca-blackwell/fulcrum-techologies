// The negotiator. It buys one order from suppliers whose lowest price it
// cannot see. Each supplier's hidden side is guessed with a particle filter:
// 400 possible suppliers, weighted by how well they explain the offers seen so
// far. The next offer is the package (price, delivery, payment days) with the
// best expected result over the rounds that are left. Pure, so the page, the
// tests and the lab run the same code.
//
// Everything is a share of the list price: 0.8 means 20% below list.

export const DAYS = [2, 4, 6, 8, 10], TERMS = [15, 30, 45, 60], ROUNDS = 9;
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** What a package costs us: the price, half a percent for each day after the third, minus what paying later is worth. */
export const costOf = (x) => x.p + 0.006 * Math.max(0, x.d - 3) - 0.0004 * (x.n - 15);

// ---------- the other side ----------
// floor: the least they can take for slow delivery and quick payment. m: how
// much they ask on top at the start. pace: how early they give in. rush and
// wait: what fast delivery and late payment cost them. last: their patience.
export function makeSeller(r, odd = false) {
  const u = (a, b) => a + r() * (b - a);
  return odd // a different kind of supplier than the negotiator expects, for the tests
    ? { floor: clamp(0.8 + normal(r) * 0.06, 0.62, 0.95), m: clamp(0.17 + normal(r) * 0.07, 0.04, 0.4), pace: Math.exp(normal(r) * 0.7 - 0.2), rush: clamp(0.03 + normal(r) * 0.025, 0, 0.09), wait: clamp(0.02 + normal(r) * 0.015, 0, 0.06), last: Math.round(u(4, 10)), wobble: 0.008 }
    : { floor: u(0.66, 0.92), m: u(0.06, 0.34), pace: Math.exp(u(-1.1, 0.9)), rush: u(0, 0.07), wait: u(0, 0.05), last: Math.round(u(4, 10)), wobble: 0.004 };
}
const extra = (s, d, n) => s.rush * (10 - d) / 8 + s.wait * (n - 15) / 45;
export const floorFor = (s, d, n) => s.floor + extra(s, d, n);
const wants = (s, k) => s.m * (1 - Math.min(1, k / s.last) ** (1 / s.pace)); // the margin they still hold out for in round k
export const opening = (s) => ({ p: s.floor + s.m, d: 10, n: 15 });
/** Their answer to our offer in round k (from 1): yes, a new offer, or they leave. */
export function reply(s, k, ours, theirs, r) {
  const left = ours.p - floorFor(s, ours.d, ours.n), hold = wants(s, k);
  if (left >= hold - 1e-9) return { yes: true, offer: ours };
  if (k > s.last || (left < -0.14 && r() < 0.35)) return { gone: true, offer: theirs };
  const near = (all, a, b) => all.reduce((x, y) => (Math.abs(y - (a + b) / 2) < Math.abs(x - (a + b) / 2) ? y : x)), d = near(DAYS, theirs.d, ours.d), n = near(TERMS, theirs.n, ours.n);
  return { offer: { p: Math.max(ours.p, floorFor(s, d, n) + hold + normal(r) * s.wobble), d, n } };
}

// ---------- what we believe about them ----------
export function believe(r, N = 400) { return Array.from({ length: N }, () => ({ ...makeSeller(r), w: 1 / N })); }
/** They offered `x` in round k. Suppliers who would not have done that count for less. */
export function learn(P, x, k, r) {
  let sum = 0, sq = 0;
  for (const s of P) { const z = (x.p - floorFor(s, x.d, x.n) - wants(s, k)) / 0.016; s.w *= Math.exp(-0.5 * z * z) + 0.002; if (k > s.last) s.w *= 0.02; sum += s.w; }
  for (const s of P) { s.w /= sum; sq += s.w * s.w; }
  if (1 / sq > P.length * 0.45) return P;
  // Too few explain it: draw new ones around those that do.
  const out = []; let c = P[0].w, i = 0; const u0 = r() / P.length, j = (v, sd, a, b) => clamp(v + normal(r) * sd, a, b);
  for (let q = 0; q < P.length; q++) { const u = u0 + q / P.length; while (u > c && i < P.length - 1) c += P[++i].w; const s = P[i]; out.push({ ...s, floor: j(s.floor, 0.008, 0.5, 1), m: j(s.m, 0.008, 0.01, 0.5), pace: s.pace * Math.exp(normal(r) * 0.1), rush: j(s.rush, 0.005, 0, 0.1), wait: j(s.wait, 0.004, 0, 0.07), last: clamp(s.last + (r() < 0.1 ? (r() < 0.5 ? -1 : 1) : 0), 3, 11), w: 1 / P.length }); }
  return out;
}
/** They refused `ours` in round k, so their price for it is higher than that. */
export function refused(P, ours, k) { let sum = 0; for (const s of P) { if (ours.p - floorFor(s, ours.d, ours.n) >= wants(s, k)) s.w *= 0.05; sum += s.w; } for (const s of P) s.w /= sum; return P; }
/** Their lowest price for this delivery and payment: middle guess and an 80% range. */
export function guess(P, d = 10, n = 15) { const v = P.map((s) => [floorFor(s, d, n), s.w]).sort((a, b) => a[0] - b[0]); let c = 0; const q = {}; for (const [x, w] of v) { c += w; for (const k of [0.1, 0.5, 0.9]) if (q[k] == null && c >= k) q[k] = x; } return { lo: q[0.1], mid: q[0.5] ?? v.at(-1)[0], hi: q[0.9] ?? v.at(-1)[0] }; }

// ---------- the next offer ----------
export const TUNE = { take: 0.008, low: 0.05, quit: 0.05 }; // chosen on 300 practice suppliers, not the ones in the tests
const CURVES = [0.6, 1, 1.8];
/**
 * Tries a few hundred ways to play the rounds that are left (a package, a
 * price to end at, and how fast to get there) against 70 suppliers drawn from
 * what we believe, and makes the first move of the best one. Next round it
 * thinks again with what it learned.
 * limit: the most this may cost us, all in. best: what another real offer
 * costs us right now. mine: our last offer; we never go back on it.
 */
export function next(P, k, theirs, { limit, best = Infinity, mine = null, usual = limit }) {
  const ref = Math.min(limit, usual, best), now = ref - costOf(theirs), S = []; let c = P[0].w, i = 0;
  for (let q = 0; q < 70; q++) { const u = (q + 0.5) / 70; while (u > c && i < P.length - 1) c += P[++i].w; S.push(P[i]); }
  const sees = guess(P), lo = mine ? costOf(mine) : -1; let top = { v: -1 }, looked = 0;
  for (const d of DAYS) for (const n of TERMS) {
    const same = mine && mine.d === d && mine.n === n, base = costOf({ p: 0, d, n }), from = Math.max(mine ? lo - base : Math.max(0.55, sees.lo - TUNE.low), 0.5), mid = guess1(S, d, n);
    for (const off of [-0.035, -0.015, 0, 0.015, 0.035, 0.06]) for (const curve of CURVES) for (const end of [k + 1, k + 3, ROUNDS]) {
      const goal = Math.min(mid + off, ref - base); if (goal < from || end > ROUNDS) continue; looked++; let v = 0, yes = 0;
      const at = (q) => from + (goal - from) * Math.min(1, (q - k + 1) / (end - k + 1)) ** curve;
      for (const s of S) {
        const fl = floorFor(s, d, n); let tc = costOf(theirs), live = 1;
        for (let q = k; q <= ROUNDS; q++) {
          const p = at(q), mc = p + base; if (tc <= mc) { v += live * (ref - tc); break; }
          const hold = wants(s, q); if (p - fl >= hold) { v += live * (ref - mc); if (q === k) yes++; break; }
          if (q > s.last) break; live *= 1 - TUNE.quit; if (p - fl < -0.14) live *= 0.65; tc = Math.min(tc, Math.max(mc, fl + hold + base)); if (q === ROUNDS && tc < ref) v += live * (ref - tc);
        }
      }
      v = v / S.length + (same ? 0.002 : 0); if (v > top.v) top = { v, x: { p: Math.round(at(k) * 1000) / 1000, d, n }, yes: yes / S.length };
    }
  }
  if (now >= 0 && now >= top.v - TUNE.take) return { take: true, looked, value: now };
  if (!top.x || top.v <= 0.0005) return { walk: true, looked };
  return { offer: top.x, yes: top.yes, value: top.v, looked };
}
const guess1 = (S, d, n) => { const v = S.map((s) => floorFor(s, d, n)).sort((a, b) => a - b); return v[v.length >> 1]; };

// ---------- a whole negotiation ----------
/** One order, several suppliers at once. Nobody is promised anything until the best one is chosen. */
export function begin(sellers, seed, limit, usual = limit) {
  const r = rng(seed); return { r, k: 0, limit, usual, looked: 0, over: null, lanes: sellers.map((s, i) => { const o = opening(s); return { i, s, P: learn(believe(r), o, 0, r), theirs: o, mine: null, state: 'open', log: [{ k: 0, by: 'them', x: o }] }; }) };
}
const costNow = (l) => (l.state === 'gone' ? Infinity : costOf(l.theirs));
export function round(T) {
  if (T.over) return T; T.k++; const k = T.k, was = T.lanes.map(costNow);
  for (const l of T.lanes) {
    if (l.state !== 'open') continue; const rival = Math.min(...was.filter((_, i) => i !== l.i)), m = next(l.P, k, l.theirs, { limit: T.limit, usual: T.usual, best: rival, mine: l.mine }); T.looked += m.looked;
    if (m.take) { l.state = 'held'; l.log.push({ k, by: 'us', x: l.theirs, take: true }); continue; }
    if (!m.offer) { l.state = 'out'; l.log.push({ k, by: 'us', x: l.theirs, out: true }); continue; }
    const before = l.mine; l.mine = m.offer; l.log.push({ k, by: 'us', x: m.offer, yes: m.yes, rival: rival < costOf(l.theirs) ? rival : null, before });
    const a = reply(l.s, k, m.offer, l.theirs, T.r);
    if (a.yes) { l.theirs = m.offer; l.state = 'held'; l.log.push({ k, by: 'them', x: m.offer, yes: true }); } else if (a.gone) { l.state = 'gone'; l.log.push({ k, by: 'them', x: l.theirs, gone: true }); } else { refused(l.P, m.offer, k); l.theirs = a.offer; l.P = learn(l.P, a.offer, k, T.r); l.log.push({ k, by: 'them', x: a.offer }); }
  }
  // Stop when nobody still talking is likely to beat the best offer in hand.
  if (!T.lanes.some((l) => l.state === 'open') || k >= ROUNDS) { const ok = T.lanes.filter((l) => l.state !== 'gone' && costOf(l.theirs) <= T.limit + 1e-9).sort((a, b) => costOf(a.theirs) - costOf(b.theirs)); T.over = { won: ok[0] ? ok[0].i : null }; }
  return T;
}

// ---------- a person as the supplier ----------
/** `x` is their offer after our last one was turned down. Returns our answer. */
export function versus(G, x) {
  if (G.mine) refused(G.P, G.mine, G.k); G.P = learn(G.P, x, G.k, G.r); G.theirs = x; G.log.push({ k: G.k, by: 'them', x }); G.k++;
  if (G.k > ROUNDS) { const ok = costOf(x) <= G.limit; G.log.push({ k: G.k, by: 'us', x, take: ok, out: !ok }); G.over = ok ? 'take' : 'out'; return G; }
  const m = next(G.P, G.k, x, { limit: G.limit, mine: G.mine }), before = G.mine;
  if (m.take || m.walk) { G.log.push({ k: G.k, by: 'us', x, take: m.take, out: m.walk }); G.over = m.take ? 'take' : 'out'; } else { G.mine = m.offer; G.log.push({ k: G.k, by: 'us', x: m.offer, before }); }
  return G;
}
export function sit(seed, limit = 1) { const r = rng(seed); return { r, k: 0, limit, P: believe(r), theirs: null, mine: null, over: null, log: [], me: { floor: 0.72 + r() * 0.12, rush: 0.03, wait: 0.02 } }; }

// ---------- the simple ways to do it, to compare with ----------
export const SIMPLE = {
  first: (s) => opening(s),
  split: (s, r, limit) => { // start 25% lower, then meet in the middle each time
    let t = opening(s), m = { p: t.p * 0.75, d: 6, n: 30 }; for (let k = 1; k <= ROUNDS; k++) { const a = reply(s, k, m, t, r); if (a.yes) return m; if (a.gone) return null; t = a.offer; if (t.p - m.p < 0.02) return costOf(t) <= limit ? t : null; m = { ...m, p: (m.p + t.p) / 2 }; } return costOf(t) <= limit ? t : null;
  },
  steady: (s, r, limit) => { // the textbook tactic: from 70% up to the limit, a bit more every round
    let t = opening(s); for (let k = 1; k <= ROUNDS; k++) { const m = { p: 0.7 + (limit - 0.02 - 0.7) * (k / ROUNDS), d: 6, n: 30 }; if (costOf(t) <= costOf(m)) return t; const a = reply(s, k, m, t, r); if (a.yes) return m; if (a.gone) return null; t = a.offer; } return costOf(t) <= limit ? t : null;
  },
};
/** Average result over `n` suppliers nobody has met. No deal means paying the usual price. */
export function compare(n, seed = 7000, limit = 1.03) {
  const best = { v: 0 }, sum = { ai: 0, first: 0, split: 0, steady: 0 }, deals = { ai: 0, first: 0, split: 0, steady: 0 }; let near = 0, over = 0;
  for (let i = 0; i < n; i++) {
    const s = makeSeller(rng(seed + i), true), usual = Math.min(limit, costOf(opening(s))), add = (k, x) => { sum[k] += x ? Math.min(costOf(x), usual) : usual; if (x) deals[k]++; };
    const T = begin([s], seed + i, limit, usual); while (!T.over) round(T); const x = T.over.won != null ? T.lanes[0].theirs : null; add('ai', x); if (x && costOf(x) > limit + 1e-9) over++;
    if (x) near += Math.abs(guess(T.lanes[0].P).mid - s.floor);
    let b = 9; for (const d of DAYS) for (const m of TERMS) b = Math.min(b, costOf({ p: floorFor(s, d, m), d, n: m })); best.v += Math.min(b, usual) / n;
    for (const k in SIMPLE) add(k, SIMPLE[k](s, rng(seed + i), limit));
  }
  for (const k in sum) sum[k] /= n; return { n, cost: { ...sum, perfect: best.v }, deals, over, near: near / (deals.ai || 1) };
}
