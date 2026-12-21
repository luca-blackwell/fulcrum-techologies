// Satellites, on real orbital mechanics.
//
// Each satellite is propagated from its orbital elements: Kepler's laws plus
// the J2 effect (Earth's equatorial bulge slowly turns every orbit; that is
// what keeps a sun-synchronous imager passing at the same local time each
// day). Positions go from the inertial frame to the rotating Earth through
// Greenwich sidereal time, then to azimuth and elevation as seen from the
// county. The fire is only spotted when a heat-sensing satellite is actually
// overhead: no pass, no detection.
//
// The satellites are fictional, the physics is not.

const MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3, WE = 7.2921159e-5;
const D2R = Math.PI / 180;
// Where the county is (used only internally to place the orbits).
export const SITE = { lat: 37.45, lon: -122.40 };
// Night of Dec 21 2026, 01:52 Pacific = 09:52 UTC. One playback second is 15 real seconds.
const EPOCH = Date.UTC(2026, 11, 21, 9, 52, 0);
export const realSec = t => t * 15;

function gmst(ms) {
  const jd = ms / 86400000 + 2440587.5, T = (jd - 2451545.0) / 36525;
  const g = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T;
  return ((g % 360) + 360) % 360 * D2R;
}

function siteEcef() {
  const la = SITE.lat * D2R, lo = SITE.lon * D2R;
  return [RE * Math.cos(la) * Math.cos(lo), RE * Math.cos(la) * Math.sin(lo), RE * Math.sin(la)];
}
const SITE_ECEF = siteEcef();

// Circular-orbit elements with J2 secular rates.
function rates(a, inc) {
  const n = Math.sqrt(MU / a ** 3), k = 1.5 * J2 * (RE / a) ** 2 * n;
  return { n, dRaan: -k * Math.cos(inc), dArg: k * (2 - 2.5 * Math.sin(inc) ** 2), dM: k * Math.sqrt(1) * (1 - 1.5 * Math.sin(inc) ** 2) };
}

function eci(s, sec) {
  const r = rates(s.a, s.inc);
  const u = s.u0 + (r.n + r.dArg + r.dM) * sec, O = s.raan0 + r.dRaan * sec;
  const cu = Math.cos(u), su = Math.sin(u), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(s.inc), si = Math.sin(s.inc);
  return [s.a * (cO * cu - sO * su * ci), s.a * (sO * cu + cO * su * ci), s.a * su * si];
}

function toEcef(p, ms) {
  const g = gmst(ms), c = Math.cos(g), s = Math.sin(g);
  return [c * p[0] + s * p[1], -s * p[0] + c * p[1], p[2]];
}

// Azimuth / elevation / range from the county, plus the point under the satellite.
export function look(s, t) {
  const sec = realSec(t), ms = EPOCH + sec * 1000;
  const e = toEcef(eci(s, sec), ms);
  const d = [e[0] - SITE_ECEF[0], e[1] - SITE_ECEF[1], e[2] - SITE_ECEF[2]];
  const la = SITE.lat * D2R, lo = SITE.lon * D2R;
  const E = -Math.sin(lo) * d[0] + Math.cos(lo) * d[1];
  const N = -Math.sin(la) * Math.cos(lo) * d[0] - Math.sin(la) * Math.sin(lo) * d[1] + Math.cos(la) * d[2];
  const U = Math.cos(la) * Math.cos(lo) * d[0] + Math.cos(la) * Math.sin(lo) * d[1] + Math.sin(la) * d[2];
  const rng = Math.hypot(E, N, U);
  const lat = Math.asin(e[2] / Math.hypot(...e)) / D2R, lon = Math.atan2(e[1], e[0]) / D2R;
  return { az: (Math.atan2(E, N) / D2R + 360) % 360, el: Math.asin(U / rng) / D2R, rng, lat, lon, alt: Math.hypot(...e) - RE };
}

// Local map km from lat/lon (equirectangular around the county).
export const toLocal = (lat, lon) => [(lon - SITE.lon) * 111.32 * Math.cos(SITE.lat * D2R), (lat - SITE.lat) * 110.57];

// Place a satellite so it passes (nearly) overhead at playback time tPass.
function tuned(name, alt, incDeg, tPass, offsetDeg, desc) {
  const a = RE + alt, inc = incDeg * D2R, sec = realSec(tPass), ms = EPOCH + sec * 1000;
  // The county's direction in the inertial frame at that moment.
  const g = gmst(ms), la = SITE.lat * D2R, lo = SITE.lon * D2R + g;
  const o = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  let u = Math.asin(o[2] / Math.sin(inc));
  if (desc) u = Math.PI - u;
  const raan = Math.atan2(o[1], o[0]) - Math.atan2(Math.sin(u) * Math.cos(inc), Math.cos(u)) + offsetDeg * D2R;
  const r = rates(a, inc);
  return { a, inc, raan0: raan - r.dRaan * sec, u0: u - (r.n + r.dArg + r.dM) * sec };
}

export const SATS = [
  { id: 'THERMA-2', name: 'Therma-2', role: 'Heat-sensing imager', pixel: 375, swathEl: 80, heat: true, alt: 828, incl: 98.7, ...tuned('THERMA-2', 828, 98.7, 80.8, 0.08, true) },
  { id: 'THERMA-1', name: 'Therma-1', role: 'Heat-sensing imager', pixel: 375, swathEl: 65, heat: true, alt: 830, incl: 98.7, ...tuned('THERMA-1', 830, 98.7, 80 + 50 * 60 / 15, -14, true) },
  { id: 'OPTIK-7', name: 'Optik-7', role: 'High-resolution camera (3 m)', pixel: 3, swathEl: 55, heat: false, alt: 520, incl: 97.4, ...tuned('OPTIK-7', 520, 97.4, 80 + 175 * 60 / 15, 3, false) },
];

// Rise, highest point and set of passes in a window (playback seconds), above minEl.
export function passes(s, t0, t1, minEl = 10) {
  const out = []; let cur = null;
  const step = 2; // 30 real seconds
  for (let t = t0; t <= t1; t += step) {
    const l = look(s, t);
    if (l.el >= minEl) {
      if (!cur) cur = { sat: s.id, rise: t, max: t, maxEl: l.el, maxAz: l.az, track: [] };
      if (l.el > cur.maxEl) { cur.max = t; cur.maxEl = l.el; cur.maxAz = l.az; }
      cur.track.push([l.az, l.el]);
    } else if (cur) { cur.set = t; out.push(cur); cur = null; }
  }
  if (cur) { cur.set = t1; out.push(cur); }
  return out;
}

// First moment after tFrom that a heat-sensing satellite is high enough to see the fire.
export function firstHeatPass(tFrom, tTo = 2000) {
  let best = null;
  for (const s of SATS.filter(x => x.heat)) {
    for (let t = tFrom; t <= tTo; t += 0.25) {
      const l = look(s, t);
      if (l.el >= s.swathEl) { if (!best || t < best.t) best = { t, sat: s, el: l.el }; break; }
    }
  }
  return best;
}
