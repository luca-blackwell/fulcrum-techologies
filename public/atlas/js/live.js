// What it is like outside right now, from our own server (src/atlas.js). Everything here
// may fail or be switched off, and then Atlas works without it.
const LIMIT = 6000;
const asked = new Map();

async function ask(what, city) {
  try {
    const r = await fetch(`/api/atlas/${what}?city=${city}`, { signal: AbortSignal.timeout(LIMIT) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
const once = (what, city) => {
  const k = `${what} ${city}`;
  if (!asked.has(k)) asked.set(k, ask(what, city));
  return asked.get(k);
};
const between = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;

/** Tonight at 7 PM there: { text, degrees, rain }, or null. */
export async function forecast(city) {
  const w = await once('weather', city);
  return w && typeof w.text === 'string' && w.text.length < 60 && between(w.degrees, -60, 140) && typeof w.rain === 'boolean' ? w : null;
}

/** Main roads now: { slow: times as long as empty, hour: of the evening, at: where it was measured }, or null outside the evening. */
export async function traffic(city) {
  const t = await once('traffic', city);
  return t && between(t.slow, 0.5, 10) && Number.isInteger(t.hour) && between(t.hour, 0, 8) && Array.isArray(t.at) && t.at.every((p) => Array.isArray(p) && between(p[0], -1e4, 1e4) && between(p[1], -1e4, 1e4)) ? t : null;
}
