// One picture is never an alarm. Evidence for each place on the horizon is added
// up picture by picture, as logarithms of odds, until it is strong enough
// (Wald's sequential test, 1945). Old evidence slowly fades.

import { rng } from './ensemble.js';

export const EVERY = 10, START = Math.log(1e-4), FADE = 0.985;       // seconds between pictures; before looking: 1 in 10,000
const SEEN = { smoke: 0.55, other: 0.1 };                            // how often the network marks smoke, and fog or dust
export const sure = L => 1 / (1 + Math.exp(-L));

// One more picture. `score` is what the network said, or null if it saw nothing.
export function addUp(L, score, grew) {
  L = START + (L - START) * FADE;
  if (score == null) return L + Math.log((1 - SEEN.smoke) / (1 - SEEN.other));
  L += Math.log(SEEN.smoke / SEEN.other);
  L += Math.max(-2, Math.min(2, Math.log(score / (1 - score))));     // a calibrated score counts as odds
  return L + (grew ? 0.8 : -0.8);                                    // smoke grows, a cloud drifts
}

// Pictures of one place: real smoke, or a fog bank that fools the network now and then.
export function pictures(kind, seed, n = 60) {
  const r = rng(seed), out = []; let L = START, at = null;
  for (let k = 0; k < n; k++) {
    const smoke = kind === 'smoke', hit = r() < (smoke ? SEEN.smoke : SEEN.other), a = r(), b = r();
    const score = hit ? Math.min(0.97, Math.max(0.05, smoke ? 0.35 + 0.6 * Math.max(a, b) : 0.15 + 0.7 * Math.min(a, b))) : null;
    L = Math.max(-14, addUp(L, score, smoke ? r() < 0.9 : r() < 0.3));
    out.push({ score, L }); if (at == null && sure(L) > 0.95) at = k;
  }
  return { list: out, at };
}
// Many nights: how fast smoke is confirmed, and what fog does in a day (8,640 pictures).
export function manyNights(n = 200) {
  const S = Array.from({ length: n }, (_, k) => pictures('smoke', 100 + k)), t = S.map(s => (s.at ?? 99) * EVERY).sort((a, b) => a - b);
  let single = 0, added = 0; for (let d = 0; d < 3; d++) { const p = pictures('fog', 900 + d, 8640); single += p.list.filter(q => q.score > 0.5).length / 3; added += p.at == null ? 0 : 1; }
  return { half: t[n >> 1], found: S.filter(s => s.at != null).length / n, single: Math.round(single), added };
}
