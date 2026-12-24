// Prove one entry without showing the others. The fingerprints are joined in
// pairs, like a tournament, up to one winner: the root (RFC 9162, the method
// behind the web's certificate logs).

import { sha256 } from './util.js';

const leaf = text => sha256(`0${text}`), join = (a, b) => sha256(`1${a}${b}`);   // 0 and 1 keep entries and pairs apart
const cut = n => 2 ** Math.floor(Math.log2(n - 1));                    // the largest power of two below n
export async function root(L) {
  return L.length === 1 ? leaf(L[0]) : join(await root(L.slice(0, cut(L.length))), await root(L.slice(cut(L.length))));
}
// The fingerprints someone needs to check entry i: one for each round.
export async function proof(i, L) {
  if (L.length === 1) return [];
  const k = cut(L.length);
  return i < k ? [...await proof(i, L.slice(0, k)), { right: await root(L.slice(k)) }] : [...await proof(i - k, L.slice(k)), { left: await root(L.slice(0, k)) }];
}
export async function check(text, steps, expected) {
  let h = await leaf(text);
  for (const s of steps) h = s.left ? await join(s.left, h) : await join(h, s.right);
  return h === expected;
}
