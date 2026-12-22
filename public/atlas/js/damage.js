// Ways to break a map file on purpose. Used by the lab and by the tests.
const HOW = ['changed 6 bytes at random', 'lied about its size', 'cut the file short'];

/** The same seed always does the same damage. */
export function damage(good, seed) {
  let x = seed >>> 0 || 1;
  const rnd = (n) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
  for (let i = 0; i < 4; i++) rnd(2); // neighbouring seeds start out alike
  const kind = rnd(3), bytes = good.slice();
  if (kind === 0) for (let i = 0; i < 6; i++) bytes[rnd(bytes.length)] = rnd(256);
  if (kind === 1) for (let i = 0; i < 3; i++) bytes[rnd(8)] = rnd(256);
  return { how: HOW[kind], bytes: kind === 2 ? bytes.slice(0, rnd(bytes.length)) : bytes };
}
