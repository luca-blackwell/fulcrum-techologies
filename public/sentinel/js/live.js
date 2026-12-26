// The live part: real storm warnings and real heat seen from space, checked
// against every site of the company. The answers come from our own server
// (src/world.js), which asks the National Weather Service and NASA.
import { SITES } from './sites.js';

const D = Math.PI / 180;
/** Miles between two places on the globe. */
export function miles(aLat, aLon, bLat, bLon) {
  const h = Math.sin((bLat - aLat) * D / 2) ** 2 + Math.cos(aLat * D) * Math.cos(bLat * D) * Math.sin((bLon - aLon) * D / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

/** Is this place inside the area? Count how often a line to the east crosses its edge. */
export function inside(lat, lon, ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > lat !== by > lat && lon < (bx - ax) * (lat - ay) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

/** Every storm warning against every site. */
export function atRisk(sites, warnings, areas) {
  return sites.flatMap(site => {
    const hits = warnings.filter(w => w.areas.some(a => (areas[a] || []).some(ring => inside(site.lat, site.lon, ring))));
    return hits.length ? [{ site, warnings: hits }] : [];
  });
}

/** The hot spot closest to any of our sites. */
export function closest(sites, spots) {
  let best = null;
  for (const site of sites) for (const [lat, lon] of spots) {
    const far = miles(site.lat, site.lon, lat, lon);
    if (!best || far < best.miles) best = { site, lat, lon, miles: far };
  }
  return best;
}

/** Where a satellite is at a moment, from its published orbit. Kilometres, turning with the Earth. */
export function orbit(s, ms) {
  const n = s.turns * 2 * Math.PI / 86400, a = Math.cbrt(398600.4418 / n ** 2), sec = (ms - Date.parse(s.at)) / 1000, slip = 1.5 * 1.08262668e-3 * (6378.137 / a) ** 2 * n;
  const i = s.tilt * D, u = (s.low + s.along) * D + (n + slip * (3 - 4 * Math.sin(i) ** 2)) * sec, node = s.node * D - slip * Math.cos(i) * sec;
  const spin = (280.46061837 + 360.98564736629 * (ms / 86400000 + 2440587.5 - 2451545)) * D, o = node - spin;
  return [a * (Math.cos(o) * Math.cos(u) - Math.sin(o) * Math.sin(u) * Math.cos(i)), a * (Math.sin(o) * Math.cos(u) + Math.cos(o) * Math.sin(u) * Math.cos(i)), a * Math.sin(u) * Math.sin(i)];
}

export const KINDS = [[/Tornado|Hurricane|Tropical|Thunder|Extreme Wind/, '#ff5a4e', 'Severe storm'], [/Red Flag|Fire/, '#ff8a3d', 'Fire weather'], [/Wind|Dust/, '#ffc861', 'High wind'], [/Winter|Snow|Blizzard|Ice|Cold|Freeze|Avalanche/, '#8ec5ff', 'Snow and ice'], [/Flood/, '#4ddbb0', 'Flood'], [/./, '#b9a9ff', 'Other']];
export const kind = what => KINDS.find(k => k[0].test(what));

const json = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(7000) }); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };
export let NOW = null;
/** What the globe shows. If a source doesn't answer, the copy that came with the page is used, with its own time. */
export async function load() {
  const file = n => json(new URL(`../data/earth/${n}`, import.meta.url));
  const [now, saved, shapes] = await Promise.all([json('/api/world').catch(() => ({})), file('saved.json'), file('areas.json')]);
  const W = {}; for (const k of ['alerts', 'heat', 'satellites']) W[k] = now[k]?.list ? now[k] : { ...saved[k], old: true };
  const areas = {}; for (const w of W.alerts.list) for (const a of w.areas) areas[a] ||= unpack(shapes, a);
  W.alerts = { ...W.alerts, list: W.alerts.list.filter(w => w.areas.some(a => areas[a].length)) }; // only what is on land
  W.areas = areas; W.risk = atRisk(SITES, W.alerts.list, areas); W.near = closest(SITES, W.heat.list);
  W.risk.sort((a, b) => b.warnings.length - a.warnings.length || a.site.id - b.site.id);
  return (NOW = W);
}
// The outlines are stored as steps of a hundredth of a degree, to keep the file small.
function unpack({ at, rings }, id) { return (rings[at[id]] || []).map(r => { let x = 0, y = 0; const out = []; for (let i = 0; i < r.length; i += 2) out.push([(x += r[i]) / 100, (y += r[i + 1]) / 100]); return out; }); }
