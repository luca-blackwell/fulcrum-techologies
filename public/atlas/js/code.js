// The short code in a link that puts the stadium in the same place, such as stadium-841--4393.
// It arrives from outside, so nothing in it is trusted until it is checked here.
const CODE = /^stadium-(-?\d{1,4})-(-?\d{1,4})$/;

/** [x, y] in metres, or null if the code isn't one of ours. */
export function readCode(text) {
  const m = CODE.exec(String(text).replace(/^#/, ''));
  return m && [Number(m[1]), Number(m[2])];
}

export const writeCode = ([x, y]) => `stadium-${Math.round(x)}-${Math.round(y)}`;

/** Fingerprint of a list of numbers: equal only if every one is equal, to the last bit. */
export async function fingerprint(floats) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', Float32Array.from(floats)));
  return [...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
