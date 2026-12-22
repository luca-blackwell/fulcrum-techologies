// The short code in a link that sets up the same night again, such as stadium-841--4393.
// The first word is the city; 'stadium' is Atlanta.
// Changes come after it: -s70 is 70,000 seats, -f3 adds up fixes, -c845 closes a road,
// -t90 is 90% of the usual traffic.
// It arrives from outside, so nothing in it is trusted until it is checked here.
import { CITIES, HOME, cityOf } from './cities.js';
import { CHANGES, SEATS } from './core.js';

const CODE = new RegExp(`^(?:${Object.values(CITIES).map((c) => c.code).join('|')})-(-?\\d{1,4})-(-?\\d{1,4})(?:-s([1-8]0))?(?:-f([1-9]|[1-5]\\d|6[0-3]))?(?:-c(\\d{1,4}))?(?:-t(1?\\d{2}))?$`);

/** What to simulate, or null if the code isn't one of ours. */
export function readCode(text) {
  const m = CODE.exec(String(text).replace(/^#/, ''));
  if (!m) return null;
  const choice = { at: [Number(m[1]), Number(m[2])] }, city = cityOf(text);
  if (city !== HOME) choice.city = city;
  if (m[3]) choice.seats = Number(m[3]) * 1000;
  CHANGES.forEach((k, i) => { if (m[4] & (1 << i)) choice[k] = true; });
  if (m[5]) choice.closed = Number(m[5]);
  if (m[6]) {
    choice.busy = Number(m[6]) / 100;
    if (choice.busy < 0.5 || choice.busy > 1.5) return null;
  }
  return choice;
}

export function writeCode({ at: [x, y], seats = SEATS, closed, city = HOME, busy = 1, ...c }) {
  const f = CHANGES.reduce((s, k, i) => s + (c[k] ? 1 << i : 0), 0);
  return `${CITIES[city].code}-${Math.round(x)}-${Math.round(y)}${seats === SEATS ? '' : `-s${seats / 1000}`}${f ? `-f${f}` : ''}${closed === undefined ? '' : `-c${closed}`}${busy === 1 ? '' : `-t${Math.round(busy * 100)}`}`;
}

/** Fingerprint of a list of numbers: equal only if every one is equal, to the last bit. */
export async function fingerprint(floats) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', Float32Array.from(floats)));
  return [...h.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
