// The short code that repeats a break exactly, such as pipe-1204-88123.
// It arrives in the link, so nothing in it is trusted until it is checked here.
export const KINDS = ['pipe', 'road'];
const CODE = /^(?:(beat)-)?(pipe|road)-(\d{1,5})-(\d{1,10})$/;
const MAX_SEED = 2 ** 32 - 1;

/** {kind, place, seed, beat}, or null if the code isn't one of ours. */
export function readCode(text) {
  const m = CODE.exec(String(text).replace(/^#/, ''));
  if (!m) return null;
  const [place, seed] = [Number(m[3]), Number(m[4])];
  return seed <= MAX_SEED ? { kind: KINDS.indexOf(m[2]), place, seed, beat: Boolean(m[1]) } : null;
}

export const writeCode = ({ kind, place, seed, beat }) => `${beat ? 'beat-' : ''}${KINDS[kind]}-${place}-${seed}`;

export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Fingerprint of an answer: equal only if every reading and every guess is equal. */
export async function fingerprint(c) {
  const words = new Uint32Array([c.kind, c.place, c.seed, ...c.stops, ...c.beats.at(-1).likely]);
  const bytes = new Uint8Array(words.byteLength + c.surprise.byteLength);
  bytes.set(new Uint8Array(words.buffer));
  bytes.set(new Uint8Array(c.surprise.buffer, c.surprise.byteOffset, c.surprise.byteLength), words.byteLength);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
