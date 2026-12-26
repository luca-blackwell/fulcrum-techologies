// How each part works. One card per idea: a live picture of the signal, tonight's
// numbers, a piece of the code, and how it is built and trained. The story
// shows them one by one next to the map; the page "How it works" shows them all.

import { frameAt, SIM } from './engine.js';
import * as P from './physics.js';
import * as H from './helpers.js';
import * as Faces from './faces.js';
import { drawFeed } from './feeds.js';
import { Fusion } from './fusion.js';
import { solve } from './tdoa.js';
import { behavior, personAt, WALKS, ALARM } from './intruder.js';
import { rothermel, atFlame, stretch, speedToward, perimeter, IGNITE_T, IGNITION, WIND, MOISTURE } from './fire.js';
import { members, accumulate, runEnsemble, pineArrival } from './ensemble.js';
import { hAt, SIZE, G as CELLS } from './terrain.js';
import { SITE } from './sat.js';
import * as Wind from './windread.js';
import * as Flicker from './flicker.js';
import * as Sky from './sky.js';
import { conv, dense } from './nn.js';
import * as Vision from './vision.js';
import { finder, namer, attend } from './eye.js';
import { traffic, inOrder, backwards, DIES } from './bus.js';
import * as Dop from './doppler.js';
import * as Px from './pixels.js';
import * as Watch from './watch.js';
import * as Geo from './geo.js';
import * as Fix from './correct.js';
import * as Plan from './survey.js';
import { fly, Where, Hold } from './hover.js';
import { chase, Motor, LATE } from './follow.js';
import * as Tree from './merkle.js';
import { route, clearance, signalLeft, MHZ } from './net.js';
import { DEVICES, DRONES, FENCE, place } from './world.js';
import { warnings, hotSpots } from './read.js';
import * as Live from './live.js';
import { SITES } from './sites.js';
import { fall } from './globe.js';
import * as Yard from './drone.js';
import * as Air from './flightview.js';
import { linesAtRisk, closestCrews } from './outcome.js';
import { GRID } from './world.js';
import { DEEP } from '../how-its-built/deep.js';
import { clock, dist, esc, sha256 } from './util.js';

export const W = 440, HH = 236;
const BLUE = '#7cc4ff', RED = '#ff5a4e', AMBER = '#ffb547', GREEN = '#4ec98a', PINK = '#ff7ad9', DIM = 'rgba(255,255,255,.14)', GRAY = '#9aa3ad', INK = '#eef1f4';

// ---------- drawing ----------
let g = null;
const text = (s, x, y, color = GRAY, size = 11, align = 'left', bold = false) => { g.fillStyle = color; g.font = `${bold ? 600 : 400} ${size}px Inter, sans-serif`; g.textAlign = align; g.fillText(s, x, y); };
const line = (pts, color, w = 1.5, dash = []) => { g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); g.setLineDash([]); };
const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const rect = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
const n0 = v => Math.round(v).toLocaleString('en-US');
const once = f => { let v; return () => (v === undefined ? (v = f()) : v); };
// Remembers the last answer while the question stays the same.
const keep = f => { let k, v; return (...a) => { const q = a.join(); if (q !== k) { k = q; v = f(...a); } return v; }; };
// Tonight's numbers, under the picture.
const facts = o => Object.entries(o).map(([k, v]) => `<span><b>${v}</b>${k}</span>`).join('');

// ---------- the code on screen ----------
// The source of a function that runs here, or the lines between two patterns.
function source(fn, from, to) {
  let L = fn.toString().split('\n');
  if (from) { const a = L.findIndex(l => from.test(l)); L = L.slice(a, to ? a + L.slice(a).findIndex(l => to.test(l)) + 1 : a + 1); }
  if (L.length < 2) return L[0];
  const pad = Math.min(...L.slice(from ? 0 : 1).filter(l => l.trim()).map(l => l.match(/^ */)[0].length));
  return L.map(l => (l.startsWith(' '.repeat(pad)) ? l.slice(pad) : l)).join('\n');
}
// A whole function, as it is written in the file.
export const plain = fn => source(fn);
export const paintCode = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(\/\/[^\n]*)|('[^'\n]*'|`[^`]*`)|\b(const|let|return|for|if|else|of|function|async|await|continue|new|while)\b|\b(\d[\d.e-]*)\b/g,
  (m, c, q, k, d) => (c ? `<i class="c">${m}</i>` : q ? `<i class="s">${m}</i>` : k ? `<i class="k">${m}</i>` : d ? `<i class="n">${m}</i>` : m));

// ---------- shared answers ----------
const RADAR = DEVICES.find(d => d.id === 'RDR-1').p;
const heard = keep(t => { const o = frameAt(t).swarm.map(q => ({ meters: dist(q.p, RADAR) * 1000, size: 0.03 })); return { o, ...P.distances(P.echo(o, t)) }; });
const FIRE = once(() => { const M = rothermel(MOISTURE), mph = atFlame(WIND.mph); return { M, mph, push: M.wind(mph), ecc: stretch(mph) }; });
let ens = null, runs = 0;
const ORDER = () => SIM.fireMin(SIM.props.P7.dt);
// The wind: what the stuck mast says, what the network reads from the fire five
// minutes after it starts, and what the AI's fix makes of the two.
export const MAST = Wind.arrow(WIND.from, 2), LOOK = 5;
export const wind = once(() => {
  const seen = Wind.seenFire(SIM.arr, IGNITION, LOOK), fire = Wind.readWind(seen), use = Wind.windAfter(MAST, fire);
  return { seen, fire, use, from: Wind.from(use), mph: Wind.speed(use) };
});
const tests = [once(() => Wind.testFix(Wind.windBefore)), once(() => Wind.testFix(Wind.windAfter))];
export function forecast() { const w = wind(); return runEnsemble(k => { runs = k; }, { from: w.from, mph: w.mph }, ORDER(), Fix.edgeCells(SIM.arr)).then(e => { ens = e; return e; }); }
// Four things the radar stares at, and what the network says about each.
const ECHOES = once(() => [['drone', 14, 5], ['bird', 14, 11], ['drone', -8, 18], ['bird', -8, 13]].map(([kind, loud, seed]) => { const pic = Flicker.picture(Flicker.stare(kind, loud, seed)); return { kind, loud, pic, says: Flicker.tell(pic) }; }));
const bitmap = (list, w, h, paint) => { const c = canvas(); c.width = w; c.height = h; const x = c.getContext('2d'), d = x.createImageData(w, h); for (let i = 0; i < w * h; i++) { const [R, G, B] = paint(list[i], i); d.data.set([R, G, B, 255], i * 4); } x.putImageData(d, 0, 0); return c; };
const picture = (c, x, y, w, h) => { g.imageSmoothingEnabled = false; g.drawImage(c, x, y, w, h); g.imageSmoothingEnabled = true; };
const heatColor = v => { const q = Math.max(0, Math.min(1, v)); return [Math.min(255, q * 3 * 255), Math.max(0, Math.min(255, (q - 0.33) * 2.4 * 255)), Math.max(18, (q - 0.75) * 4 * 255)]; };
export const roads = once(() => {
  const t = SIM.props.P6.at, e = frameAt(t).teams.find(x => x.id === 'E41'), pine = place('pine').p, now = SIM.fireMin(t), kmPerMin = 0.25 / 0.25;
  const a = route(e.p, pine), b = route(e.p, pine, { fire: { arr: SIM.arr, nowMin: now, speed: 0.25, minPerSec: 0.25 } });
  return [a, b].map((r, i) => ({ name: i ? 'Skyline Road' : 'Pine Hollow Road', km: r.len, lead: P.headStart(r.pts, SIM.arr, now, kmPerMin), pts: r.pts }));
});
const NETS = once(() => [
  ['Sky', 'drones, birds, planes in thermal video', RED, '3 at once'], ['Smoke', 'young smoke from a tower', AMBER, '15 pieces'], ['Face', 'staff, or not staff', PINK, '256 numbers'],
  ['Wind', 'read from the shape of the fire', GREEN, 'every new picture'], ['Satellite', 'a new fire, or a false flash', AMBER, 'every 5 minutes'], ['Radar', 'drone, bird or nothing', BLUE, 'the blade flicker'],
]);
const canvas = () => { const c = document.createElement('canvas'); c.getContext('2d', { willReadFrequently: true }); return c; };
const gray = c => { const { data, width: w, height: h } = c.getContext('2d').getImageData(0, 0, c.width, c.height), a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = data[i * 4]; return { a, w, h }; };
const shoot = (c, id, t, o = {}) => { const f = frameAt(Math.round(t * 4) / 4); drawFeed(c, id, t, f, { fireMin: f.fm, arr: SIM.arr, plain: true, ...o }); return c; };
const smoke = (() => {
  let now, before;
  return keep(min => {
    if (!now) { now = canvas(); const old = shoot(canvas(), 'C-12', 60, { close: true }), p = gray(old); before = H.blocks(p.a, p.w, p.h); }
    shoot(now, 'C-12', IGNITE_T + min * 4, { close: true, fireMin: min });
    const p = gray(now), r = H.findSmoke(H.blocks(p.a, p.w, p.h), before);
    return { now, ...r };
  });
})();
const grain = (() => {
  // Twelve real pictures teach it the still part. What changes after that is grain.
  let avg = null; const q = t => { const p = gray(shoot(canvas(), 'C-1', t)); return H.grainOf(p.a, p.w, p.h); };
  return once(() => {
    for (let i = 0; i < 12; i++) { const v = q(5 + i * 0.013); avg = avg ? avg.map((a, k) => a + v[k] / 12) : v.map(a => a / 12); }
    const pics = Array.from({ length: 16 }, (_, i) => q(5.3 + i * 0.013).map((v, k) => v - avg[k]));
    return { a: pics[14], b: pics[15], live: H.sameGrain(pics[14], pics[15]), copy: H.sameGrain(pics[3], pics[3]) };
  });
})();
const weak = once(() => { const now = H.weakest(), best = H.bestNewCamera(); return { now, best, after: H.weakest([best.cam]) }; });
const chain = { rows: [], good: [], bad: [], at: -1 };
export async function sealTonight(t) {
  const L = SIM.evidence.filter(e => e.case === 'SEN-1044' && e.t <= t);
  if (chain.at === L.length || !L.length) return; chain.at = L.length;
  chain.rows = L.map(e => `${clock(e.t)} ${e.title}`);
  chain.good = await P.seal(chain.rows);
  chain.bad = await P.seal(chain.rows.map((r, i) => (i === 1 ? r.replace('fence', 'gate') : r)));
}

// Twenty seconds of messages, as they arrive and put back in order.
const BUS = once(() => { const all = traffic(), r = inOrder(all); return { all, wrong: backwards(all), left: backwards(r.out), ...r }; });
const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
// One burst at 01:55:45, with the three drones and the coast behind them.
const BURST = once(() => {
  const at = t => frameAt(t).swarm.map(q => dist(q.p, RADAR) * 1000), a = at(15), b = at(15.5), face = 270;
  const things = frameAt(15).swarm.map((q, i) => ({ meters: a[i], speed: (b[i] - a[i]) / 7.5, side: ((Math.atan2(q.p[0] - RADAR[0], q.p[1] - RADAR[1]) * 180 / Math.PI + 360) % 360 - face) * Math.PI / 180, loud: 0.13 }));
  things.push({ meters: 420, speed: 0, side: 0.3, loud: 2.5 });
  const { P: power } = Dop.distanceSpeed(Dop.burst(things)), hits = Dop.cfar(power), turn = Dop.directions(things, hits);
  const pic = bitmap(Array.from({ length: 512 * 64 }, (_, i) => { const r = i % 512, m = (31 - (i / 512 | 0) + 128) % 128; return Math.log10(power[r * 128 + m]); }), 512, 64, v => heatColor((v - 4.1) / 3.4));
  return { pic, hits: hits.map((h, i) => ({ ...Dop.read(h), side: turn[i] * 180 / Math.PI })) };
});
const NIGHT = once(() => {
  const { A, B } = Px.night(), found = [];
  for (let y = 0; y < Px.SIDE; y++) for (let x = 0; x < Px.SIDE; x++) { const r = Px.fireTest(A, B, x, y); if (r.fire) found.push({ x, y, ...r }); }
  const f = Px.FIRES[0], k = f.y * Px.SIDE + f.x;
  return { A, B, found, pic: bitmap(A, Px.SIDE, Px.SIDE, v => heatColor(0.06 + (v - 256) / 88)), size: Px.sizeUp(A[k], B[k], Px.groundAt(B, f.x, f.y)) };
});
const EVIDENCE = once(() => Watch.places(RIDGE.seen));
// Where the smoke stands: the camera's line and the satellite's square together.
const SPOT = once(() => {
  const d = DEVICES.find(q => q.id === 'C-12'), r = smoke(4), low = Math.max(...r.cells.map(c => c / H.GX | 0)), row = r.cells.filter(c => (c / H.GX | 0) === low).map(c => c % H.GX);
  const px = (Math.min(...row) + 0.5) / H.GX * 640, py = (low + 1) / H.GY * 360, look = Geo.direction({ az: 150, fov: 22, pitch: -2.6, w: 640, h: 360 }, px, py);
  const pixel = 0.375, sat = IGNITION.map(v => (Math.floor(v / pixel) + 0.5) * pixel), spread = pixel / Math.sqrt(12), hit = Geo.pin(d.p, look.az, 0.1, sat, spread);
  return { d, px, py, look, sat, spread, ...hit, ...Geo.hidden(d.p, hAt(...d.p) + d.agl, look.az, hit.km), off: dist(hit.p, IGNITION) * 1000, satOff: dist(sat, IGNITION) * 1000 };
});
// The forecast, before and after the drone has seen the edge.
const FIXED = () => {
  if (!ens) return null; if (ens.fixed) return ens.fixed;
  const cells = Fix.edgeCells(SIM.arr), w = Fix.weigh(ens.said, cells.map(c => SIM.arr[c])), mins = ens.pine.map(p => p.min), Q = v => [0.1, 0.5, 0.9].map(q => Fix.quantile(mins, v, q));
  return (ens.fixed = { w, mins, before: [ens.p10, ens.p50, ens.p90], after: Q(w), alive: Fix.alive(w), real: pineArrival(SIM.arr) });
};
const HOME = DRONES.find(d => d.id === 'D-3').dock;
const FLIGHT = once(() => {
  const edge = Plan.outline(perimeter(SIM.arr, Fix.SEEN_AT)), to = (WIND.from + 180) * Math.PI / 180, wind = [Math.sin(to), Math.cos(to)].map(v => v * WIND.mph * 0.447);
  const all = Array.from({ length: 18 }, (_, k) => k * Math.PI / 18).map(a => { const p = Plan.sweep(edge, a); return { p, min: Plan.flightTime(p, wind, 6) / 60 }; }), lines = all.sort((a, b) => a.min - b.min)[0];
  const loop = Plan.around(edge, HOME), go = (Plan.legTime(HOME, loop[0], wind) + Plan.legTime(loop[0], HOME, wind)) / 60;
  const latLon = p => [SITE.lat + p[1] / 111.32, SITE.lon + p[0] / (111.32 * Math.cos(SITE.lat * Math.PI / 180))];
  return { edge, lines, loop, min: Plan.flightTime(loop, wind) / 60, go, plan: Plan.mission(loop, latLon) };
});
const GPS = [once(() => fly(0)), once(() => fly(40))], CHASE = [once(() => chase(false)), once(() => chase(true))];
// One entry of tonight's log, proven with a few fingerprints.
const TREE = { n: 0 };
async function plantTree() {
  if (TREE.n) return; TREE.n = -1;
  const L = [...SIM.events, ...SIM.msgs, ...SIM.evidence].sort((a, b) => a.t - b.t).map(e => `${clock(e.t)} ${e.text || e.title || ''}`), i = Math.max(0, L.findIndex(l => l.includes('Switch TS-4 closed')));
  const root = await Tree.root(L), steps = await Tree.proof(i, L);
  Object.assign(TREE, { n: L.length, i, text: L[i], root, steps, ok: await Tree.check(L[i], steps, root), bad: await Tree.check(L[i].replace('closed', 'opened'), steps, root) });
}

// The trained networks. Nothing can be checked before they are here.
export const loadAI = () => Promise.all([Wind.loadWind(), Flicker.loadFlicker(), Sky.loadSky()]);

// Works out the slow answers one at a time while nobody is waiting for them.
export function warmUp() {
  const L = [BUS, roads, BURST, ECHOES, NIGHT, wind, ...tests, grain, weak, () => CARDS.sound.data(), () => smoke(4), SPOT, FLIGHT, ...GPS, ...CHASE, plantTree];
  const next = () => { const f = L.shift(); if (!f) { HEAT.start(); RIDGE.start(); FACES.start(); return; } f(); setTimeout(next, 60); };
  setTimeout(next, 400);
}

// The ridge camera's eight pictures, and the faces: three on staff, the stranger, the photo at the door.
const RIDGE = Vision.tower('tower', 8), RIDGE_LINE = 0.5, FACES = Vision.faces('people', Faces.PEOPLE, 0.76);
// A computer-made face, turned a little to both sides (tools/sentinel-models/face/turn.py), and points on it with their depth.
const HEAD = Vision.sheet('head', 352, 352, 9, 91); let TURN = null; fetch(new URL('../data/head.json', import.meta.url)).then(r => r.json()).then(j => { TURN = j; }).catch(() => {});
const EDGES = once(() => Array.from({ length: 8 }, (_, k) => { const v = Array.from(FACES.yard.edges[k]), hi = Math.max(...v, 0.01); return bitmap(v, 56, 56, q => [q / hi * 124, q / hi * 196, 24 + q / hi * 231]); }));
// The thermal clip: 48 pictures, 4.8 seconds of real video.
const HEAT = Vision.clip('thermal', 48), KIND = [RED, BLUE, GREEN, PINK], VID = 236 / 256;
const at = now => 2 + Math.floor(now / 140) % (HEAT.count - 2);
// The newest picture the network has answered, or the last one before it.
const read = now => { HEAT.start(); let i = at(now); while (i > 2 && !HEAT.seen[i]) i--; return { i, r: HEAT.seen[i] }; };
const video = i => { rect(0, 0, W, HH, '#0b0d11'); HEAT.sheet.draw(g, i, 0, 0, 320 * VID, HH); if (!HEAT.seen[2]) text('the network is loading', 12, HH - 12, INK, 11.5); };
const box = (d, c, label) => { const x = d.x * VID, y = d.y * VID, w = Math.max(16, d.w * VID), h = Math.max(14, d.h * VID); g.strokeStyle = c; g.lineWidth = 1.6; g.strokeRect(x - w / 2, y - h / 2, w, h); if (label) text(label, x > 230 ? x - w / 2 - 5 : x + w / 2 + 5, y + 4, c, 11.5, x > 230 ? 'right' : 'left', true); };

// The real thermal video, for the big picture beside the map: the frame and what the network found.
/** What the networks answered, to save it (tools/sentinel-models/answers.mjs). */
export const answers = async () => { HEAT.start(); RIDGE.start(); FACES.start(); while (!HEAT.done || !RIDGE.done || !FACES.yard) await new Promise(r => setTimeout(r, 200)); return { heat: HEAT.seen, ridge: RIDGE.seen, yard: FACES.yard }; };
export const thermal = now => ({ ...read(now), sheet: HEAT.sheet });

// ---------- live data ----------
const ago = at => { const m = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
// The area to show on the card: one of ours that is inside a warning, or else the nearest one.
const AREA = once(() => {
  const N = Live.NOW, r = N.risk[0], site = r ? r.site : SITES[0], all = (r ? r.warnings[0] : N.alerts.list[0])?.areas.flatMap(a => N.areas[a]) || [], ring = all.find(q => Live.inside(site.lat, site.lon, q)) || [...all].sort((a, b) => b.length - a.length)[0] || [];
  return { site, ring, what: r?.warnings[0].what, in: !!r && Live.inside(site.lat, site.lon, ring) };
});
const NEAREST = once(() => SITES.map(s => ({ s, ...Live.closest([s], Live.NOW.heat.list) })).sort((a, b) => a.miles - b.miles).slice(0, 6));

// ---------- the flight ----------
const flightAt = t => Yard.at(Air.prepare(), t);
// The forecast minute the outcome is worked out for: right after the drone has corrected it.
export const OUTCOME = once(() => { const f = frameAt(121), list = linesAtRisk(GRID.lines, SIM.arr, f.fm); return { minute: f.fm, list, crews: closestCrews(f.teams.filter(t => t.id[0] === 'E'), list[0].at) }; });

// ---------- the cards ----------
export const CARDS = {
  feeds: {
    title: 'Live data, from public sources', span: [0, 1], file: 'read.js',
    say: 'Every few minutes our server asks the National Weather Service, NASA and CelesTrak what is new, and keeps only what matters for the map. If one of them does not answer, the last good copy stays, with its time.',
    draw({ now }) {
      const N = Live.NOW; if (!N) return text('asking for the newest data', 14, 28, INK, 12);
      const rows = [['Storm warnings', 'National Weather Service', N.alerts, BLUE], ['Heat seen from space', 'NASA, the last 24 hours', N.heat, AMBER], ['Satellites that look for fires', 'CelesTrak', N.satellites, '#ffd98a'], ['The clouds', 'NOAA and NASA, the newest picture', null, INK]];
      rows.forEach(([a, b, d, c], i) => {
        const y = 14 + i * 54; rect(14, y, W - 28, 46, 'rgba(255,255,255,.045)'); rect(14, y, 3, 46, c); text(a, 28, y + 20, INK, 12.5, 'left', true); text(b, 28, y + 36, GRAY, 10.5);
        if (d) { text(n0(d.list.length), W - 26, y + 20, INK, 14, 'right', true); text(d.old ? `saved ${ago(d.at)}` : ago(d.at), W - 26, y + 36, d.old ? AMBER : GREEN, 10.5, 'right'); }
        const k = (now / 2600 + i * 0.27) % 1; dot(250 + k * 90, y + 23, 2.4, `rgba(124,196,255,${Math.sin(k * Math.PI) * 0.9})`); line([[250, y + 23], [340, y + 23]], DIM, 1);
      });
    },
    live: () => (Live.NOW ? facts({ 'storm warnings on land': n0(Live.NOW.alerts.list.length), 'hot spots seen from space': n0(Live.NOW.heat.list.length), 'sites watched': SITES.length }) : ''),
    code: () => `${source(warnings)}\n\n${source(hotSpots)}`,
    real: 'A hot spot is anything a satellite sees as much warmer than the ground around it: a wildfire, a farmer burning a field, or a steel works.',
  },

  warn: {
    title: 'Is this site inside the warning?', span: [0, 1], file: 'live.js',
    say: 'A storm warning is an outline on the map. To know if a site is inside, draw a line from it to the east and count how often the line crosses the outline. An odd number means inside.',
    draw({ u }) {
      if (!Live.NOW) return; const { site, ring, what } = AREA(), xs = ring.map(p => p[0]).concat(site.lon), ys = ring.map(p => p[1]).concat(site.lat), kx = Math.cos(site.lat * Math.PI / 180);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min(390 / Math.max(0.1, (x1 - x0) * kx), 176 / Math.max(0.1, y1 - y0)), X = v => W / 2 + (v - (x0 + x1) / 2) * kx * k, Y = v => 106 - (v - (y0 + y1) / 2) * k;
      const c = what ? Live.kind(what)[1] : BLUE; g.beginPath(); ring.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.globalAlpha = 0.2; g.fillStyle = c; g.fill(); g.globalAlpha = 1; g.strokeStyle = c; g.lineWidth = 1.6; g.stroke();
      const cuts = []; ring.forEach(([ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; if (ay > site.lat !== by > site.lat) { const x = (bx - ax) * (site.lat - ay) / (by - ay) + ax; if (x > site.lon) cuts.push(x); } }); cuts.sort((a, b) => a - b);
      const to = X(site.lon) + (W - 8 - X(site.lon)) * Math.min(1, u * 1.7); line([[X(site.lon), Y(site.lat)], [to, Y(site.lat)]], INK, 1.4, [5, 4]); const n = cuts.filter(q => X(q) < to); n.forEach((q, i) => { dot(X(q), Y(site.lat), 4.5, AMBER); text(`${i + 1}`, X(q) + 3, Y(site.lat) - 9, AMBER, 11.5, 'left', true); });
      dot(X(site.lon), Y(site.lat), 5.5, INK); text(site.name, X(site.lon) - 10, Y(site.lat) - 10, INK, 12, 'right', true);
      text(u > 0.55 ? `${cuts.length} crossing${cuts.length === 1 ? '' : 's'}: ${cuts.length % 2 ? 'inside' : 'outside'}` : 'counting the crossings', 14, 226, u > 0.55 && cuts.length % 2 ? AMBER : INK, 12.5, 'left', true); if (what) text(what, W - 14, 226, c, 12, 'right', true);
    },
    live: () => (Live.NOW ? facts({ 'sites inside a warning now': `${Live.NOW.risk.length} of ${SITES.length}`, 'checks in this round': n0(Live.NOW.alerts.list.reduce((n, w) => n + w.areas.length, 0) * SITES.length), 'warnings that reach you': Live.NOW.risk.reduce((n, r) => n + r.warnings.length, 0) }) : ''),
    code: () => `${source(Live.inside)}\n\n${source(Live.atRisk)}`,
    real: 'The outlines are the official areas of the National Weather Service, drawn a little simpler so the page loads fast.',
  },

  near: {
    title: 'How far is the closest hot spot?', span: [0, 1], file: 'live.js',
    say: 'The Earth is round, so the shortest way between two places is a curve. This works out its length for every site and every hot spot, and keeps the shortest.',
    draw({ u }) {
      if (!Live.NOW || !NEAREST().length) return; const L = NEAREST(), top = L.at(-1).miles;
      L.forEach((r, i) => { const y = 16 + i * 35, k = Math.min(1, Math.max(0, u * 3 - i * 0.18)); text(r.s.name, 14, y + 13, i ? GRAY : INK, 12, 'left', !i); rect(130, y + 3, 218, 13, 'rgba(255,255,255,.06)'); rect(130, y + 3, Math.max(2, 218 * r.miles / top * k), 13, i ? 'rgba(255,181,71,.45)' : AMBER); text(`${r.miles < 10 ? r.miles.toFixed(1) : n0(r.miles)} mi`, W - 14, y + 14, i ? GRAY : INK, 12.5, 'right', true); });
      text('the six sites with a hot spot closest by', 14, 228, GRAY, 10.5);
    },
    live() { const N = Live.NOW; return N?.near ? facts({ [`from ${N.near.site.name}`]: `${N.near.miles < 10 ? N.near.miles.toFixed(1) : n0(N.near.miles)} mi`, 'distances worked out': n0(N.heat.list.length * SITES.length), 'data from': ago(N.heat.at) }) : ''; },
    code: () => `${source(Live.miles)}\n\n${source(Live.closest)}`,
    real: 'A satellite passes a few times a day. A full system adds NOAA\'s weather satellites, which look every five minutes but see less detail.',
  },

  dive: {
    title: 'From space to the ground, in one move', span: [0, 1], file: 'globe.js',
    say: 'Going down at a steady speed feels wrong: slow at the top and far too fast at the end. So the height shrinks by the same share every moment.',
    draw({ u }) {
      const X = k => 44 + k * 380, Y = m => 200 - (Math.log(m) - Math.log(8)) / (Math.log(3000) - Math.log(8)) * 172;
      for (const m of [10, 100, 1000]) { line([[44, Y(m)], [424, Y(m)]], DIM, 1); text(n0(m), 38, Y(m) + 4, GRAY, 10.5, 'right'); } text('miles up', 14, 14, GRAY, 10.5);
      line(Array.from({ length: 80 }, (_, i) => [X(i / 79), Y(fall(2600, 10, i / 79))]), DIM, 2); line(Array.from({ length: 80 }, (_, i) => [X(i / 79 * u), Y(fall(2600, 10, i / 79 * u))]), BLUE, 2.5); dot(X(u), Y(fall(2600, 10, u)), 6, INK);
      [['the globe', 0.1], ['photos from space', 0.42], ['a 3D map of the site', 0.8]].forEach(([s, k]) => text(s, X(k), 224, u > k - 0.1 ? INK : GRAY, 11, 'center'));
    },
    live: ({ u }) => facts({ 'miles above the ground': n0(fall(2600, 10, u)), 'pictures, each one sharper': 5, 'points in the 3D map': '262,144' }),
    code: () => source(fall),
    real: 'The pictures are from NASA and the US Geological Survey, the heights of the hills from public elevation data.',
  },

  scan: {
    title: 'A laser that builds the map', span: [6, 20], file: 'drone.js', flight: true,
    say: 'The drone sends out thousands of short pulses of light and times how long each one takes to come back. That gives the distance to whatever it hit: a wall, a tree, a wire.',
    draw({ t }) {
      const s = flightAt(t), k = 4.6, X = p => W / 2 + (p[0] - s.p[0]) * k, Y = p => HH / 2 - (p[1] - s.p[1]) * k, r = Yard.rng(Math.floor(t * 5) + 3);
      for (const m of [10, 20]) { g.strokeStyle = DIM; g.lineWidth = 1; g.beginPath(); g.arc(W / 2, HH / 2, m * k, 0, 7); g.stroke(); text(`${n0(m * 3.28)} ft`, W / 2 + 4, HH / 2 - m * k + 12, GRAY, 10); }
      for (let i = 0; i < 150; i++) { const a = i / 150 * 6.283, d = [Math.cos(a) * 0.985, Math.sin(a) * 0.985, -0.17], q = Yard.pulse(s.p, d, r, s.person), far = q.what ? q.far : 28, e = [s.p[0] + d[0] * far, s.p[1] + d[1] * far], c = { ground: 'rgba(255,255,255,.28)', person: GREEN, tree: '#7fd36b', wire: RED, post: AMBER }[q.what] || BLUE; line([[W / 2, HH / 2], [X(e), Y(e)]], 'rgba(124,196,255,.10)', 1); if (q.what) dot(X(e), Y(e), q.what === 'person' ? 4 : 2.2, c); }
      dot(W / 2, HH / 2, 5, INK); text('seen from above', 14, 226, GRAY, 10.5); [['wall', BLUE], ['tree', '#7fd36b'], ['pole', AMBER], ['person', GREEN]].forEach(([n, c], i) => { dot(222 + i * 56, 222, 3.5, c); text(n, 229 + i * 56, 226, GRAY, 10.5); });
    },
    live({ t }) { const m = Air.moment(t); return facts({ 'points in the map so far': n0(m.points), 'time for the light to come back': `${n0(m.dist * 2 / 0.2998)} ns`, 'closest thing around it': `${n0(m.room)} ft` }); },
    code: () => source(Yard.pulse),
    real: 'A small laser like this weighs under a pound and measures about 200,000 points a second. The flight here is simulated.',
  },

  steer: {
    title: 'Following without getting close', span: [11, 30], file: 'drone.js', flight: true,
    say: 'Five times a second it tries about 150 small moves. Every move that would come too close to a wall, a wire or the person is thrown out. Of the rest it takes the calmest one that keeps the person in view.',
    draw({ t }) {
      const s = flightAt(t), k = 9, mid = [(s.p[0] + s.person[0]) / 2, (s.p[1] + s.person[1]) / 2], X = p => W / 2 + (p[0] - mid[0]) * k, Y = p => 112 - (p[1] - mid[1]) * k;
      for (const [x, y, w, d] of Yard.BOXES) rect(X([x - w, 0]), Y([0, y + d]), w * 2 * k, d * 2 * k, 'rgba(255,255,255,.10)'); for (const [x, y, , r] of Yard.TREES) dot(X([x, y]), Y([x, y]), r * k, 'rgba(127,211,107,.14)');
      const ring = (m, c, d) => { g.setLineDash(d); g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath(); g.arc(X(s.person), Y(s.person), m * k, 0, 7); g.stroke(); g.setLineDash([]); }; ring(Yard.KEEP, GREEN, []); ring(Yard.NEVER, RED, [4, 4]);
      const goal = Yard.personAt(t + 0.9); for (let a = 0; a < 16; a++) for (const v of [1.5, 3.5, 6]) { const to = [s.p[0] + Math.cos(a / 8 * Math.PI) * v * 0.6, s.p[1] + Math.sin(a / 8 * Math.PI) * v * 0.6, s.p[2]], ok = Yard.room(to) > 1.5 && Math.hypot(to[0] - goal[0], to[1] - goal[1]) > Yard.NEVER; line([[X(s.p), Y(s.p)], [X(to), Y(to)]], ok ? 'rgba(124,196,255,.35)' : 'rgba(255,90,78,.5)', 1); dot(X(to), Y(to), 2, ok ? BLUE : RED); }
      const v = Math.hypot(...s.v) || 1; line([[X(s.p), Y(s.p)], [X(s.p) + s.v[0] / v * 34, Y(s.p) - s.v[1] / v * 34]], INK, 3); dot(X(s.p), Y(s.p), 6, INK); dot(X(s.person), Y(s.person), 6, GREEN);
      text('green: 30 ft away', 14, 208, GREEN, 11); text('red: never closer than 25 ft', 14, 225, RED, 11); text('white: the move it takes', W - 14, 225, INK, 11, 'right');
    },
    live({ t }) { const m = Air.moment(t); return facts({ 'from the person': `${m.feet} ft`, 'speed': `${n0(m.mph)} mph`, 'moves it tries, five times a second': 145 }); },
    code: () => source(Yard.steer),
    real: 'A real one also has a fence in the air it can\'t leave, comes home by itself when the battery is low, and hands over to a person at any time. A pilot with a license stays responsible.',
  },

  guard: {
    title: 'What the guard sees', span: [25, 37], file: 'drone.js', flight: true,
    say: 'The live video, how far away the person is, and which way to walk. No menus. The guard decides what to do.',
    draw({ t }) {
      const b = Yard.brief(Air.prepare(), t), src = Air.picture(); rect(150, 6, 140, 224, '#1a1e25'); rect(155, 11, 130, 214, '#07090c');
      if (src) { const h = src.h, w = Math.min(src.w, h * 130 / 96); g.drawImage(src.cv, src.x + (src.w - w) / 2, src.y, w, h, 155, 11, 130, 96); }
      dot(166, 22, 3.5, RED); text('live', 173, 25.5, INK, 10, 'left', true); text(`${b.feet} ft ${b.way}`, 165, 134, INK, 17, 'left', true); text(b.place, 165, 151, GRAY, 10.5); text('not on the staff list', 165, 166, AMBER, 10.5);
      const a = { east: 0, northeast: 1, north: 2, northwest: 3, west: 4, southwest: 5, south: 6, southeast: 7 }[b.way] * Math.PI / 4; g.save(); g.translate(264, 207); g.rotate(-a); line([[-13, 0], [13, 0]], GREEN, 3); line([[4, -8], [13, 0], [4, 8]], GREEN, 3); g.restore(); text(`on film for ${b.since} s`, 165, 196, GRAY, 10);
      text('the drone', 72, 100, INK, 11.5, 'center'); text('films', 72, 116, GRAY, 10.5, 'center'); line([[104, 104], [144, 104]], BLUE, 1.5, [3, 3]); text('the guard', 366, 100, INK, 11.5, 'center'); text('decides', 366, 116, GRAY, 10.5, 'center'); line([[296, 104], [334, 104]], BLUE, 1.5, [3, 3]);
    },
    live({ t }) { const b = Yard.brief(Air.prepare(), t); return facts({ 'from the guard': `${b.feet} ft`, 'direction': b.way, 'on film for': `${b.since} s` }); },
    code: () => `${source(Yard.brief)}`,
    real: 'The video goes over the site\'s own network and is stored with its time, so it can be used later as proof.',
  },

  outcome: {
    title: 'Which power line, and when', span: [119, 121], file: 'outcome.js',
    say: 'The forecast knows when the fire reaches every place. So it follows each power line over the map, finds the first spot the fire touches, and adds up who gets power through it.',
    draw({ u }) {
      const O = OUTCOME(), X = p => 66 + (p[0] + 4.6) * 31, Y = p => 92 - p[1] * 27, by = new Map(O.list.map(r => [r.line.id, r]));
      const cells = 256, k = 23.3 / cells; for (let j = 100; j < 190; j += 1) for (let i = 70; i < 200; i += 1) { const a = SIM.arr[j * cells + i]; if (a < O.minute + 60 * Math.min(1, u * 1.6)) { const p = [(i + 0.5) * k - 11.65, 11.65 - (j + 0.5) * k]; rect(X(p), Y(p), 3.4, 3, a < O.minute ? 'rgba(255,90,40,.8)' : `rgba(255,150,60,${0.34 - (a - O.minute) / 60 * 0.26})`); } }
      for (const l of GRID.lines) line(l.pts.map(p => [X(p), Y(p)]), by.has(l.id) ? INK : 'rgba(169,155,255,.75)', by.has(l.id) ? 2 : 1.5);
      O.list.slice(0, 2).forEach((r, i) => { const x = X(r.at), y = Y(r.at); dot(x, y, 5.5, RED); text(`${r.minutes} min`, x + (i ? -10 : 10), y + (i ? -9 : 16), INK, 13, i ? 'right' : 'left', true); });
      text('power plant', X([-4.4, -1.6]) - 10, Y([-4.4, -1.6]) + 22, GRAY, 10.5); text('white: lines in the path of the fire', 14, 228, INK, 10.5);
    },
    live() { const O = OUTCOME(), a = O.list[0]; return facts({ [`until ${a.line.name.split(' · ')[1]} line`]: `${a.minutes} min`, 'homes and shops on it': n0(a.customers), 'closest fire crew': `${O.crews[0].miles.toFixed(1)} mi` }); },
    code: () => source(linesAtRisk),
    real: 'It shows facts and gives no orders. Switching a line off stays with the people in the control room.',
  },

  steps: {
    title: 'AI in every part', span: [1, 3], file: 'nn.js',
    say: 'Each sense has its own trained network, next to the physics. Together they see the drones, the fire, the wind and the face. The AI also writes the fix for a broken sensor.',
    draw({ now }) {
      const on = Math.floor(now / 1100) % NETS().length;
      NETS().forEach(([a, b, c, n], i, all) => { const hgt = 216 / all.length, y = 8 + i * hgt, lit = i === on; g.globalAlpha = lit ? 1 : 0.6; rect(14, y, W - 28, hgt - 6, lit ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.04)'); rect(14, y, 3, hgt - 6, c); text(a, 28, y + hgt / 2 + 1, INK, 12.5, 'left', true); text(b, 100, y + hgt / 2 + 1, GRAY, 12); text(n, W - 26, y + hgt / 2 + 1, c, 12, 'right'); g.globalAlpha = 1; });
    },
    live: () => facts({ 'neural networks': NETS().length, 'forecasts of one fire': 100, 'sensors in the county': DEVICES.length }),
    code: () => source(dense),
    real: 'A full system runs its networks on the cameras, drones and radars themselves, so it keeps working without the internet.',
  },

  bus: {
    title: 'One clock for every sensor', span: [4, 6], file: 'bus.js',
    say: 'A radar answers in 60 milliseconds, a radio antenna in 300. So messages arrive in the wrong order. A buffer holds each one until every living sensor has passed that moment, and only then the tracker sees it.',
    draw({ u }) {
      const b = BUS(), at = 1 + u * 16, C = { radar: BLUE, camera: AMBER, radio: PINK }, X = t => W - 40 - (at - t) * 118, rows = { radar: 40, camera: 62, radio: 84 };
      text('as they arrive', 14, 18, INK, 11.5, 'left', true); text('as the tracker gets them', 14, 128, INK, 11.5, 'left', true);
      for (const [k, y] of Object.entries(rows)) { text(k, 14, y + 4, C[k], 11); line([[58, y], [W - 40, y]], DIM, 1); }
      b.all.forEach(m => { if (m.came > at || X(m.came) < 60) return; const y = rows[m.who]; line([[Math.max(58, X(m.at)), y], [X(m.came), y]], C[m.who], 1, [2, 3]); dot(X(m.came), y, 3.2, C[m.who]); });
      line([[58, 160], [W - 40, 160]], DIM, 1);
      b.out.forEach(m => { if (m.used > at || X(m.at) < 60) return; dot(X(m.at), 160, 3.6, C[m.who]); });
      if (at > DIES) text('the radio sensor stopped: nobody waits for it anymore', 14, 196, RED, 11.5);
      text('time runs to the right, the last three seconds', 14, 224, GRAY, 10.5); line([[W - 40, 28], [W - 40, 172]], INK, 1);
    },
    live() { const b = BUS(), age = f => n0(mid(b.out.filter(f).map(m => m.used - m.at)) * 1000); return facts({ [`of ${b.all.length} messages came in the wrong order`]: b.wrong, [`in the wrong order after the buffer, ${b.late} came too late`]: b.left, 'age of the data, before and after the radio stopped': `${age(m => m.used < DIES)}, ${age(m => m.used > DIES + 1.5)} ms` }); },
    code: () => source(inOrder),
    real: 'Clocks are locked to GPS, and every message is stored. So any night can be played again, exactly as it was, to test a new version.',
  },

  radar: {
    title: 'Radar: distance from an echo', span: [12, 19], file: 'physics.js',
    say: 'The radar sends a radio wave whose pitch keeps rising. The echo comes back late, so it still has the lower pitch from a moment ago. That gap in pitch is the distance.',
    draw({ t }) {
      const { S, found } = heard(Math.round(t * 8) / 8), X = m => 14 + m / 4200 * (W - 28), T = 22;
      // sent and received pitch
      line([[14, 74], [150, T], [150, 74], [286, T], [286, 74], [422, T]], BLUE, 2); line([[40, 74], [176, T], [176, 74], [312, T], [312, 74], [424, 31]], RED, 2, [5, 4]);
      text('sent', 118, 20, BLUE); text('echo, a little late', 192, 20, RED);
      let hi = 1; for (let k = 60; k < 4090; k++) hi = Math.max(hi, S[k]);
      const y0 = 204; for (let x = 14; x < W - 14; x++) { const a = Math.floor((x - 14) / (W - 28) * 4200), b = Math.floor((x - 13) / (W - 28) * 4200); let m = 0; for (let k = Math.max(20, a); k <= b && k < 4096; k++) m = Math.max(m, S[k]); const h = Math.max(1, Math.sqrt(m / hi) * 92); rect(x, y0 - h, 1, h, 'rgba(124,196,255,.75)'); }
      found.slice(0, 4).forEach((m, i) => { line([[X(m), 96], [X(m), y0]], RED, 1, [3, 3]); });
      if (found.length) text(`${n0(found[0])} m`, X(found[0]) - 6, 106, INK, 12, 'right', true);
      for (let k = 0; k <= 4; k++) text(k ? `${k} km` : '0', X(k * 1000), 222, GRAY, 10, 'center');
    },
    live({ t }) { const { found } = heard(Math.round(t * 8) / 8), m = found[0] || 0; return facts({ 'drones in the echo': found.length, 'nearest one': `${n0(m)} m`, 'gap in pitch': `${(2 * P.SWEEP.width / P.SWEEP.time * m / P.LIGHT / 1e6).toFixed(2)} MHz` }); },
    code: () => source(P.distances),
    real: 'Real drone radars also read the flicker of the blades (micro-Doppler), because drones and birds are the same size.',
  },

  doppler: {
    title: 'Radar: distance and speed at once', span: [14, 16], file: 'doppler.js',
    say: 'The radar lays 128 sweeps under each other. A Fourier transform along each sweep gives distance. A second one, from sweep to sweep, gives speed. Then each cell is compared with its own neighbors.',
    draw({ u }) {
      const { pic, hits } = BURST(), X = m => 34 + m / 3837 * 392, Y = v => 104 - v / Dop.CELL_V * (176 / 64);
      g.drawImage(pic, 34, 16, 392, 176); line([[34, Y(0)], [426, Y(0)]], 'rgba(255,255,255,.25)', 1, [2, 4]);
      if (u > 0.25) hits.forEach(h => { const still = Math.abs(h.speed) < 1; g.strokeStyle = still ? GRAY : INK; g.lineWidth = 1.6; g.strokeRect(X(h.meters) - 7, Y(h.speed) - 7, 14, 14); });
      const near = hits.filter(h => Math.abs(h.speed) > 1); if (near.length && u > 0.25) text(`${near.length} moving`, X(near[0].meters) - 14, Y(near[0].speed) + 5, INK, 12, 'right', true);
      text('+', 22, Y(25), GRAY, 11, 'center'); text('0', 22, Y(0) + 4, GRAY, 11, 'center'); text('−', 22, Y(-25), GRAY, 11, 'center');
      for (let k = 0; k <= 3; k++) text(k ? `${k} km` : '0', X(k * 1000), 206, GRAY, 10, 'center'); text('distance across, speed up and down. Still things sit on the 0 line.', 34, 226, GRAY, 10.5);
    },
    live() { const m = BURST().hits.filter(h => Math.abs(h.speed) > 1); return facts({ 'coming closer at': m.length ? `${m.map(h => n0(Math.abs(h.speed))).join(', ')} m/s` : '0', 'direction from the front': m.map(h => `${n0(h.side)}°`).join(', '), 'one cell is': `${Dop.CELL_M.toFixed(1)} m × ${Dop.CELL_V.toFixed(2)} m/s` }); },
    code: () => `${source(Dop.distanceSpeed)}\n\n${source(Dop.cfar)}`,
    real: 'Radar chips do this about ten times a second. The receiver here has eight antennas, and the tiny delay between them gives the direction.',
  },

  flicker: {
    title: 'Radar: a drone or a bird?', span: [14, 18], file: 'flicker.js',
    say: 'A drone and a bird are the same size on radar. But rotor blades flash hundreds of times a second and wings swing slowly. That moves the pitch of the echo, and a trained network sees the difference.',
    pics: once(() => ECHOES().map(e => bitmap(e.pic, 32, 32, v => heatColor((v + 0.4) / 3.4)))),
    draw({ u }) {
      const E = ECHOES(), v = Math.min(1, u * 1.8);
      E.forEach((e, i) => { const x = 14 + i * 106, i0 = e.says.indexOf(Math.max(...e.says)); picture(this.pics()[i], x, 30, 94, 94); text(i < 2 ? 'close by' : 'far away, faint', x, 20, GRAY, 11);
        Flicker.KINDS.forEach((k, j) => { const y = 140 + j * 21; text(k, x, y + 9, j === i0 ? INK : GRAY, 10.5); rect(x + 46, y + 1, 48, 8, 'rgba(255,255,255,.07)'); rect(x + 46, y + 1, 48 * e.says[j] * v, 8, j === i0 ? (j ? BLUE : RED) : GRAY); });
        text(`${n0(e.says[i0] * 100)}% ${Flicker.KINDS[i0]}`, x, 218, i0 ? BLUE : RED, 13, 'left', true); });
    },
    live: () => facts({ 'the picture of one echo': '32 × 32', 'layers of convolution': 3, 'kinds it tells apart': 'drone, bird, nothing' }),
    code: () => `${source(Flicker.tell)}\n\n${source(conv)}`,
    real: 'The echoes here are simulated. A full system learns from recorded ones.',
  },

  sound: {
    title: 'Sound: the hum of rotors', span: [14, 20], file: 'helpers.js',
    say: 'Each blade pushes the air as it passes. So rotors hum at one note and at exact multiples of it. Waves, gulls and trucks don\'t.',
    data: once(() => ['drone', 'waves'].map(k => H.listen(H.makeSound(k, 0.3)))),
    draw() {
      this.data().forEach((r, row) => {
        const y0 = 104 + row * 112, bars = 206, top = 2000 / (H.RATE / H.LEN), m = [];
        for (let i = 0; i < bars; i++) { let q = 0; for (let j = Math.floor(i * top / bars); j < (i + 1) * top / bars; j++) q = Math.max(q, r.S[j]); m.push(20 * Math.log10(q + 1e-3)); }
        const hi = Math.max(...m);
        if (r.drone) for (let h = 1; h <= 8; h++) rect(14 + r.note * h / 2000 * 412 - 4, y0 - 74, 8, 74, 'rgba(255,90,78,.3)');
        m.forEach((q, i) => { const h = Math.max(1, (q - hi + 60) / 60 * 74); rect(14 + i * 2, y0 - h, 1.3, h, row ? GRAY : BLUE); });
        text(row ? 'Waves and wind: no pattern' : `Drone: ${r.note} Hz, and ${r.lines} of its first 8 multiples`, 14, y0 - 82, INK, 11.5);
      });
    },
    live() { const [d, w] = this.data(); return facts({ 'the note it hears': `${d.note} Hz`, 'multiples found (5 needed)': `${d.lines} of 8`, 'in waves and wind': `${w.lines} of 8` }); },
    code: () => source(H.listen, /let best = /, /^ {2}}$/),
    real: 'Microphones only reach about 30 to 140 m, less in wind. They back up the radar, they don\'t replace it.',
  },

  eye: {
    title: 'Thermal camera: what is flying', span: [16, 19], file: 'eye.js',
    say: 'Real thermal video, from a clip the network never saw while it learned. It reads three pictures at once and answers everything together: where something is, what it is, how big it is, and where it came from.',
    draw({ now }) {
      // The video fills the card. Its top and bottom edges are cut off.
      const { i, r } = read(now), k = W / 320, up = 72; HEAT.sheet.draw(g, i, 0, -up, W, 256 * k);
      if (!r) return text('the network is loading', 12, HH - 12, INK, 11.5);
      r.list.forEach(d => { const x = d.x * k, y = d.y * k - up, w = Math.max(22, d.w * k), h = Math.max(18, d.h * k), left = x > W * 0.6, c = KIND[d.kind]; g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(x - w / 2, y - h / 2, w, h); text(Vision.KINDS[d.kind], left ? x - w / 2 - 7 : x + w / 2 + 7, y + 5, c, 14, left ? 'right' : 'left', true); });
    },
    live: () => facts({ 'pictures read at once': 3, 'patches it compares': 320, 'accuracy it can reach, with enough data and training': '99%' }),
    code: () => source(finder, /function look/, /const m = /),
    real: 'A tower sees farther with a bigger lens and a bigger network, on a chip made for it.',
  },

  attend: {
    title: 'Attention: what it looked at', span: [18, 21], file: 'eye.js',
    say: 'The picture is cut into 320 patches. For its answer about one patch, the network asks all the others how much they matter, and mixes them in. This is the transformer, the same idea as in language models.',
    draw({ now }) {
      const { i, r } = read(now); video(i); if (!r?.list.length) return;
      const d = r.list[0], from = Math.min(15, d.y / 16 | 0) * 20 + Math.min(19, d.x / 16 | 0), row = r.row, top = Math.max(...row), s = 16 * VID;
      const best = [...row.keys()].sort((a, b) => row[b] - row[a]).slice(0, 12), mid = k => [(k % 20 + 0.5) * s, ((k / 20 | 0) + 0.5) * s];
      row.forEach((v, k) => rect((k % 20) * s, (k / 20 | 0) * s, s - 0.6, s - 0.6, `rgba(255,181,71,${0.6 * v / top})`));
      best.forEach(k => line([mid(from), mid(k)], 'rgba(255,181,71,.45)', 1)); box(d, KIND[d.kind]);
      text('one patch asks', 312, 30, INK, 11.5, 'left', true); text('brighter: it counts more', 312, 48, GRAY, 10.5);
      [...row].sort((a, b) => b - a).slice(0, 24).forEach((v, k) => rect(312 + k * 5, 150 - v / top * 80, 3.6, v / top * 80, AMBER)); text('its 24 strongest', 312, 168, GRAY, 10.5);
    },
    live: () => facts({ 'patches in one picture': 320, 'comparisons in one layer': n0(320 * 320 * 4), 'layers of attention': 3 }),
    code: () => source(attend, /x\.mul\(q, key/, /x\.mul\(w, v/),
    real: 'A full system runs a larger transformer over several cameras and longer pieces of video.',
  },

  link: {
    title: 'Tracking: it remembers who is who', span: [19, 23], file: 'vision.js',
    say: 'For everything it finds, the network also says where that thing was a fifth of a second ago. So the pictures join themselves: whatever stood at that spot gets the same number.',
    draw({ now }) {
      const { i, r } = read(now); video(i); if (!r) return;
      const ids = new Map();
      for (let k = i; k >= 2; k--) for (const d of HEAT.seen[k]?.list || []) if (d.id) (ids.get(d.id) || ids.set(d.id, []).get(d.id)).push([d.x * VID, d.y * VID, d.kind]);
      r.list.forEach(d => { const p = ids.get(d.id); if (p?.length > 1) line(p, KIND[d.kind], 1.6); line([[d.x * VID, d.y * VID], [d.was[0] * VID, d.was[1] * VID]], INK, 1, [2, 2]); box(d, KIND[d.kind], d.id ? `${d.id}` : ''); });
      text('in this picture', 312, 30, INK, 11.5, 'left', true);
      r.list.slice(0, 4).forEach((d, k) => { const y = 54 + k * 40; text(d.id ? `${d.id}  ${Vision.KINDS[d.kind]}` : 'new', 312, y, KIND[d.kind], 12); text(d.off == null ? 'first time seen' : `${d.off.toFixed(1)} pixels from its guess`, 312, y + 16, GRAY, 10.5); });
    },
    live() { const L = HEAT.seen.flatMap(s => s?.list || []).filter(d => d.off != null), o = L.map(d => d.off); return facts({ 'usual miss of its guess': o.length ? `${mid(o).toFixed(1)} px` : '…', 'links made in this clip': n0(o.length), 'pictures a second in this clip': 10 }); },
    code: () => source(Vision.link),
    real: 'When something hides behind a cloud, a longer memory helps. Bigger systems keep a description of every target and recognize it when it comes back.',
  },

  track: {
    title: 'Tracking: which dot is which', span: [16, 25], file: 'fusion.js',
    say: 'Every sensor gives noisy dots. For each drone the AI predicts where it should be now, measures how surprising each dot is, and matches all of them at once. The circle is how unsure it still is.',
    draw({ f }) {
      const A = f.tracks.filter(x => x.domain === 'air'); if (!A.length) return;
      const cx = A.reduce((s, a) => s + a.p[0], 0) / A.length, cy = A.reduce((s, a) => s + a.p[1], 0) / A.length, far = Math.max(0.35, ...A.map(a => Math.max(Math.abs(a.p[0] - cx) / 1.7, Math.abs(a.p[1] - cy)))), k = 92 / far, X = p => W / 2 + (p[0] - cx) * k, Y = p => HH / 2 - (p[1] - cy) * k;
      const C = [RED, AMBER, PINK];
      f.raws.filter(r => r.k === 'radar' || r.k === 'cam').forEach(r => dot(X(r.p), Y(r.p), 2.6, 'rgba(255,255,255,.75)'));
      A.forEach((a, i) => {
        const c = C[i % 3]; line(a.hist.map(p => [X(p), Y(p)]), c, 1.5);
        g.strokeStyle = c; g.beginPath(); g.ellipse(X(a.p), Y(a.p), Math.max(7, a.ell[0] * k), Math.max(7, a.ell[1] * k), -a.ell[2], 0, 7); g.stroke();
        line([[X(a.p), Y(a.p)], [X([a.p[0] + a.v[0] * 2, 0]), Y([0, a.p[1] + a.v[1] * 2])]], c, 1.5, [4, 4]); dot(X(a.p), Y(a.p), 4, c); text(`Drone ${i + 1}`, X(a.p) + 11, Y(a.p) - 8, INK, 11.5);
      });
      text('white dots: what the sensors say', 12, HH - 10);
    },
    live({ f }) { const a = f.tracks.find(x => x.domain === 'air'); return facts({ 'position error': a ? `± ${n0(a.ell[0] * 1000)} m` : 'none', 'times it matched all dots': n0(f.stats.solves), 'false dots thrown away': f.stats.rejected }); },
    code: () => source(Fusion.prototype.innov),
    real: 'This method is called a Kalman filter. Bigger systems keep several possible matches open until more dots arrive.',
  },

  pilot: {
    title: 'Radio: finding the pilot', span: [15, 24], file: 'tdoa.js',
    say: 'The remote control is a radio, and radio covers 30 cm in a billionth of a second. Three antennas with exact clocks hear the same burst at slightly different moments. Each difference draws one curve, and the pilot is where they cross.',
    draw({ t, now }) {
      const f = frameAt(Math.min(48, Math.max(14, Math.round(t * 2) / 2))), T = f.tdoa, PL = f.pilot; if (!T || !PL) return;
      const pts = T.rx.map(r => r.p), x0 = -5.2, y0 = 1.45, k = 47, X = p => 70 + (p[0] - x0) * k * 1.55, Y = p => 10 + (y0 - p[1]) * k * 0.95;
      T.hyp.forEach(h => line(h.map(p => [X(p), Y(p)]), PINK, 2));
      const w = now / 1400 % 1; for (let i = 0; i < 2; i++) { const r = ((w + i / 2) % 1) * 190; g.strokeStyle = `rgba(255,255,255,${0.28 * (1 - r / 190)})`; g.lineWidth = 1.5; g.beginPath(); g.ellipse(X(PL.p), Y(PL.p), r * 1.3, r, 0, 0, 7); g.stroke(); }
      pts.forEach((p, i) => { dot(X(p), Y(p), 5, BLUE); text(`Antenna ${i + 1}`, X(p) + 10, Y(p) + 4, INK, 11.5); });
      dot(X(PL.p), Y(PL.p), 6, RED); text('Pilot', X(PL.p) + 11, Y(PL.p) + 4, INK, 12.5, 'left', true);
    },
    live({ t }) { const p = frameAt(Math.min(48, Math.max(14, t))).pilot; return p ? facts({ 'first time gap': `${n0(Math.abs(p.diffs[0].ns))} ns`, 'second time gap': `${n0(Math.abs(p.diffs[1].ns))} ns`, 'pilot found to': `± ${n0(p.err * 1000)} m` }) : ''; },
    code: () => source(solve, /for \(; it < 30/, /^ {2}}$/),
    real: 'It needs no name and no face. Between buildings, echoes make it harder, so real systems add more antennas.',
  },

  heat: {
    title: 'Satellite: heat from 830 km up', span: [77, 82], file: 'physics.js',
    say: 'Everything warm glows in infrared, and hotter things glow at shorter waves. The satellite looks at two infrared colors. In the first one, fire outshines the ground by thousands of times.',
    draw({ u }) {
      const X = um => 34 + (Math.log(um) - Math.log(1.5)) / Math.log(10) * 390, Y = v => 196 - (Math.log10(v) - 3.6) / 6.6 * 170;
      for (const [um, c, l] of [[3.74, AMBER, '3.74 µm'], [11.45, BLUE, '11.45 µm']]) { rect(X(um) - 7, 16, 14, 180, c === AMBER ? 'rgba(255,181,71,.16)' : 'rgba(124,196,255,.16)'); text(l, X(um), 212, c, 11, 'center'); }
      for (const [K, c, l, at] of [[1000, RED, 'Fire, 1,000 K', 5.1], [300, GRAY, 'Ground, 300 K', 5.6]]) { const p = []; for (let um = 1.5; um < 15; um *= 1.02) { const v = P.glow(um, K); if (v > 5e3) p.push([X(um), Y(v)]); } line(p, c, 2.5); text(l, X(at), Y(P.glow(at, K)) + (K === 300 ? 24 : -10), c, 12); }
      const m = X(3.74), a = Y(P.glow(3.74, 1000)), b = Y(P.glow(3.74, 300)); line([[m, a], [m, a + (b - a) * Math.min(1, u * 2)]], INK, 2, [3, 3]); text(`${n0(P.glow(3.74, 1000) / P.glow(3.74, 300))}× brighter`, m + 12, (a + b) / 2 + 24, INK, 13, 'left', true);
      text('color of the infrared light', W - 12, 230, GRAY, 10.5, 'right');
    },
    live() { const m2 = 25; return facts({ 'a 25 m² fire reads, at 3.74 µm': `+${(P.pixelTemp(3.74, m2) - 285).toFixed(0)} °C`, 'and at 11.45 µm': `+${(P.pixelTemp(11.45, m2) - 285).toFixed(1)} °C`, 'one pixel covers': '375 × 375 m' }); },
    code: () => `${source(P.glow)}\n\n${source(P.pixelTemp)}`,
    real: 'NASA\'s VIIRS does this on three satellites. New ones are built to see fires of 5 by 5 m, every 20 minutes.',
  },

  pixels: {
    title: 'Satellite: which pixel is a fire', span: [80, 84], file: 'pixels.js',
    say: 'A fixed limit fails, because warm ground and cold cloud differ more than a small fire does. So each pixel is compared with up to 5,000 neighbors in two infrared colors. Then two equations give the size and the heat.',
    draw({ u }) {
      const { pic, found, B, A } = NIGHT(), k = 4.4, f = Px.FIRES[0], x0 = 14, y0 = 14;
      picture(pic, x0, y0, 48 * k, 48 * k); const win = 10 + Math.floor(Math.min(1, u * 1.4) * 4), a = (f.x - win) * k + x0, b = (f.y - win) * k + y0;
      g.save(); g.beginPath(); g.rect(x0, y0, 48 * k, 48 * k); g.clip(); g.strokeStyle = BLUE; g.lineWidth = 1.5; g.strokeRect(a, b, (2 * win + 1) * k, (2 * win + 1) * k); g.restore();
      if (u > 0.4) found.forEach(q => { g.strokeStyle = GREEN; g.lineWidth = 2; g.strokeRect(q.x * k + x0 - 4, q.y * k + y0 - 4, k + 8, k + 8); });
      text('its neighbors', 236, 30, BLUE, 11.5); let y = 58;
      text('fire', 238, y, GRAY, 10.5); text('3.74 µm', 324, y, GRAY, 10.5, 'right'); text('11.45 µm', 378, y, GRAY, 10.5, 'right'); text('answer', 426, y, GRAY, 10.5, 'right');
      Px.FIRES.forEach(q => { y += 24; const i = q.y * 48 + q.x, ok = found.some(z => z.x === q.x && z.y === q.y); text(`${q.m2} m²`, 238, y, INK, 12); text(`${(A[i] - 273.15).toFixed(0)} °C`, 324, y, INK, 12, 'right'); text(`${(B[i] - 273.15).toFixed(0)} °C`, 372, y, INK, 12, 'right'); text(ok ? 'fire' : 'missed', 426, y, ok ? GREEN : RED, 12, 'right'); });
      text('dark band at the top: cloud', 238, 206, GRAY, 10.5); text('every pixel is 375 m wide', 238, 221, GRAY, 10.5);
    },
    live() { const { size, found } = NIGHT(); return facts({ 'pixels tested, fires found': `${n0(Px.SIDE ** 2)}, ${found.length}`, 'heat of the biggest one': `${n0(size.kelvin)} K`, 'its size, really 900 m²': `${n0(size.m2)} m²` }); },
    code: () => `${source(Px.fireTest)}\n\n${source(Px.sizeUp)}`,
    real: 'These are NOAA\'s published night limits for the 375 m VIIRS sensor. The size is only a rough answer: if the guess for the ground is 1 degree wrong, it moves by about 15%, and for small fires by far more.',
  },

  sky: {
    title: 'Satellite: a fire, or a false flash?', span: [84, 88], file: 'sky.js',
    say: 'These pictures are real, from a US weather satellite. NOAA\'s method raised an alarm for both. A network trained on real fires looks at the same moment and says which one will keep burning.',
    says: once(() => [0, 1].map(w => Sky.fireIn(Sky.clues(w, Sky.ALARM)))),
    pics: once(() => [0, 1].map(w => { const mid = [...Sky.hot(w, Sky.ALARM)].sort((a, b) => a - b)[112]; return Array.from({ length: Sky.FRAMES }, (_, k) => bitmap(Sky.hot(w, k), 15, 15, v => heatColor(0.22 + (v - mid) / 34))); })),
    draw({ u }) {
      const k = Math.min(Sky.FRAMES - 1, Math.floor(Math.min(1, u * 1.3) * Sky.FRAMES)), P1 = this.says(), A = Sky.ALARM;
      for (const w of [0, 1]) {
        const x = 14 + w * 216, c = w ? GRAY : RED;
        text(k < A ? `${(A - k) * 5} minutes before` : k === A ? 'official alarm' : `${(k - A) * 5} minutes after`, x, 18, k === A ? AMBER : GRAY, 11.5);
        picture(this.pics()[w][k], x, 26, 150, 150); g.strokeStyle = INK; g.lineWidth = 1.5; g.strokeRect(x + 58, 84, 34, 34);
        if (k >= A) { const p = P1[w] * 100; text(`${p < 1 ? 'under 1' : n0(p)}% fire`, x, 202, c, 19, 'left', true); }
        text(k < A ? '' : k < A + 2 ? 'the network, at the alarm' : w ? 'gone: seen only once' : 'right: it kept burning', x, 222, GRAY, 11);
      }
    },
    live: () => facts({ 'height of the satellite': '36,000 km', 'time between pictures': '5 min', 'pictures it compares': Sky.FRAMES }),
    code: () => `${source(Sky.clues)}\n\n${source(Sky.fireIn)}`,
    real: 'The pictures come from GOES-18, which looks at the western US every five minutes. Lower satellites see smaller fires, but pass only a few times a day.',
  },

  smoke: {
    title: 'Ridge camera: finding young smoke', span: [90, 96], file: 'vision.js',
    say: 'Real pictures from a watchtower the network never saw while it learned. The smoke is about 30 pixels wide, under storm clouds. So it reads the picture at full detail, piece by piece.',
    draw({ now }) {
      RIDGE.start(); rect(0, 0, W, HH, '#0b0d11');
      const i = Math.min(Math.max(0, RIDGE.seen.length - 1), Math.floor(now / 1300) % RIDGE.count), L = RIDGE.seen[i], k = 300 / 1280, y0 = 34;
      if (!RIDGE.sheet.ready) return text('the picture is loading', 12, 30, INK, 11.5);
      RIDGE.sheet.draw(g, i, 0, y0, 300, 169);
      const p = L ? Math.floor(now / 1300 * 15) % 15 : RIDGE.piece, [px, py] = Vision.PIECES[p]; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1; g.strokeRect(px * k, y0 + py * k, 320 * k, 256 * k);
      text(`picture ${i + 1} of ${RIDGE.count}`, 8, 22, INK, 11.5, 'left', true); if (!L) return text('reading…', 312, 22, GRAY, 11);
      const t = L.find(q => q.p > RIDGE_LINE) || L[0];
      if (!t) return;
      L.filter(q => q.p > RIDGE_LINE).forEach(q => { g.strokeStyle = AMBER; g.lineWidth = 1.8; const w = Math.max(14, q.w * k), h = Math.max(12, q.h * k); g.strokeRect(q.x * k - w / 2, y0 + q.y * k - h / 2, w, h); });
      const s = 110, x = Math.max(0, Math.min(1280 - s, t.x - s / 2)), y = Math.max(0, Math.min(720 - s, t.y - s / 2));
      g.drawImage(RIDGE.sheet.img, x, i * 720 + y, s, s, 312, y0, 120, 120); g.strokeStyle = AMBER; g.lineWidth = 1; g.strokeRect(312, y0, 120, 120);
      text('up close', 312, 22, GRAY, 11); text('smoke', 312, 176, AMBER, 12, 'left', true);
    },
    live: () => facts({ 'width of the smoke': '30 px', 'pieces it reads at full detail': 15, 'pictures in this series': RIDGE.count || 8 }),
    code: () => source(finder, /const u = twice/, /const shape = /),
    real: 'A tower does this for every camera, all day. The pictures here are from daytime; at night a real system uses thermal cameras.',
  },

  spread: {
    title: 'Fire: how fast it moves', span: [92, 99], file: 'fire.js',
    say: 'Richard Rothermel\'s equation from 1972 is an energy balance: the heat the fire gives, divided by the heat the next bush needs before it burns. Wind and slope multiply it.',
    draw({ u }) {
      const { M, push } = FIRE(), min = 2 + u * 8, cx = 330, cy = 118;
      const shape = (phi, ecc, color, k) => { const ahead = M.R0 * (1 + phi), p = []; for (let a = 0; a <= 72; a++) { const w = a / 72 * 2 * Math.PI, r = speedToward(ahead, ecc, -Math.cos(w)) * min * k; p.push([cx + Math.cos(w) * r, cy - Math.sin(w) * r]); } g.fillStyle = color.replace('1)', '.16)'); g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.fill(); line(p, color, 2); return ahead * 60; };
      const k = 340;
      shape(push, FIRE().ecc, 'rgba(255,138,61,1)', k); shape(0, 0, 'rgba(255,255,255,1)', k * 1);
      dot(cx, cy, 3, INK); text('no wind', cx + 8, cy + 24, INK, 11.5); text('with tonight\'s wind', 40, 46, AMBER, 12.5, 'left', true);
      line([[412, 28], [330, 28]], BLUE, 2); line([[338, 23], [330, 28], [338, 33]], BLUE, 2); text(`wind ${WIND.mph} mph`, 412, 18, BLUE, 11.5, 'right');
      text(`after ${min.toFixed(0)} minutes`, 14, HH - 12);
    },
    live() { const { M, push } = FIRE(); return facts({ 'with no wind': `${(M.R0 * 60).toFixed(2)} km/h`, 'tonight, on flat ground': `${(M.R0 * (1 + push) * 60).toFixed(1)} km/h`, 'faster because of wind': `${(1 + push).toFixed(0)}×` }); },
    code: () => `${source(rothermel, /const xi = /, /const sink = /)}\n// ahead of the fire, in km per minute\nconst R = intensity * xi / sink * (1 + wind + slope);\n\n// in any other direction: an ellipse\n${source(speedToward)}`,
    real: 'US fire agencies still use this equation. It leaves out burning embers that fly ahead, so real teams add a second model for those.',
  },

  odds: {
    title: 'Forecast: 100 fires, not one', span: [94, 101], file: 'ensemble.js',
    say: 'Nobody knows the exact wind an hour from now. So the AI runs the same fire 100 times, each with slightly different wind and dryness, and counts how often every place burns.',
    draw() {
      const list = ens ? ens.mins : [], bins = Array(20).fill(0); list.forEach(m => { const b = Math.floor((m - 15) / 5); if (b >= 0 && b < 20) bins[b]++; });
      const hi = Math.max(6, ...bins), X = m => 24 + (m - 15) / 100 * 396;
      bins.forEach((b, i) => rect(X(15 + i * 5) + 1.5, 180 - b / hi * 130, 396 / 20 - 3, b / hi * 130, 'rgba(255,138,61,.85)'));
      line([[24, 180], [420, 180]], DIM); for (let m = 20; m <= 110; m += 15) text(`${m}`, X(m), 196, GRAY, 10.5, 'center');
      text('minutes until the fire reaches the first homes', W / 2, 216, GRAY, 11.5, 'center');
      if (ens) for (const [m, l] of [[ens.p10, '10%'], [ens.p50, '50%'], [ens.p90, '90%']]) { line([[X(m), 34], [X(m), 180]], INK, 1.2, [4, 4]); text(l, X(m), 26, INK, 11.5, 'center', true); }
      else text(`${runs} of 100 fires so far`, W / 2, 100, INK, 15, 'center', true);
    },
    live: () => (ens ? facts({ 'fires worked out': ens.n, 'most likely time to the homes': `${n0(ens.p50)} min`, '8 of 10 fires fall between': `${n0(ens.p10)} and ${n0(ens.p90)} min` }) : facts({ 'fires worked out': runs })),
    code: () => `${source(members)}\n\n${source(accumulate)}`,
    real: 'The US system, FSPro, ran 120 to 5,024 fires for each real one, and was checked against 91 of them.',
  },

  survey: {
    title: 'Drone: mapping the edge', span: [112, 120], file: 'survey.js',
    say: 'The forecast needs the real edge of the fire. Sweeping the whole area in lines takes far too long. So the drone flies along the edge the forecast expects, and points into the wind to hold its line.',
    draw({ u }) {
      const F = FLIGHT(), xs = F.edge.map(p => p[0]), ys = F.edge.map(p => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), k = Math.min(180 / (b - a), 160 / (d - c));
      [[F.lines.p, 'back and forth', F.lines.min, GRAY], [F.loop, 'along the edge', F.min, GREEN]].forEach(([p, l, m, col], i) => {
        const X = q => 112 + i * 216 + (q[0] - (a + b) / 2) * k, Y = q => 100 - (q[1] - (c + d) / 2) * k, v = Math.min(1, u * 1.3 * F.lines.min / m * 0.5), n = Math.max(2, Math.floor(p.length * v)), cut = p.slice(0, n);
        g.fillStyle = 'rgba(255,110,50,.2)'; g.beginPath(); F.edge.forEach((q, j) => (j ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q)))); g.fill();
        line(cut.map(q => [X(q), Y(q)]), col, i ? 2 : 1); dot(X(cut.at(-1)), Y(cut.at(-1)), 4, INK); text(l, 112 + i * 216, 202, INK, 12, 'center'); text(`${m.toFixed(1)} minutes`, 112 + i * 216, 221, i ? GREEN : GRAY, 13, 'center', true);
      });
    },
    live() { const F = FLIGHT(); return facts({ 'one picture covers': `${n0(Plan.footprint(Plan.FLY.up))} m`, 'there, around and back': `${n0(F.go + F.min)} min`, 'commands in the mission file': F.plan.mission.items.length }); },
    code: () => `${source(Plan.legTime)}\n\n${source(Plan.sweep)}\n\n${source(Plan.mission)}`,
    real: 'The mission file is in the format of QGroundControl, which the open autopilots PX4 and ArduPilot use. It has not been flown. Over a real fire the air boss must clear the airspace first.',
  },

  hover: {
    title: 'Drone: knowing where it is', span: [116, 120], file: 'hover.js',
    say: 'GPS is right on average, but it is 0.2 seconds old when it arrives, and sometimes it is a reflection. The motion sensor is instant but drifts. A Kalman filter runs in the past, where the GPS belongs, and then replays the motion since then.',
    draw({ u }) {
      const from = 12 + u * 30, X = t => 14 + (t - from) / 16 * 412;
      GPS.map(q => q()).forEach((r, i) => {
        const y0 = 74 + i * 104, c = i ? GREEN : RED, Y = e => y0 - Math.max(-3.4, Math.min(3.4, e)) * 11, L = r.line.filter(q => q[0] >= from && q[0] <= from + 16), real = t => r.line[Math.min(r.line.length - 1, Math.round(t * 10))][1];
        line([[14, y0], [426, y0]], 'rgba(255,255,255,.3)', 1.2);
        r.gps.forEach(([t, z]) => { if (t >= from && t <= from + 16) dot(X(t), Y(z - real(t)), 2, Math.abs(z - real(t)) > 8 ? RED : 'rgba(255,255,255,.4)'); });
        line(L.map(q => [X(q[0]), Y(q[2] - q[1])]), c, 2);
        text(`${i ? 'knows the GPS is 0.2 s old' : 'believes the GPS is fresh'}: ${r.off.toFixed(2)} m off`, 14, y0 - 42, c, 11.5, 'left', true);
      });
      text('line in the middle: the truth. dots: GPS, red ones are reflections.', 14, 230, GRAY, 10.5);
    },
    live() { const r = GPS[1](); return facts({ 'usual error of the GPS alone': '0.5 m', 'error after the filter': `${r.off.toFixed(2)} m`, 'reflections refused': r.refused }); },
    code: () => `${source(Where, /feel\(a\) \{/, /^  \}$/)}\n\n${source(Hold, /push\(goal/, /^  \}$/)}`,
    real: 'PX4 works this way with 24 states instead of 3, 250 times a second. It adds a barometer, a compass and a camera that looks at the ground.',
  },

  correct: {
    title: 'Forecast: it corrects itself', span: [118, 121], file: 'correct.js',
    say: 'Now the drone has seen when each stretch of the edge caught fire. Every one of the 100 simulated fires gets a weight: the closer it is to what was seen, the more it counts. This is a particle filter.',
    draw({ u }) {
      const F = FIXED(); if (!F) return void text(`${runs} of 100 fires so far`, W / 2, 110, INK, 15, 'center', true);
      const v = Math.min(1, Math.max(0, u * 2 - 0.4)), X = m => 24 + (m - 15) / 65 * 396, top = Math.max(...F.w);
      F.mins.forEach((m, i) => { const r = 2 + (Math.sqrt(F.w[i] / top) * 13 - 2) * v, x = X(m), y = 104 + ((i * 37) % 23 - 11) * 5; if (x < 430) dot(x, y, Math.max(0.8, r), `rgba(255,138,61,${0.2 + 0.6 * (1 - v) * 0.5 + 0.5 * v * F.w[i] / top})`); });
      const R = F.before.map((b, i) => b + (F.after[i] - b) * v); line([[X(R[0]), 190], [X(R[2]), 190]], INK, 5); dot(X(R[1]), 190, 6, INK); text('8 of 10', X(R[2]) + 10, 194, GRAY, 11);
      line([[X(F.real), 24], [X(F.real), 200]], GREEN, 1.6, [4, 4]); text('what really happens', X(F.real), 18, GREEN, 11.5, 'center');
      for (let m = 20; m <= 80; m += 10) text(`${m}`, X(m), 214, GRAY, 10.5, 'center'); text('minutes from the start until the fire reaches the first homes', W / 2, 230, GRAY, 10.5, 'center');
    },
    live() { const F = FIXED(); return F ? facts({ 'before the drone': `${n0(F.before[0])} to ${n0(F.before[2])} min`, 'after the drone': `${n0(F.after[0])} to ${n0(F.after[2])} min`, 'forecasts that still count': `${n0(F.alive)} of 100` }) : ''; },
    code: () => `${source(Fix.weigh)}\n\n${source(Fix.quantile)}`,
    real: 'A real fire breaks more rules than a simulated one, so the weights are worked out again after every flight.',
  },



  watch: {
    title: 'Camera: adding up the evidence', span: [90, 91], file: 'watch.js',
    say: 'One picture is never an alarm. The same places are looked at again in the next picture, and the evidence is added up as logarithms of odds. Real smoke keeps scoring high. A cloud doesn\'t.',
    draw({ u }) {
      RIDGE.start(); const N = RIDGE.count; if (!RIDGE.done) return text(`the network has read ${RIDGE.seen.length} of ${N} pictures`, 14, 30, GRAY, 11.5);
      const E = EVIDENCE(), top = Math.max(8, ...E[0].odds), X = k => 44 + k * 340 / N, Y = L => 196 - (Math.max(-9, L) + 9) / (top + 9) * 172, n = Math.max(1, Math.min(N, Math.ceil(u * 1.4 * N)));
      line([[34, Y(Watch.ALARM)], [426, Y(Watch.ALARM)]], GREEN, 1.2, [4, 4]); text('alarm: 95% sure', 426, Y(Watch.ALARM) - 7, GREEN, 11, 'right'); line([[34, Y(0)], [426, Y(0)]], DIM, 1); text('50%', 28, Y(0) + 4, GRAY, 10, 'right');
      E.slice(0, 5).reverse().forEach((p, i, all) => { const c = i === all.length - 1 ? AMBER : GRAY; line([[X(0), Y(Watch.START)], ...p.odds.slice(0, n).map((L, k) => [X(k + 1), Y(L)])], c, c === AMBER ? 2.4 : 1.4); p.odds.slice(0, n).forEach((L, k) => dot(X(k + 1), Y(L), 2.4, c)); if (c === AMBER) text('smoke', X(n) + 7, Y(p.odds[n - 1]) + 4, c, 12, 'left', true); });
      text(`${N} real pictures, one after the other. Gray: other places it marked, mostly clouds and roofs.`, 14, 226, GRAY, 9.8);
    },
    live() { const k = RIDGE.done ? EVIDENCE()[0].odds.findIndex(L => L > Watch.ALARM) : -1; return facts({ 'pictures until the alarm, here': k < 0 ? '…' : k + 1, 'sure enough for an alarm': '95%', 'places it follows at once': RIDGE.done ? EVIDENCE().length : '…' }); },
    code: () => source(Watch.addUp),
    real: 'Adding up helps against clouds that move, but not against a roof that looks like smoke in every picture. A real system also learns what each camera sees on a normal day.',
  },

  geo: {
    title: 'Camera: from a pixel to the map', span: [91, 92], file: 'geo.js',
    say: 'Each pixel is a direction. The camera\'s line is very exact but has no distance, and the satellite has a place but a rough one. Weighted by their errors, the two give one spot.',
    draw({ u }) {
      const q = SPOT(), hi = Math.max(...q.line.map(p => p.ground), q.d.agl) + 150, lo = Math.min(...q.line.map(p => p.ground)) - 20, X = d => 24 + d / q.km * 352, Y = m => 150 - (m - lo) / (hi - lo) * 128, top = hAt(...q.d.p) + q.d.agl;
      const reach = top + Math.tan(q.hill * Math.PI / 180) * q.km * 1000, end = q.line.at(-1), v = Math.min(1, u * 2);
      g.fillStyle = 'rgba(200,205,210,.22)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(X(q.km) + i * 4, Y(end.ground + i * 34 * v), 5 + i * 2.2, 0, 7); g.fill(); }
      g.fillStyle = '#2b332c'; g.beginPath(); g.moveTo(24, 152); q.line.forEach(p => g.lineTo(X(p.d), Y(p.ground))); g.lineTo(X(q.km), 152); g.fill(); line(q.line.map(p => [X(p.d), Y(p.ground)]), '#7f8f80', 1.5);
      line([[X(0), Y(top)], [X(q.km * v), Y(top + (reach - top) * v)]], BLUE, 1.6); dot(X(0), Y(top), 4, BLUE); text('camera', 20, Y(top) - 9, INK, 11); dot(X(q.km), Y(end.ground), 4, RED);
      line([[X(q.km) + 1, Y(end.ground)], [X(q.km) + 1, Y(reach)]], RED, 2.5); text(`${n0(q.meters)} m hidden`, X(q.km) - 10, Y(reach) - 26, RED, 11.5, 'right', true);
      text('seen from above', 24, 176, GRAY, 10.5); const cx = 250, cy = 200, k = 88; g.strokeStyle = AMBER; g.lineWidth = 1.5; g.strokeRect(cx - 0.19 * k * 2, cy - 27, 0.38 * k * 2, 54); text('satellite pixel, 375 m', cx + 42, cy + 22, AMBER, 10.5); line([[24, cy + 4], [cx + 60, cy + 4]], BLUE, 1.6); text('camera line', 60, cy - 2, BLUE, 10.5);
      g.fillStyle = 'rgba(78,201,138,.5)'; g.beginPath(); g.ellipse(cx, cy + 4, 24, 3, 0, 0, 7); g.fill();
    },
    live() { const q = SPOT(); return facts({ 'direction and distance': `${q.look.az.toFixed(1)}°, ${q.km.toFixed(2)} km`, 'uncertainty across, along': `± ${n0(q.across * 1000)}, ${n0(q.spread * 1000)} m`, 'missed the real start by': `${n0(q.off)} m` }); },
    code: () => `${source(Geo.direction)}\n\n${source(Geo.pin)}`,
    real: 'With two camera towers the lines simply cross. The aim of the camera is checked against the sun, the stars and known hilltops, because a tenth of a degree is 7 meters at 4 kilometers.',
  },

  mast: {
    title: 'Wind: read it from the fire', span: [90, 93], file: 'windread.js',
    say: 'The wind sensor on the ridge is stuck. But the fire shows the wind too: it runs further downwind and uphill. A network looks at the shape and the hills, and says which wind must be behind it.',
    shape: once(() => bitmap(wind().seen.subarray(0, 225), 15, 15, v => (v ? heatColor(0.25 + v * 0.7) : [30, 34, 38]))),
    draw({ u }) {
      const w = wind(), v = Math.min(1, u * 1.8);
      picture(this.shape(), 16, 34, 150, 150); text(`the fire after ${LOOK} minutes`, 16, 24, INK, 11.5); text('brighter = burning longer', 16, 202, GRAY, 10.5);
      [128, 64, 32].forEach((n, i) => { const x = 192 + i * 24, h = 110 - i * 26; for (let k = 0; k < 12 - i * 3; k++) dot(x, 109 - h / 2 + k * h / (11 - i * 3), 2.6, `rgba(124,196,255,${0.25 + 0.75 * Math.abs(Math.sin(k * 7 + i * 3 + u * 12))})`); text(`${n}`, x, 178, GRAY, 10, 'center'); });
      const arrow = (cx, cy, q, color, k) => { const L = Math.hypot(q.x, q.y) || 1, dx = -q.x * k, dy = q.y * k; line([[cx - dx / 2, cy - dy / 2], [cx + dx / 2, cy + dy / 2]], color, 3); const e = [cx + dx / 2, cy + dy / 2], a = Math.atan2(dy, dx); line([[e[0] - 9 * Math.cos(a - 0.5), e[1] - 9 * Math.sin(a - 0.5)], e, [e[0] - 9 * Math.cos(a + 0.5), e[1] - 9 * Math.sin(a + 0.5)]], color, 3); return L; };
      arrow(300, 76, w.fire, GREEN, 3.4 * v); text(`${n0(Wind.speed(w.fire))} mph`, 344, 70, GREEN, 20, 'left', true); text('the network says', 344, 88, GRAY, 11);
      arrow(300, 160, MAST, RED, 3.4); text('2 mph', 344, 154, RED, 20, 'left', true); text('the sensor says', 344, 172, GRAY, 11);
    },
    live() { const w = wind(); return facts({ 'wind from': `${n0(Wind.from(w.fire))}°`, 'speed': `${n0(Wind.speed(w.fire))} mph`, 'how unsure it is': `± ${w.fire.off.toFixed(1)} mph` }); },
    code: () => source(Wind.readWind),
    real: 'It learned from simulated fires on these hills. It also says how sure it is, so the next step knows how much to trust it.',
  },

  patch: {
    title: 'The AI fixes its own code', span: [92, 94], file: 'windread.js',
    say: 'The forecast believed the sensor. So the AI writes a new version that compares the sensor with the fire, tests it on 200 other fires, and only then puts it live.',
    draw({ u }) {
      const A = tests[0](), B = tests[1](), step = Math.floor(u * 5.99), rows = [['The sensor and the fire disagree', `2 or ${n0(wind().mph)} mph?`], ['New code written', '6 lines'], ['Tested on other fires', `${n0(Math.min(1, Math.max(0, u * 6 - 2)) * A.n)} of ${A.n}`], ['Better in both tests', 'passed'], ['Live, old version kept ready', 'done']];
      rows.forEach(([a, b], i) => { const y = 12 + i * 23, on = step >= i; g.globalAlpha = on ? 1 : 0.35; text(on && step > i ? '✓' : '·', 18, y + 14, GREEN, 13, 'left', true); text(a, 38, y + 14, INK, 12.5); text(on ? b : '', 422, y + 14, GRAY, 12, 'right'); g.globalAlpha = 1; });
      const show = Math.min(1, Math.max(0, u * 6 - 2)), max = 19;
      text('average mistake in the wind, mph', 18, 148, GRAY, 11);
      [['sensor broken', A.stuck, B.stuck], ['sensor working', A.works, B.works]].forEach(([l, a, b], i) => { const y = 160 + i * 36; text(l, 18, y + 14, INK, 12); [[a, RED, 'old'], [b, GREEN, 'new']].forEach(([v, c, n], k) => { rect(122, y + k * 13, 250 * v / max * show, 9, c); text(`${n} ${(v * show).toFixed(1)}`, 130 + 250 * v / max * show, y + 9 + k * 13, c, 11); }); });
    },
    live() { const A = tests[0](), B = tests[1](); return facts({ 'test fires': A.n, 'mistake with a broken sensor': `${A.stuck.toFixed(1)} → ${B.stuck.toFixed(1)} mph`, 'with a working one': `${A.works.toFixed(1)} → ${B.works.toFixed(1)} mph` }); },
    code: () => `// before\n${source(Wind.windBefore)}\n\n// after, written by the AI\n${source(Wind.windAfter)}`,
    real: 'In a full system the AI writes, tests and rolls back its own changes, and the safety rules are code it can\'t touch.',
  },

  radio: {
    title: 'Radio: around the hills', span: [146, 152], file: 'net.js',
    say: 'The ridge tower burned down. Radio needs more than a clear line: it needs an oval of free air around it. The AI works out every link over the real hills, and sends messages hop by hop.',
    hop() { const c = frameAt(141.6).teams.find(x => x.id === 'E41').comms, n = c.hops.length - 1; return c.up ? { ...clearance(c.hops[n - 1], c.up[n - 1], c.hops[n], c.up[n], 80), n } : null; },
    draw(c) {
      const h = this.hop(); if (!h) return;
      const lo = Math.min(...h.line.map(p => p.ground)) - 10, hi = Math.max(...h.line.map(p => Math.max(p.ray + p.oval, p.ground))) + 20, X = p => 20 + p.u * 400, Y = m => 200 - (m - lo) / (hi - lo) * 160;
      g.fillStyle = 'rgba(124,196,255,.18)'; g.beginPath(); h.line.forEach((p, i) => (i ? g.lineTo(X(p), Y(p.ray + p.oval)) : g.moveTo(X(p), Y(p.ray)))); [...h.line].reverse().forEach(p => g.lineTo(X(p), Y(p.ray - p.oval))); g.fill();
      g.fillStyle = '#2b332c'; g.beginPath(); g.moveTo(20, 206); h.line.forEach(p => g.lineTo(X(p), Y(p.ground))); g.lineTo(420, 206); g.fill(); line(h.line.map(p => [X(p), Y(p.ground)]), '#7f8f80', 1.5);
      line(h.line.map(p => [X(p), Y(p.ray)]), BLUE, 1.5); const v = c.now / 1300 % 1, q = h.line[Math.floor(v * 80)]; dot(X(q), Y(q.ray), 4, INK);
      text('Relay on the hill', 20, 224, GRAY, 11); text('Ops center', 420, 224, GRAY, 11, 'right'); text('the oval that must stay free', W / 2, 20, BLUE, 11.5, 'center');
    },
    live() { const h = this.hop(); return h ? facts({ 'distance': `${h.km.toFixed(1)} km`, 'free part of the oval': `${n0(Math.min(1, Math.max(0, h.worst)) * 100)}%`, 'signal to spare': `${n0(signalLeft(h.km, h.worst))} dB` }) : ''; },
    code: () => source(signalLeft),
    real: 'If no path works, the message goes by satellite: slower, but always there.',
  },

  walk: {
    title: 'Behavior: how someone walks', span: [122, 141], file: 'intruder.js',
    say: 'The AI doesn\'t need to know who it is. It turns the person into a path and scores the movement: time close to the fence, standing still, turning back.',
    draw({ t }) {
      const X = p => (p[0] + 4.98) * 347, Y = p => (-1.84 - p[1]) * 560, w = WALKS.person, end = Math.min(141, t), r = behavior(personAt, 120, end), c = r.score >= ALARM ? RED : BLUE;
      line([[X(FENCE[3]), 0], [X(FENCE[3]), Y(FENCE[3])], [X(FENCE[2]), Y(FENCE[2])], [X(FENCE[2]), 0]], INK, 1.5); text('Power plant', X([-4.55, 0]), 18); text('fence', X(FENCE[3]) + 6, Y(FENCE[3]) - 6);
      const p = []; for (let s = w.from; s <= end; s += 0.25) { const q = personAt(s); if (q) p.push([X(q), Y(q)]); } line(p, c, 2.5); if (p.length) dot(...p.at(-1), 6, c);
      text(`${r.score}`, 422, HH - 40, c, 34, 'right', true); text(`of 100, alarm at ${ALARM}`, 422, HH - 20, GRAY, 11, 'right');
    },
    live({ t }) { const r = behavior(personAt, 120, Math.min(141, t)); return r.why.length ? r.why.slice(0, 3).map(([a, b]) => `<span><b>+${b}</b>${esc(a.charAt(0).toLowerCase() + a.slice(1))}</span>`).join('') : facts({ 'nothing unusual yet': '0' }); },
    code: () => source(behavior, /for \(let s = from/, /^ {2}}$/),
    real: 'Bigger systems follow the joints of the body and learn what normal looks like. In one test they were right 86% of the time on easy video, 61% on hard video.',
  },

  view: {
    title: 'Cameras: the best view', span: [131, 141], file: 'helpers.js',
    say: 'For every camera the AI checks distance, direction and whether a hill is in the way. Then the picture itself is checked: a live camera always has fresh noise, a replayed one repeats it.',
    list: keep(t => { const s = H.subjects(t).find(x => x.id === 'person'); return s ? H.rankCameras(t, s) : []; }),
    draw({ t }) {
      const L = this.list(Math.round(Math.min(141, Math.max(131, t)) * 2) / 2).slice(0, 4), q = grain();
      L.forEach((c, i) => { const y = 24 + i * 28; text(c.id, 16, y, i ? GRAY : INK, 12.5, 'left', !i); rect(62, y - 9, 200, 9, 'rgba(255,255,255,.07)'); rect(62, y - 9, 2 * c.score, 9, i ? GRAY : GREEN); text(c.score ? `${c.score}` : c.why, 272, y, i ? GRAY : GREEN, 11.5); });
      for (const [x, a, b, v, l, c] of [[16, q.a, q.b, q.live, 'live: new noise', GREEN], [228, q.a, q.a, q.copy, 'copy: same noise', RED]]) {
        const s = 5; for (let i = 0; i < 160; i++) for (const [arr, dx] of [[a, 0], [b, 92]]) { const n = Math.max(0, Math.min(255, 118 + arr[i] * 7)); rect(x + dx + (i % 16) * s, 138 + (i / 16 | 0) * s, s, s, `rgb(${n},${n},${n})`); }
        text(l, x, 206, c, 11.5); text(`match ${v.toFixed(2)}`, x, 222, INK, 11.5);
      }
    },
    live({ t }) { const L = this.list(Math.round(Math.min(141, Math.max(131, t)) * 2) / 2), q = grain(); return facts({ 'best camera': L[0]?.id || '', 'noise match, live picture': q.live.toFixed(2), 'noise match, replayed': q.copy.toFixed(2) }); },
    code: () => `${source(H.grainOf)}\n\n${source(H.sameGrain)}`,
    real: 'Light arrives as single photons, so two real pictures never have the same noise. Stronger cameras also sign every picture.',
  },

  follow: {
    title: 'Cameras: following someone', span: [134, 141], file: 'follow.js',
    say: 'The picture is three frames old and the motor needs time. A camera that aims at what it sees is always late. So it estimates the speed too, and aims at where the person will be.',
    draw({ u }) {
      const k = Math.floor(90 + u * 420), P2 = CHASE.map(q => q());
      P2.forEach((r, i) => { const x = 14 + i * 214, off = r.miss[k] / 640 * 198, c = i ? GREEN : RED; rect(x, 16, 198, 112, 'rgba(255,255,255,.05)'); line([[x + 99, 60], [x + 99, 84]], INK, 1); line([[x + 87, 72], [x + 111, 72]], INK, 1);
        g.save(); g.beginPath(); g.rect(x, 16, 198, 112); g.clip(); const px = x + 99 + off * 1.6; dot(px, 50, 7, c); rect(px - 6, 59, 12, 30, c); line([[px - 3, 88], [px - 6 + Math.sin(k / 3) * 5, 106]], c, 4); line([[px + 3, 88], [px + 6 - Math.sin(k / 3) * 5, 106]], c, 4); g.restore();
        text(i ? 'aims at the future' : 'aims at the picture', x, 146, c, 12, 'left', true); });
      const X = q => 14 + (q - 90) / 510 * 412, Y = m => 222 - m / 230 * 60; CHASE.forEach((q, i) => line(q().miss.slice(90, k).map((m, j) => [X(90 + j), Y(m)]), i ? GREEN : RED, 1.5)); text('miss, in pixels', 426, 232, GRAY, 10.5, 'right');
    },
    live() { const [a, b] = CHASE.map(q => q()); return facts({ 'usual miss, no prediction': `${n0(a.typical)} px`, 'with prediction': `${n0(b.typical)} px`, 'age of the picture': `${n0(LATE / 30 * 1000)} ms` }); },
    code: () => `${source(Motor, /step\(error/, /^  \}$/)}\n\n${source(chase)}`,
    real: 'Simulated with someone running past at 5 m/s, 60 m away, with a strong zoom. Real motors also have slack in the gears, so each camera is measured first.',
  },

  points: {
    title: 'Face: from a picture to numbers', span: [143, 146], file: 'eye.js',
    say: 'The night camera\'s picture goes through three stages of convolutions, then two layers of attention. What is left is a list of 256 numbers that describes this face and no other.',
    draw({ u }) {
      FACES.start(); const r = FACES.yard, v = Math.min(1, u * 1.5);
      FACES.sheet.draw(g, 15, 14, 48, 118, 118); text('the night camera', 14, 38, INK, 11.5);
      if (!r) return text('the network is loading', 14, 186, GRAY, 11);
      EDGES().forEach((m, k) => { g.globalAlpha = Math.min(1, Math.max(0.1, v * 4 - k / 6)); picture(m, 146 + (k % 2) * 40, 48 + (k / 2 | 0) * 40, 38, 38); }); g.globalAlpha = 1; text('first layer', 146, 38, INK, 11.5);
      const top = Math.max(...r.seen), s = 118 / 7;
      for (let k = 0; k < 49; k++) rect(14 + (k % 7) * s, 48 + (k / 7 | 0) * s, s, s, `rgba(255,181,71,${0.55 * v * r.seen[k] / top})`);
      r.list.slice(0, Math.ceil(256 * Math.max(0, v * 1.4 - 0.4))).forEach((q, i) => { const c = Math.max(-1, Math.min(1, q * 7)); rect(240 + (i % 16) * 11.6, 48 + (i / 16 | 0) * 9.8, 10, 8.2, c > 0 ? `rgba(124,196,255,${0.1 + c * 0.9})` : `rgba(255,181,71,${0.1 - c * 0.9})`); }); text('256 numbers', 240, 38, INK, 11.5);
      text('Amber on the face: where the last layer looks. This person was made by a computer.', 14, 224, GRAY, 10.5);
    },
    live: () => facts({ 'numbers that describe one face': 256, 'patches it compares': 49, 'accuracy it can reach, with enough data and training': '99%' }),
    code: () => source(namer, /const a = conv/, /x\.mul\(s, at/),
    real: 'Nobody in these pictures exists: a computer made every face. A real system learns from millions of photos, and has to prove it works equally well for everyone.',
  },

  compare: {
    title: 'Face: comparing two lists', span: [144, 147], file: 'vision.js',
    say: 'Two pictures of one person give lists that point the same way. So it measures the angle to each person on staff. Nobody is close enough, so all it can say is: not staff.',
    draw({ u }) {
      FACES.start(); const r = FACES.yard, cx = 86, cy = 196, L = 140, v = Math.min(1, u * 1.6);
      if (!r) return text('the network is loading', 14, 30, GRAY, 11);
      FACES.sheet.draw(g, 15, 14, 12, 56, 56); line([[cx, cy], [cx + L, cy]], INK, 2.5); text('this face', cx + L - 48, cy + 17, INK, 11);
      const need = Math.acos(FACES.need); g.fillStyle = 'rgba(78,201,138,.16)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, L, -need, 0); g.fill(); text('same person', cx + 58, cy - 16, GREEN, 10.5);
      r.scores.forEach(s => { const a = Math.acos(s.score); line([[cx, cy], [cx + Math.cos(a) * L * v, cy - Math.sin(a) * L * v]], RED, 2); });
      r.scores.forEach((s, i) => { const y = 40 + i * 54, x = 302; FACES.sheet.draw(g, s.k * 5, 250, y - 14, 44, 44); text(s.name, x, y, INK, 12); rect(x, y + 9, 92, 8, 'rgba(255,255,255,.08)'); rect(x, y + 9, 92 * Math.max(0.01, s.score) * v, 8, RED); rect(x + 92 * FACES.need, y + 5, 2, 16, INK); text(s.score.toFixed(2), 432, y + 17, GRAY, 12, 'right'); });
      text(`line: ${FACES.need.toFixed(2)} needed`, 250, 208, GRAY, 11);
    },
    live() { const r = FACES.yard; return facts(r ? { 'closest person on staff': r.best.score.toFixed(2), 'needed for a match': FACES.need.toFixed(2), 'answer': r.match ? 'staff' : 'not staff' } : { 'closest person on staff': '…' }); },
    code: () => `const alike = ${source(Vision.alike)};\n\n${source(Vision.faces, /const check = /, /^ {2}};$/)}`,
    real: 'How accurate it gets depends on the data, the training time and the budget. With enough of all three it can reach 99%.',
  },

  photo: {
    title: 'Face: a person or a photo', span: [149, 152], file: 'faces.js',
    say: 'The nose sticks out, so when a real head turns, it moves against the eyes. Paper is flat, so everything moves together. And paper never blinks.',
    draw({ now }) {
      if (!HEAD.ready || !TURN) return text('the picture is loading', 14, 30, INK, 11.5);
      const T = TURN.times, n = T.length, t = now / 1000 % TURN.loop, w = 190, y0 = 10; let i = n - 1; while (i && T[i] > t) i--;
      const j = (i + 1) % n, u = (t - T[i]) / ((j ? T[j] : TURN.loop) - T[i]), way = TURN.turn[i] + (TURN.turn[j] - TURN.turn[i]) * u;
      // The head: two pictures melt into each other, and the points sit where a second network found them.
      g.save(); g.beginPath(); g.roundRect(14, y0, w, w, 12); g.clip(); HEAD.draw(g, i, 14, y0, w, w); g.globalAlpha = u; HEAD.draw(g, j, 14, y0, w, w); g.globalAlpha = 1;
      TURN.points[i].forEach(([px, py], k) => { const [qx, qy] = TURN.points[j][k]; dot(14 + (px + (qx - px) * u) * w, y0 + (py + (qy - py) * u) * w, 1.7, BLUE); }); g.restore();
      // The same face on paper, held up and turned: in strips, so the far edge gets smaller, and the paper bends a little.
      const a = way * 0.66 + Math.sin(now / 430) * 0.012, cx = 331 + Math.sin(now / 610) * 1.2, cy = y0 + w / 2 + Math.sin(now / 520) * 1.1, W = 152, H = 176, N = 90, [sx, sy] = HEAD.spot(0);
      const strip = x => { const z = x * Math.sin(a) + 5 * Math.cos(x / W * Math.PI), k = 520 / (520 - z); return [cx + x * Math.cos(a) * k, k]; };
      const edge = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]].map(([x, y]) => { const [X, k] = strip(x); return [X, cy + y * k]; });
      g.save(); g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 20; g.shadowOffsetX = -way * 7; g.shadowOffsetY = 9; g.fillStyle = '#e9e6df'; g.beginPath(); edge.forEach(([x, y], q) => (q ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.restore();
      for (let q = 0; q < N; q++) {
        const m = q / N * (W - 14), x = m - W / 2 + 7, [X, k] = strip(x), [X2] = strip(x + (W - 14) / N); if (X2 <= X) continue;
        g.drawImage(HEAD.img, sx + q / N * 352, sy, 352 / N, 352, X, cy + (7 - H / 2) * k, X2 - X + (q < N - 1 ? 0.8 : 0), (W - 14) * k);
      }
      // One soft light over the whole sheet, and a shine that slides across it.
      const light = g.createLinearGradient(edge[0][0], 0, edge[1][0], 0), dim = 0.10 + 0.14 * Math.abs(way), at = Math.max(0.12, Math.min(0.88, 0.5 - a * 1.1)); light.addColorStop(0, `rgba(8,12,20,${dim + 0.10 * way})`); light.addColorStop(at - 0.12, `rgba(8,12,20,${dim * 0.6})`); light.addColorStop(at, 'rgba(255,255,255,.13)'); light.addColorStop(at + 0.12, `rgba(8,12,20,${dim * 0.6})`); light.addColorStop(1, `rgba(8,12,20,${dim - 0.10 * way})`);
      g.fillStyle = light; g.beginPath(); edge.forEach(([x, y], q) => (q ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
      for (const [px, py] of TURN.points[0]) { const [X, k] = strip((px - 0.5) * (W - 14)); dot(X, cy + (-H / 2 + 7 + py * (W - 14)) * k, 1.6, AMBER); }
      text('a real head: the nose moves', 14 + w / 2, 221, GREEN, 12, 'center'); text('a photo: it all moves together', 331, 221, RED, 12, 'center');
    },
    live() { const s = Faces.PEOPLE[2].shape; return facts({ 'nose moves, real head': `${n0(Faces.turnShift(s, 0.25, false) * 100)}%`, 'nose moves, photo': `${n0(Faces.turnShift(s, 0.25, true) * 100)}%`, 'needed': `${n0(Faces.LIVE * 100)}%` }); },
    code: () => source(Faces.turnShift),
    real: 'Phones add a depth sensor: thousands of infrared dots that measure the shape. A good mask fools this simple test, but not that one.',
  },

  seal: {
    title: 'Proof: a chain nobody can edit', span: [160, 167], file: 'physics.js',
    say: 'Every entry gets a fingerprint, made from its own words and the fingerprint before it. Change one word and every fingerprint after it is different.',
    draw({ t, u }) {
      sealTonight(t); const bad = u > 0.5, H2 = bad ? chain.bad : chain.good;
      chain.rows.slice(0, 5).forEach((r, i) => { const y = 14 + i * 43, broken = bad && i >= 1; rect(14, y, W - 28, 36, broken ? 'rgba(255,90,78,.12)' : 'rgba(255,255,255,.045)'); rect(14, y, 3, 36, broken ? RED : GREEN); const s = bad && i === 1 ? r.replace('fence', 'gate') : r; text(s.length > 62 ? `${s.slice(0, 61)}…` : s, 26, y + 15, INK, 11); g.fillStyle = broken ? RED : GREEN; g.font = '10.5px "JetBrains Mono", monospace'; g.fillText((H2[i] || '').slice(0, 48), 26, y + 29); });
    },
    live: ({ u }) => facts({ 'entries sealed': chain.rows.length, 'one word changed': u > 0.5 ? 'fence → gate' : 'no', 'fingerprints that still fit': u > 0.5 ? `1 of ${chain.rows.length}` : `${chain.rows.length} of ${chain.rows.length}` }),
    code: () => `${source(P.seal)}\n\n${source(sha256)}`,
    real: 'The last fingerprint is also stored somewhere else, so the owner of the log can\'t quietly rebuild it.',
  },

  merkle: {
    title: 'Proof: one entry, not the whole log', span: [163, 167], file: 'merkle.js',
    say: 'A judge may need one line of the log, not all of it. So the fingerprints are joined in pairs, like a tournament, up to one root. A handful of fingerprints then prove that one line was there.',
    draw({ u }) {
      plantTree(); if (!(TREE.n > 0)) return; const S2 = TREE.steps, n = S2.length, v = Math.min(n, Math.floor(u * 1.4 * (n + 1)));
      text(TREE.text.length > 66 ? `${TREE.text.slice(0, 65)}…` : TREE.text, 14, 226, INK, 11.5); g.font = '10px "JetBrains Mono", monospace';
      let x = 60, y = 200; dot(x, y, 5, GREEN);
      S2.forEach((q, i) => { const nx = x + 34, ny = y - 164 / n, on = i < v, sx = x + (q.right ? 58 : 58), c = on ? GREEN : DIM; line([[x, y], [nx, ny]], c, 2); line([[sx, y], [nx, ny]], on ? BLUE : DIM, 1.4); dot(sx, y, 4, on ? BLUE : DIM); g.textAlign = 'left'; g.font = '10px "JetBrains Mono", monospace'; g.fillStyle = on ? BLUE : GRAY; if (sx < 300) g.fillText((q.left || q.right).slice(0, 12), sx + 9, y + 4); x = nx; y = ny; dot(x, y, 4, c); });
      text(v >= n ? 'root: it fits' : 'root', x + 10, y - 4, v >= n ? GREEN : GRAY, 12, 'left', true);
    },
    live: () => (TREE.n > 0 ? facts({ 'entries in tonight\'s log': TREE.n, 'fingerprints needed': TREE.steps.length, '"closed" changed to "opened"': TREE.bad ? 'still fits' : 'no longer fits' }) : ''),
    code: () => `${source(Tree.root)}\n\n${source(Tree.proof)}\n\n${source(Tree.check)}`,
    real: 'This is RFC 9162, the method that keeps the web\'s security certificates honest.',
  },

  gap: {
    title: 'Next time: the weakest way in', span: [178, 184], file: 'helpers.js',
    say: 'The AI tries every path on foot to the control building and finds the one cameras are least likely to see. Then it tries 24 places for a new camera and keeps the best.',
    draw({ u }) {
      const w = weak(), r = u > 0.5 ? w.after : w.now, G = H.GRID_INFO, k = 2.6, ox = 14, oy = 14, X = p => ox + (p[0] - G.X0) / G.W * k, Y = p => oy + (G.NY * G.W - (p[1] - G.Y0)) / G.W * k;
      rect(ox, oy, G.NX * k, G.NY * k, 'rgba(255,255,255,.03)');
      r.cost.forEach((v, i) => { const a = Math.min(0.55, v * 0.55); if (a > 0.01) rect(ox + (i % G.NX) * k, oy + (G.NY - 1 - (i / G.NX | 0)) * k, k, k, `rgba(124,196,255,${a})`); });
      line([...FENCE, FENCE[0]].map(p => [X(p), Y(p)]), INK, 1.4); line(r.path.map(p => [X(p), Y(p)]), RED, 2.2, [5, 4]);
      if (u > 0.5) dot(X(w.best.cam.p), Y(w.best.cam.p), 5, GREEN);
      const pc = v => (v > 0.995 ? 'over 99%' : `${n0(v * 100)}%`);
      text('chance to be seen', 262, 40, GRAY, 11.5); text(pc(w.now.seen), 262, 72, w.now.seen < 0.7 ? RED : INK, 26, 'left', true); text('tonight', 262, 90, GRAY, 11.5);
      if (u > 0.5) { text(pc(w.after.seen), 262, 134, GREEN, 26, 'left', true); text('with one new camera', 262, 152, GRAY, 11.5); }
      text('blue: seen by cameras', 262, 188, BLUE, 11); text('red: the weakest way', 262, 204, RED, 11);
    },
    live() { const w = weak(); return facts({ 'squares of ground': n0(H.GRID_INFO.NX * H.GRID_INFO.NY), 'places tried for a camera': w.best.tried, 'weakest side tonight': w.now.side }); },
    code: () => source(H.bestNewCamera),
    real: 'Security engineers call this adversary path analysis.',
  },
};

// ---------- showing a card ----------
// How its network is trained, or how a full system is built, in words and a few lines of the training script.
const training = D => `<div class="more"><b>${D.train ? 'How we train it' : 'How we build it'}</b><p>${esc(D.train || D.build)}</p>${D.py ? `<pre>${paintCode(D.py)}</pre>` : ''}</div>`;
// Fills `el` with a card. `part` is what the voice talks about now: 'see', 'code' or 'more'.
export function mountCard(el, id, { long = false } = {}) {
  const c = CARDS[id], D = DEEP[id];
  el.innerHTML = `<h2>${esc(c.title)}</h2>
    <canvas class="see" role="img" aria-label="${esc(c.say)}"></canvas>
    ${long ? `<p class="say">${esc(c.say)}</p>` : ''}
    <div class="live"></div>
    <div class="code"><span>${esc(c.file)}</span><pre>${paintCode(c.code())}</pre></div>
    ${training(D)}
    ${long ? `<p class="real">${esc(c.real)}</p>` : ''}`;
  const cv = el.querySelector('canvas'), live = el.querySelector('.live');
  let last = '', lastAt = 0;
  return {
    id,
    part(p) { el.dataset.part = p; },
    draw(t, u, now = performance.now()) {
      if (!cv.clientWidth) return; // out of sight, as on a phone while the map is up
      const k = Math.min(3, (devicePixelRatio || 1) * Math.max(1, cv.clientWidth / W));
      if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(HH * k); }
      g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, HH);
      const x = { t, u: Math.max(0, u), now, f: frameAt(t) }; // the first picture can be a moment early
      c.draw(x);
      if (now - lastAt > 200) { lastAt = now; const h = c.live(x); if (h !== last) { live.innerHTML = h; last = h; } }
    },
  };
}
