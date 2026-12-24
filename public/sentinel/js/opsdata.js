// The data side of the operator features: pure functions of the simulation
// and a time, so the live demo and the printable report page share them.

import { SIM, SATPASS, inside, frameAt } from './engine.js';
import { DRONES, TEAMS, FENCE, SUSPECT_PLATE, place } from './world.js';
import { IGNITE_T, IGNITION, NONE } from './fire.js';
import { G, cellX, cellY, toCell } from './terrain.js';
import { SITE } from './sat.js';
import { evacRun, SHELTER } from './evac.js';
import { clock, dist } from './util.js';

export const realMin = dt => dt * 15 / 60; // 1 playback second = 15 seconds of the night
export const fmtDur = dt => { const m = realMin(dt); return m < 0.25 ? 'under 15 s' : m < 1 ? `${Math.round(m * 60)} s` : m < 90 ? `${m.toFixed(m < 10 ? 1 : 0)} min` : `${(m / 60).toFixed(1)} h`; };
export function trackName(tr, f) {
  if (tr.domain === 'air') return tr.id === f.lead ? 'Intruder drone' : f.lead ? 'Decoy drone' : 'Unknown drone';
  if (tr.domain === 'ground') return tr.tag ? 'SUV ' + tr.tag : 'Vehicle';
  return tr.tag || 'Boat';
}


// The fire's outer edge as one ordered ring (Moore-neighbour boundary tracing
// over burned cells), so exports get a clean polygon rather than loose points.
export function outline(arr, minute) {
  const burned = (i, j) => i >= 0 && j >= 0 && i < G && j < G && arr[j * G + i] <= minute;
  let [si, sj] = toCell(IGNITION[0], IGNITION[1]);
  if (!burned(si, sj)) return [];
  while (burned(si - 1, sj)) si--; // walk west from the ignition to the edge of the main burn
  const N = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const out = [];
  let ci = si, cj = sj, from = 0, second = null;
  for (let guard = 0; guard < G * 16; guard++) {
    let next = -1;
    for (let n = 1; n <= 8; n++) { const d = (from + n) % 8; if (burned(ci + N[d][0], cj + N[d][1])) { next = d; break; } }
    if (next < 0) break; // a single burned cell
    const ni = ci + N[next][0], nj = cj + N[next][1];
    if (ci === si && cj === sj && second && second[0] === ni && second[1] === nj) break;
    out.push([ci, cj]);
    if (!second) second = [ni, nj];
    from = (next + 4) % 8; // look again starting just after the cell we came from
    ci = ni; cj = nj;
  }
  return out.filter((_, k) => k % 2 === 0).map(([i, j]) => [cellX(i), cellY(j)]);
}

// ================= threat queue =================
const PLANT = place('plant').p;
const KNOWN_CTRL = '7F:2C:91'; // heard near the port three nights ago
// A small library of drone classes, matched on top speed, size on camera and radio band.
const MODELS = [
  { name: 'Small consumer quadcopter', mass: '0.9 kg class', band: '2.4 GHz', vmax: 21, payload: 'Camera only' },
  { name: 'Heavy-lift quadcopter', mass: '6 kg class', band: '2.4 / 5.8 GHz', vmax: 17, payload: 'Can carry 2 kg' },
  { name: 'Fixed-wing drone', mass: '3 kg class', band: '900 MHz', vmax: 30, payload: 'Long range camera' },
];
export function threats(f) {
  const out = [];
  for (const tr of f.tracks.filter(t => t.domain === 'air')) {
    const speed = Math.hypot(tr.v[0], tr.v[1]) * 1000 / 15; // m/s (1 playback s = 15 s)
    const d = dist(tr.p, PLANT);
    const to = [PLANT[0] - tr.p[0], PLANT[1] - tr.p[1]], tl = Math.hypot(...to) || 1;
    const closing = (tr.v[0] * to[0] + tr.v[1] * to[1]) / tl * 1000 / 15; // m/s toward the plant
    const r = [];
    let s = 0;
    if (inside(tr.p, FENCE)) { s += 35; r.push(['Inside the plant fence', 35]); }
    else if (d < 1.852) { s += 18; r.push(['Inside the 1 nautical mile no-fly zone', 18]); }
    const near = Math.round(Math.max(0, 1 - d / 6) * 15); if (near) { s += near; r.push([`${d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1) + ' km'} from the plant`, near]); }
    const cl = Math.round(Math.max(0, Math.min(1, closing / 12)) * 12); if (cl) { s += cl; r.push([`Heading for the plant at ${Math.round(closing)} m/s`, cl]); }
    const cf = Math.round(tr.conf * 15); s += cf; r.push([`${Math.round(tr.conf * 100)}% sure it's a drone`, cf]);
    if (tr.sig === KNOWN_CTRL) { s += 10; r.push(['Same remote control as the port sighting 3 nights ago', 10]); }
    const decoy = f.lead && tr.id !== f.lead;
    if (decoy && !inside(tr.p, FENCE)) { s -= 12; r.push(['Staying outside: probably a decoy', -12]); }
    const m = speed > 24 ? MODELS[2] : tr.alt > 110 ? MODELS[1] : MODELS[0];
    out.push({ tr, name: trackName(tr, f), score: Math.max(0, Math.min(100, s)), reasons: r, model: m, speed, alt: tr.alt, d, friendly: false });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

// ================= evacuation zones =================
export const ZONES = [
  { id: 'PH-1', name: 'Pine Hollow', c: place('pine').p, r: 0.9, people: 1860, homes: 712 },
  { id: 'PH-2', name: 'Pine Hollow East', c: [3.3, -3.25], r: 0.7, people: 410, homes: 158 },
  { id: 'RD-1', name: 'Ridge homes', c: [4.3, -2.2], r: 0.65, people: 260, homes: 97 },
  { id: 'SK-1', name: 'Skyline', c: [1.7, -1.0], r: 0.7, people: 540, homes: 205 },
  { id: 'VE-1', name: 'Valley East', c: place('valley').p, r: 1.0, people: 4380, homes: 1640 },
  { id: 'CA-1', name: 'Calder', c: place('town').p, r: 1.2, people: 11800, homes: 4420 },
];
let zoneArr = null, zoneMin = null;
function zoneFirst() {
  if (zoneArr === SIM.arr) return zoneMin;
  zoneArr = SIM.arr;
  zoneMin = ZONES.map(z => {
    let m = NONE;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = cellX(i), y = cellY(j);
      if (Math.hypot(x - z.c[0], y - z.c[1]) <= z.r) { const a = SIM.arr[j * G + i]; if (a < m) m = a; }
    }
    return m;
  });
  return zoneMin;
}
export const STATUS = { Clear: ['Clear', 'green'], Ready: ['Ready', 'blue'], Warning: ['Warning', 'amber'], Order: ['Order', 'red'] };
export function zoneStatus(t) {
  const first = zoneFirst();
  const known = t >= SATPASS.t, fmNow = SIM.fireMin(t);
  return ZONES.map((z, k) => {
    const left = first[k] === NONE ? Infinity : first[k] - Math.max(0, fmNow);
    let st = 'Clear';
    if (known) st = left <= 60 ? 'Order' : left <= 120 ? 'Warning' : left <= 240 ? 'Ready' : 'Clear';
    const sent = z.id === 'PH-1' && SIM.approved('P7', t);
    return { ...z, st, left, sent, first: first[k] };
  });
}

// ================= public alert =================
export function alertText() {
  const sp = evacRun('split');
  const en = `Calder County Sheriff: Evacuation ORDER for zone PH-1, Pine Hollow. A wildfire is moving toward homes. Leave now. Go west on Pine Hollow Road or north on Skyline Road. Shelters: ${SHELTER.west}, ${SHELTER.north}. Do not wait. calder.example/alert`;
  const es = `Sheriff del Condado de Calder: ORDEN de evacuación para la zona PH-1, Pine Hollow. Un incendio avanza hacia las casas. Salga ahora por Pine Hollow Road al oeste o Skyline Road al norte. Refugios: ${SHELTER.west}, ${SHELTER.north}. calder.example/alert`;
  return { en, es, people: 1860, clear: Math.round(sp.clearMin) };
}

// ================= response times =================
const firstEv = (pred) => { const e = SIM.events.find(pred); return e ? e.t : null; };
export function kpis() {
  const P = SIM.props, A = id => P[id] && P[id].status === 'approved' ? P[id].dt : null;
  const drone = {
    detect: firstEv(e => e.kind === 'track'),
    opened: firstEv(e => e.kind === 'fence'),
    suggested: P.P1 ? P.P1.at : null, approved: A('P1'),
    acted: firstEv(e => e.drone === 'D-2' && e.kind === 'drone'),
    pilot: firstEv(e => e.kind === 'pilot'), done: SIM.vStopped,
  };
  const fire = {
    start: IGNITE_T, detect: SATPASS.t, confirm: firstEv(e => e.kind === 'smoke'),
    suggested: P.P7 ? P.P7.at : null, approved: A('P7'), done: SIM.contained,
  };
  const mine = k => firstEv(e => e.case === 'SEN-1044' && e.kind === k);
  const person = { detect: SIM.alarmAt, climb: mine('climb'), face: mine('face'), held: SIM.heldAt, done: SIM.policeAt };
  return { drone, fire, person };
}

// ================= exports =================
const D2R = Math.PI / 180;
export const toLatLon = ([x, y]) => [+(SITE.lat + y / 110.57).toFixed(6), +(SITE.lon + x / (111.32 * Math.cos(SITE.lat * D2R))).toFixed(6)];
const lonlat = p => { const [la, lo] = toLatLon(p); return [lo, la]; };
const night = t => new Date(Date.UTC(2026, 11, 19, 9, 52, 0) + t * 15000); // 01:52 PST = 09:52 UTC
function entities(t) {
  const f = frameAt(t), out = [];
  for (const x of threats(f)) out.push({ id: x.tr.id, name: x.name, kind: 'drone', side: 'hostile', p: x.tr.p, alt: x.alt, props: { risk: x.score, type: x.model.name } });
  for (const d of f.drones) out.push({ id: d.id, name: `${d.id} ${DRONES.find(q => q.id === d.id).name}`, kind: 'drone', side: 'friend', p: d.p, alt: d.alt, props: { task: d.task, battery: Math.round(d.bat) } });
  for (const tm of f.teams) out.push({ id: tm.id, name: TEAMS.find(q => q.id === tm.id).name, kind: 'crew', side: 'friend', p: tm.p, alt: 0, props: { task: tm.task, radio: tm.comms ? tm.comms.label : '' } });
  if (f.person) out.push({ id: 'PERSON-1', name: 'Unknown person', kind: 'person', side: 'suspect', p: f.person.p, alt: 0, props: { status: f.person.held ? 'Stopped by guards' : 'Not on the staff list' } });
  if (f.vehicle) out.push({ id: 'VEH-' + SUSPECT_PLATE, name: 'SUV ' + SUSPECT_PLATE, kind: 'vehicle', side: 'suspect', p: f.vehicle.p, alt: 0, props: { plate: SUSPECT_PLATE } });
  return out;
}
function ring(pts) { const r = pts.map(lonlat); if (r.length) r.push(r[0]); return r; }
function firePolys(t) {
  if (t < SATPASS.t) return [];
  const m = SIM.fireMin(t);
  return [[0, 'Fire now'], [30, 'Forecast +30 min'], [60, 'Forecast +60 min']].map(([dm, name]) => ({ name, pts: outline(SIM.arr, m + dm) })).filter(x => x.pts.length > 2);
}
export function geojson(t) {
  const feats = entities(t).map(e => ({ type: 'Feature', id: e.id, geometry: { type: 'Point', coordinates: [...lonlat(e.p), e.alt] }, properties: { name: e.name, kind: e.kind, side: e.side, ...e.props } }));
  for (const fp of firePolys(t)) feats.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring(fp.pts)] }, properties: { name: fp.name, kind: 'fire' } });
  for (const z of zoneStatus(t)) feats.push({ type: 'Feature', id: z.id, geometry: { type: 'Polygon', coordinates: [ring(circlePts(z.c, z.r))] }, properties: { name: z.name, kind: 'zone', status: z.st, people: z.people, homes: z.homes } });
  return { type: 'FeatureCollection', name: `Sentinel · Calder County · ${clock(t, false)}`, features: feats };
}
const circlePts = (c, r, n = 48) => Array.from({ length: n }, (_, i) => [c[0] + Math.cos(i / n * 2 * Math.PI) * r, c[1] + Math.sin(i / n * 2 * Math.PI) * r]);
const x = s => String(s).replace(/[<>&"']/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch]));
export function kml(t) {
  const col = { hostile: 'ff4e5aff', friend: 'ffffc47c', suspect: 'ff47b5ff' };
  const pm = entities(t).map(e => `<Placemark><name>${x(e.name)}</name><Style><IconStyle><color>${col[e.side]}</color></IconStyle></Style><Point><altitudeMode>relativeToGround</altitudeMode><coordinates>${lonlat(e.p).join(',')},${e.alt}</coordinates></Point></Placemark>`);
  const poly = (name, pts, color) => `<Placemark><name>${x(name)}</name><Style><LineStyle><color>${color}</color><width>2</width></LineStyle><PolyStyle><color>33${color.slice(2)}</color></PolyStyle></Style><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring(pts).map(c => c.join(',')).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  const fires = firePolys(t).map(fp => poly(fp.name, fp.pts, 'ff2a6aff'));
  const zones = zoneStatus(t).map(z => poly(`${z.id} ${z.name} · ${z.st}`, circlePts(z.c, z.r), { Clear: 'ffa0e05f', Ready: 'ffffc47c', Warning: 'ff47b5ff', Order: 'ff4e5aff' }[z.st]));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Sentinel · Calder County · ${clock(t, false)}</name>\n${[...pm, ...fires, ...zones].join('\n')}\n</Document></kml>\n`;
}
export function cot(t) {
  const now = night(t), iso = d => d.toISOString().replace(/\.\d+Z$/, 'Z'), stale = new Date(now.getTime() + 120000);
  const type = e => e.side === 'hostile' ? 'a-h-A-M-F-Q' : e.side === 'suspect' ? 'a-s-G-E-V-C' : e.kind === 'drone' ? 'a-f-A-M-F-Q' : 'a-f-G-U-C';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Cursor on Target events, one per entity, as TAK reads them. Made-up data. -->\n<events>\n` + entities(t).map(e => {
    const [la, lo] = toLatLon(e.p);
    return `<event version="2.0" uid="SENTINEL-${x(e.id)}" type="${type(e)}" time="${iso(now)}" start="${iso(now)}" stale="${iso(stale)}" how="m-f"><point lat="${la}" lon="${lo}" hae="${e.alt}" ce="${e.kind === 'drone' && e.side === 'hostile' ? 25 : 10}" le="15"/><detail><contact callsign="${x(e.name)}"/><remarks>${x(Object.entries(e.props).map(([k, v]) => k + ': ' + v).join('; '))}</remarks></detail></event>`;
  }).join('\n') + '\n</events>\n';
}
export function capXml(t0) {
  const p7 = SIM.props.P7, t = p7 && p7.dt ? p7.dt : t0, a = alertText(), now = night(t);
  const iso = d => d.toISOString().replace(/\.\d+Z$/, '-00:00').replace('Z', '-00:00');
  const z = ZONES[0], poly = circlePts(z.c, z.r, 24).concat([circlePts(z.c, z.r, 24)[0]]).map(p => toLatLon(p).join(',')).join(' ');
  const info = (lang, ev, head, text) => `  <info>\n    <language>${lang}</language>\n    <category>Fire</category>\n    <event>${ev}</event>\n    <responseType>Evacuate</responseType>\n    <urgency>Immediate</urgency>\n    <severity>Extreme</severity>\n    <certainty>Observed</certainty>\n    <senderName>Calder County Sheriff (made-up)</senderName>\n    <headline>${x(head)}</headline>\n    <description>${x(text)}</description>\n    <instruction>Leave now. West on Pine Hollow Road or north on Skyline Road.</instruction>\n    <area>\n      <areaDesc>Zone PH-1, Pine Hollow</areaDesc>\n      <polygon>${poly}</polygon>\n    </area>\n  </info>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Demo only: a made-up county. Nothing is sent. -->\n<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">\n  <identifier>CALDER-SEN-1043-PH-1</identifier>\n  <sender>sentinel@calder.example</sender>\n  <sent>${iso(now)}</sent>\n  <status>Exercise</status>\n  <msgType>Alert</msgType>\n  <scope>Public</scope>\n${info('en-US', 'Evacuation Immediate', 'Evacuation order: Pine Hollow (PH-1)', a.en)}\n${info('es-US', 'Evacuación inmediata', 'Orden de evacuación: Pine Hollow (PH-1)', a.es)}\n</alert>\n`;
}
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

