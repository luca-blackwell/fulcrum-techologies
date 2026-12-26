// Turns what the Weather Service, NASA and CelesTrak send into the few numbers the
// globe needs. Our server runs this (src/world.js); it is here so the page can show it.

// Fire areas have the same names as weather areas, so they get an f.
const area = (z) => { const m = String(z).match(/\/(fire|forecast|county)\/([A-Z]{2}[CZ]\d{3})$/); return m && m[2] + (m[1] === 'fire' ? 'f' : ''); };

/** Storm warnings: what it is, which areas it covers, and until when. */
export function warnings(d) {
  return (d.features || []).map((f) => f.properties).filter((p) => / Warning$/.test(p.event) && !/Marine|Gale|Surf|Seas|Test/.test(p.event)).slice(0, 400)
    .map((p) => ({ what: String(p.event).slice(0, 40), until: p.ends || p.expires, areas: (p.affectedZones || []).map(area).filter(Boolean) }));
}

/** Heat a satellite saw in the last 24 hours: one point per three miles, the hottest first. */
export function hotSpots(csv) {
  const [head, ...rows] = csv.trim().split('\n').map((l) => l.split(',')), at = (n) => head.indexOf(n), best = new Map();
  if (at('frp') < 0) throw new Error('format');
  for (const r of rows) {
    const lat = +r[at('latitude')], lon = +r[at('longitude')], power = +r[at('frp')], k = `${Math.round(lat * 20)},${Math.round(lon * 20)}`;
    if (r[at('confidence')] === 'low' || !(lat > 24 && lon > -126) || !Number.isFinite(power)) continue;
    if (!(best.get(k)?.[2] >= power)) best.set(k, [+lat.toFixed(3), +lon.toFixed(3), power]);
  }
  return [...best.values()].sort((a, b) => b[2] - a[2]).slice(0, 500);
}

/** The orbits of the satellites that look for fires. */
export function orbits(list) {
  return list.filter((s) => /^NOAA 2[01]\b/.test(s.OBJECT_NAME)).slice(0, 2)
    .map((s) => ({ name: s.OBJECT_NAME.replace(/^NOAA (2[01]).*/, 'NOAA-$1'), at: `${s.EPOCH}Z`.replace('ZZ', 'Z'), turns: +s.MEAN_MOTION, tilt: +s.INCLINATION, node: +s.RA_OF_ASC_NODE, low: +s.ARG_OF_PERICENTER, along: +s.MEAN_ANOMALY }));
}
