// How each part works. One card per idea: a live picture of the signal, tonight's
// numbers, the formula, and the source of the function that just ran. The story
// shows them one by one next to the map; the page "How it works" shows them all.

import { frameAt, SIM } from './engine.js';
import * as P from './physics.js';
import * as H from './helpers.js';
import * as Faces from './faces.js';
import { drawFeed } from './feeds.js';
import { Fusion } from './fusion.js';
import { solve } from './tdoa.js';
import { behavior, personAt, WALKS, ALARM } from './intruder.js';
import { rothermel, atFlame, stretch, speedToward, IGNITE_T, IGNITION, WIND, MOISTURE } from './fire.js';
import { members, accumulate, runEnsemble } from './ensemble.js';
import { TRIALS, WINNER, PROGRAMS, eta, PEOPLE as RESIDENTS } from './evac.js';
import * as Wind from './windread.js';
import * as Flicker from './flicker.js';
import * as Sky from './sky.js';
import { conv, dense } from './nn.js';
import { route, clearance, signalLeft, MHZ } from './net.js';
import { DEVICES, FENCE, place } from './world.js';
import { tex } from './tex.js';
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
export function forecast() { const w = wind(); return runEnsemble(k => { runs = k; }, { from: w.from, mph: w.mph }, ORDER()).then(e => { ens = e; return e; }); }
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
  ['Radar', 'drone, bird or nothing', BLUE, n0(Flicker.size())], ['Satellite', 'a new fire, or a false flash', AMBER, n0(Sky.size())], ['Wind', 'read from the shape of the fire', GREEN, n0(Wind.size())], ['Face', 'staff, or not staff', PINK, n0(Faces.size())],
  ['Code', 'fixes its own wind reading', INK, '6 lines'], ['Plan', 'writes the evacuation', INK, `${PROGRAMS.length} versions`],
]);
const NET_SIZE = () => Flicker.size() + Sky.size() + Wind.size() + Faces.size();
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
const mug = (() => { const seen = new Map(); return (pic, rough) => { const k = pic; if (!seen.has(k)) seen.set(k, bitmap(pic, 48, 48, v => [v, v, v])); const c = seen.get(k); if (!rough) return c; const s = canvas(); s.width = s.height = 9; s.getContext('2d').drawImage(c, 0, 0, 9, 9); return s; }; })();
// What the three layers see in the yard picture: a few of their filters.
const layers = once(() => { const out = []; Faces.embed(Faces.CHECKS.yard.pic, (x, side) => { const D = x.length / side / side; out.push(Array.from({ length: 6 }, (_, k) => { const d = Math.floor(k * D / 6), v = Array.from({ length: side * side }, (_, i) => x[i * D + d]), hi = Math.max(...v, 0.01); return bitmap(v, side, side, q => [q / hi * 124, q / hi * 196, 24 + q / hi * 231]); })); }); return out; });
const numbers = (list, x, y, n = 128, s = 11) => list.slice(0, n).forEach((q, i) => { const c = Math.max(-1, Math.min(1, q * 5)); rect(x + (i % 16) * s, y + (i / 16 | 0) * s, s - 1.5, s - 1.5, c > 0 ? `rgba(124,196,255,${0.12 + c * 0.88})` : `rgba(255,181,71,${0.12 - c * 0.88})`); });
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

// The trained networks. Nothing can be checked before they are here.
export const loadAI = () => Promise.all([Wind.loadWind(), Flicker.loadFlicker(), Faces.loadFaces(), Sky.loadSky()]);

// Works out the slow answers one at a time while nobody is waiting for them.
export function warmUp() {
  const L = [roads, ECHOES, wind, ...tests, grain, weak, () => CARDS.sound.data(), () => smoke(4)];
  const next = () => { const f = L.shift(); if (!f) return; f(); setTimeout(next, 60); };
  setTimeout(next, 400);
}

// ---------- the cards ----------
export const CARDS = {
  steps: {
    title: 'AI in every part', span: [1, 3], file: 'nn.js',
    say: 'Each sense has its own small trained network, next to the physics. Together they see the drones, the fire, the wind and the face. The AI also writes code: the evacuation plan, and the fix for a broken sensor.',
    draw({ now }) {
      const on = Math.floor(now / 1100) % NETS().length;
      NETS().forEach(([a, b, c, n], i, all) => { const hgt = 216 / all.length, y = 8 + i * hgt, lit = i === on; g.globalAlpha = lit ? 1 : 0.6; rect(14, y, W - 28, hgt - 6, lit ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.04)'); rect(14, y, 3, hgt - 6, c); text(a, 28, y + hgt / 2 + 1, INK, 12.5, 'left', true); text(b, 100, y + hgt / 2 + 1, GRAY, 12); text(n, W - 26, y + hgt / 2 + 1, c, 12, 'right'); g.globalAlpha = 1; });
    },
    live: () => facts({ 'learned numbers in your browser': n0(NET_SIZE()), 'networks': NETS().length - 2, 'programs the AI wrote': PROGRAMS.length + 1 }),
    math: 'y = σ ( W x + b )', key: 'One layer of a network. x goes in, W and b are the numbers it learned, and σ turns negative results into 0. Every network here is a few of these in a row.',
    code: () => source(dense),
    real: 'All of it runs on your own device, with no server. A full system runs bigger networks on the cameras, drones and radars themselves.',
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
    math: 'R = \\frac{c \\, f_b}{2 S}', key: 'R distance, c speed of light, f<sub>b</sub> gap in pitch, S how fast the pitch rises (150 MHz in a thousandth of a second). It tells apart things 1 m from each other.',
    code: () => source(P.distances),
    real: 'Real drone radars also read the flicker of the blades (micro-Doppler), because drones and birds are the same size.',
  },

  flicker: {
    title: 'Radar: a drone or a bird?', span: [14, 18], file: 'flicker.js',
    say: 'A drone and a bird are the same size on radar. But rotor blades flash hundreds of times a second and wings swing slowly. That moves the pitch of the echo, and a small trained network sees the difference.',
    pics: once(() => ECHOES().map(e => bitmap(e.pic, 32, 32, v => heatColor((v + 0.4) / 3.4)))),
    draw({ u }) {
      const E = ECHOES(), v = Math.min(1, u * 1.8);
      E.forEach((e, i) => { const x = 14 + i * 106, i0 = e.says.indexOf(Math.max(...e.says)); picture(this.pics()[i], x, 30, 94, 94); text(i < 2 ? 'close by' : 'far away, faint', x, 20, GRAY, 11);
        Flicker.KINDS.forEach((k, j) => { const y = 140 + j * 21; text(k, x, y + 9, j === i0 ? INK : GRAY, 10.5); rect(x + 46, y + 1, 48, 8, 'rgba(255,255,255,.07)'); rect(x + 46, y + 1, 48 * e.says[j] * v, 8, j === i0 ? (j ? BLUE : RED) : GRAY); });
        text(`${n0(e.says[i0] * 100)}% ${Flicker.KINDS[i0]}`, x, 218, i0 ? BLUE : RED, 13, 'left', true); });
    },
    live: () => facts({ 'numbers in the network': n0(Flicker.size()), 'right on 4,000 new echoes': '95%', 'learned from': '60,000 echoes' }),
    math: 'f_d = \\frac{2 v}{λ} \\quad y = σ ( W \\ast x + b )', key: 'Left: speed v moves the pitch by f<sub>d</sub>, and the tip of a blade moves fast. Right: a small window of learned weights W slides over the picture x and looks for one pattern.',
    code: () => `${source(Flicker.tell)}\n\n${source(conv)}`,
    real: 'The echoes are simulated, and 95% holds while the noise is up to 10 times stronger than the echo. Fainter than that, the network was right 71% of the time and a fixed rule 60%.',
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
    math: 'f_k = k \\cdot \\frac{N \\cdot \\text{RPM}}{60}', key: 'N blades, RPM turns per minute, k = 1, 2, 3… A Fourier transform splits one second of sound into its notes.',
    code: () => source(H.listen, /let best = /, /^ {2}}$/),
    real: 'Microphones only reach about 30 to 140 m, less in wind. They back up the radar, they don\'t replace it.',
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
    math: 'd^2 = ( z - x )^T S^{-1} ( z - x )', key: 'z the dot, x where the drone should be, S how unsure both are. The Hungarian algorithm then finds the set of matches with the smallest total surprise.',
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
    math: 'c ( t_i - t_0 ) = | x - p_i | - | x - p_0 |', key: 'x the pilot, p the antennas, t when each heard it. Guess x, see how wrong the time gaps are, correct the guess, repeat.',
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
    math: 'B ( λ , T ) = \\frac{2 h c^2}{λ^5} \\cdot \\frac{1}{e^{h c / λ k T} - 1}', key: 'Planck\'s law: how brightly something of temperature T glows at the color λ. A big gap between the two colors means fire.',
    code: () => `${source(P.glow)}\n\n${source(P.pixelTemp)}`,
    real: 'NASA\'s VIIRS does this on three satellites. New ones are built to see fires of 5 by 5 m, every 20 minutes.',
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
    live: () => facts({ 'of the false alarms thrown away': '94%', 'of the real fires kept': '90%', 'real fires it learned from': n0(Sky.LEARNED) }),
    math: '\\text{fire} = σ ( W \\cdot [ T_{3.9} - T_{11} , \\, Δ_5 T , \\, Δ_{15} T ] )', key: 'A flame is much brighter at 3.9 micrometers than at 11. T is how warm a pixel looks, and Δ what changed in 5 and 15 minutes.',
    code: () => `${source(Sky.clues)}\n\n${source(Sky.fireIn)}`,
    real: 'Tested on ten days of 2026: 278 fires that kept burning, and the flashes seen only once, which are 16 times as many. NOAA\'s own certainty label, used to throw away as many, keeps 65% of the fires.',
  },

  smoke: {
    title: 'Camera: smoke or fog', span: [90, 96], file: 'helpers.js',
    say: 'The camera compares the picture with one from before. Fog fades the whole picture in one simple way, so the code works that out and removes it. Smoke is the one patch it can\'t explain.',
    draw({ u }) {
      const m = 4 + Math.round(u * 14), r = smoke(m), k = H.GX, q = H.GY, X = W / k, Y = HH / q;
      g.drawImage(r.now, 0, 0, W, HH);
      if (r.smoke) { for (const c of r.cells) rect((c % k) * X, (c / k | 0) * Y, X, Y, 'rgba(255,181,71,.28)'); const [a, b, c, d] = r.box; g.strokeStyle = AMBER; g.lineWidth = 2; g.strokeRect(a * X, b * Y, (c - a) * X, (d - b) * Y); }
      text(`${m} minutes after it started`, 10, HH - 10, INK, 11.5);
    },
    live({ u }) { const r = smoke(4 + Math.round(u * 14)); return facts({ 'patch that fog can\'t explain': `${r.cells.length} of ${H.GX * H.GY} squares`, 'answer': r.smoke ? 'smoke' : 'clear' }); },
    math: '\\text{now} = a \\cdot \\text{before} + b + \\text{smoke}', key: 'a is contrast and b is haze, the same for the whole picture. What is left over is new, and joins into one patch.',
    code: () => source(H.findSmoke, /let gain = 1/, /^ {2}}$/),
    real: 'Real systems add a network trained on thousands of fires. One, tested by the power industry, found 85% of test fires within 10 minutes.',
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
    math: 'R = \\frac{I_R \\, ξ \\, ( 1 + φ_w + φ_s )}{ρ_b \\, ε \\, Q_{ig}}', key: 'Rothermel, 1972. Top: heat of the fire, the share that reaches the next bush, wind and slope. Bottom: how much brush there is to heat, and the heat that lights it.',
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
    math: 'P ( x ) = \\frac{1}{N} \\sum_{k=1}^{N} [ T_k ( x ) \\le t ]', key: 'Of N fires, the share that reach the place x before the time t.',
    code: () => `${source(members)}\n\n${source(accumulate)}`,
    real: 'The US system, FSPro, ran 120 to 5,024 fires for each real one, and was checked against 91 of them.',
  },

  power: {
    title: 'Power: test it before it breaks', span: [96, 103], file: 'physics.js',
    say: 'Nobody can tell electricity which way to go. It splits over every path, by how hard each one is. So the AI solves the grid for each option before it touches a switch.',
    data: once(() => [['Now', ['L1', 'L2']], ['The fire takes the line', ['L2']], ['Switch closed first', ['L2', 'L3']]].map(([name, on]) => ({ name, on, ...P.powerFlow(on) }))),
    draw({ now, u }) {
      const pos = { gen: [22, 150], ssn: [54, 62], ssr: [118, 118] };
      this.data().forEach((o, i) => {
        const x = 8 + i * 144, at = n => [x + pos[n][0], pos[n][1]], lit = i === Math.min(2, Math.floor(u * 3.2)); g.globalAlpha = lit ? 1 : 0.5;
        rect(x, 12, 136, 212, 'rgba(255,255,255,.035)'); text(o.name, x + 68, 32, INK, 11.5, 'center', true);
        for (const [id, a, b] of [['L1', 'gen', 'ssr'], ['L2', 'gen', 'ssn'], ['L3', 'ssn', 'ssr']]) {
          const mw = o.flow[id], A = at(a), B = at(b); line([A, B], mw ? BLUE : id === 'L1' ? 'rgba(255,90,78,.7)' : DIM, mw ? 1.5 + Math.abs(mw) / 9 : 1.5, mw ? [] : [4, 4]);
          if (mw) { const v = (now / 1500 + i * 0.3) % 1; dot(A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v, 3, INK); }
        }
        dot(...at('gen'), 7, AMBER); dot(...at('ssn'), 6, GREEN); dot(...at('ssr'), 6, o.dark.includes('ssr') ? RED : GREEN);
        text('Plant', at('gen')[0] - 8, 172, GRAY, 10.5); text('Hospital', x + 116, 138, GRAY, 10.5, 'center');
        text(o.dark.length ? 'hospital goes dark' : 'hospital has power', x + 68, 208, o.dark.length ? RED : GREEN, 11.5, 'center'); g.globalAlpha = 1;
      });
    },
    live() { const [a, , c] = this.data(); return facts({ 'the hospital\'s side uses': `${a.need.ssr.toFixed(1)} MW`, 'line 1 carries now': `${a.flow.L1.toFixed(1)} MW`, 'after the switch, by the north': `${c.flow.L3.toFixed(1)} MW` }); },
    math: 'P_{mn} = \\frac{θ_m - θ_n}{x_{mn}}', key: 'The power on a line is the difference in angle between its ends, divided by its reactance x. One equation for each substation, solved together.',
    code: () => source(P.powerFlow, /const M = free/, /const angle/),
    real: 'Grid operators run the same test for every line, all day. It is called N-1: losing any one thing must not turn off the lights.',
  },

  road: {
    title: 'Roads: the truck against the fire', span: [93, 100], file: 'physics.js',
    say: 'Every road has two times: when the truck gets there, and when the fire does. The AI compares both on every road, and only uses roads where the crew stays at least 10 minutes ahead.',
    draw({ u }) {
      const R = roads(), max = 28, v = Math.min(1, u * 1.6);
      R.forEach((r, i) => { const y = 50 + i * 88, bad = r.lead < 10; text(r.name, 20, y, INK, 13.5, 'left', true); text(`${r.km.toFixed(1)} km`, W - 20, y, GRAY, 12, 'right'); rect(20, y + 12, W - 40, 18, 'rgba(255,255,255,.06)'); rect(20, y + 12, (W - 40) * Math.min(1, r.lead / max) * v, 18, bad ? RED : GREEN); text(`${n0(r.lead)} minute${n0(r.lead) === '1' ? '' : 's'} ahead of the fire`, 20, y + 48, bad ? RED : GREEN, 12); });
      const x = 20 + (W - 40) * 10 / max; line([[x, 56], [x, 178]], INK, 1.2, [4, 4]); text('10 minutes needed', x + 6, 220, GRAY, 11);
    },
    live() { const [a, b] = roads(); return facts({ 'short road': `${n0(a.lead)} min ahead`, 'long road': `${n0(b.lead)} min ahead`, 'the AI takes': b.name }); },
    math: 't_{fire} ( e ) - t_{crew} ( e ) \\ge 10 \\, \\text{min}', key: 'Dijkstra\'s algorithm finds the fastest route, using only the roads e that pass this test.',
    code: () => source(P.headStart),
    real: 'The 10 minutes are a fixed rule, not something a network learned, so people can read it and test it.',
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
    live() { const w = wind(); return facts({ 'numbers in the network': n0(Wind.size()), 'wind from': `${n0(Wind.from(w.fire))}°`, 'usually off by about': `${w.fire.off.toFixed(1)} mph` }); },
    math: '\\text{wind} = W_4 \\, σ ( W_3 \\, σ ( W_2 \\, σ ( W_1 x ) ) )', key: 'x is the picture of the fire and the hills, 451 numbers. Each W is a table of learned weights, and σ turns negative numbers into 0.',
    code: () => source(Wind.readWind),
    real: 'It learned from 172,000 simulated fires on these hills. On 8,000 it had never seen, half of its answers were less than 0.6 mph and 1 degree off.',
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
    math: '\\text{wind} = \\frac{m / s_m^2 + f / s_f^2}{1 / s_m^2 + 1 / s_f^2}', key: 'When both make sense, it takes an average of the sensor m and the fire f. The one that is usually less wrong, with a smaller s, counts more.',
    code: () => `// before\n${source(Wind.windBefore)}\n\n// after, written by the AI\n${source(Wind.windAfter)}`,
    real: 'Claude wrote this fix while we built the demo. The tests run in your browser now. In a full system the AI writes, tests and rolls back its own changes, and the safety rules are code it can\'t touch.',
  },

  leave: {
    title: 'Evacuation: AI writes the plan', span: [95, 125], file: 'evac.js',
    say: 'The plan is a small program: which door to knock on next, and which road each car takes. The AI writes one, drives all 916 cars through it against 100 fires, reads the score, and writes a better one.',
    draw({ u }) {
      if (!TRIALS.length) { text(`${runs} of 100 fires so far`, W / 2, 110, INK, 15, 'center', true); return; }
      const n = Math.min(8, 1 + Math.floor(u * 11)), hi = Math.max(...TRIALS.map(t => t.people));
      TRIALS.slice(0, n).forEach((t, i) => { const y = 10 + i * 25, last = t === WINNER, c = last ? GREEN : t.kept ? '#9fb8a9' : 'rgba(255,90,78,.75)'; text(`${i + 1}`, 14, y + 14, GRAY, 11); text(t.prog.name, 30, y + 14, t.kept ? INK : GRAY, 12, 'left', last); rect(240, y + 5, 130 * t.people / hi, 10, c); text(t.people.toFixed(1), 248 + 130 * t.people / hi, y + 15, c, 12, 'left', last); });
      text('people the fire would reach, average of 100 fires. Red: thrown away.', 14, 226, GRAY, 11);
    },
    live() { return TRIALS.length ? facts({ 'people reached, first program': TRIALS[0].people.toFixed(1), 'best program': WINNER.people.toFixed(1), 'cars driven in the tests': n0(TRIALS.length * 916) }) : ''; },
    math: 'π^\\ast = \\text{least} \\, \\frac{1}{N} \\sum_{k=1}^{N} \\text{reached} ( π , s_k )', key: 'π is a program, s one of the N = 100 fires. Keep the program that leaves the fewest people in reach of the fire.',
    code: () => `// version 1\nknock = ${source(PROGRAMS[0].knock)}\nleave = ${source(PROGRAMS[0].leave)}\n\n// version ${PROGRAMS.indexOf(WINNER?.prog) + 1 || 8}, the best one\nknock = ${source((WINNER?.prog || PROGRAMS[7]).knock)}\nleave = ${source((WINNER?.prog || PROGRAMS[7]).leave)}\n\n// minutes to get out by a road\n${source(eta)}`,
    real: `Claude wrote these eight programs; your browser drives them now. Google\'s AlphaEvolve works the same way and saves 0.7% of the computing power of all its data centers. ${n0(RESIDENTS)} people live here.`,
  },

  radio: {
    title: 'Radio: around the hills', span: [146, 152], file: 'net.js',
    say: 'The ridge tower burned down. Radio needs more than a clear line: it needs an oval of free air around it. The AI works out every link over the real hills, and sends messages hop by hop.',
    hop({ t }) { const c = frameAt(Math.min(159, Math.max(140, t))).teams.find(x => x.id === 'E41').comms, n = c.hops.length - 1; return c.up ? { ...clearance(c.hops[n - 1], c.up[n - 1], c.hops[n], c.up[n], 80), n } : null; },
    draw(c) {
      const h = this.hop(c); if (!h) return;
      const lo = Math.min(...h.line.map(p => p.ground)) - 10, hi = Math.max(...h.line.map(p => Math.max(p.ray + p.oval, p.ground))) + 20, X = p => 20 + p.u * 400, Y = m => 200 - (m - lo) / (hi - lo) * 160;
      g.fillStyle = 'rgba(124,196,255,.18)'; g.beginPath(); h.line.forEach((p, i) => (i ? g.lineTo(X(p), Y(p.ray + p.oval)) : g.moveTo(X(p), Y(p.ray)))); [...h.line].reverse().forEach(p => g.lineTo(X(p), Y(p.ray - p.oval))); g.fill();
      g.fillStyle = '#2b332c'; g.beginPath(); g.moveTo(20, 206); h.line.forEach(p => g.lineTo(X(p), Y(p.ground))); g.lineTo(420, 206); g.fill(); line(h.line.map(p => [X(p), Y(p.ground)]), '#7f8f80', 1.5);
      line(h.line.map(p => [X(p), Y(p.ray)]), BLUE, 1.5); const v = c.now / 1300 % 1, q = h.line[Math.floor(v * 80)]; dot(X(q), Y(q.ray), 4, INK);
      text('Relay on the hill', 20, 224, GRAY, 11); text('Ops center', 420, 224, GRAY, 11, 'right'); text('the oval that must stay free', W / 2, 20, BLUE, 11.5, 'center');
    },
    live(c) { const h = this.hop(c); return h ? facts({ 'distance': `${h.km.toFixed(1)} km`, 'free part of the oval': `${n0(Math.min(1, Math.max(0, h.worst)) * 100)}%`, 'signal to spare': `${n0(signalLeft(h.km, h.worst))} dB` }) : ''; },
    math: 'r = \\sqrt{ \\frac{λ \\, d_1 d_2}{d_1 + d_2} }', key: `r is how wide the oval is at a point d<sub>1</sub> from one end and d<sub>2</sub> from the other. At ${MHZ} MHz the wave λ is 33 cm long.`,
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
    math: '\\text{score} = 8 \\, t_{near} + 40 \\, t_{still} + 20 \\, n_{turns}', key: 'Minutes near the fence, minutes standing still, and times turned back. Each part has a limit. It only decides where to look, never who is guilty.',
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
    math: 'ρ = \\frac{ \\sum a_i b_i }{ \\sqrt{ \\sum a_i^2 \\sum b_i^2 } }', key: 'a and b are the noise of two pictures. Near 0 the noise is new, so the camera is live. At 1 it is a copy.',
    code: () => `${source(H.grainOf)}\n\n${source(H.sameGrain)}`,
    real: 'Light arrives as single photons, so two real pictures never have the same noise. Stronger cameras also sign every picture.',
  },

  points: {
    title: 'Face: from a picture to numbers', span: [143, 146], file: 'faces.js',
    say: 'A trained network looks at the picture in three layers. The first sees edges and light, the next sees shapes, the last sees how a face is built. What is left is a list of 128 numbers.',
    draw({ u }) {
      const { list, pic } = Faces.CHECKS.yard, L = layers(), v = Math.min(1, u * 1.5);
      picture(mug(pic, true), 14, 62, 92, 92); text('the camera', 14, 52, INK, 11.5); text('blurred: we don\'t', 14, 172, GRAY, 10.5); text('know this person', 14, 186, GRAY, 10.5);
      L.forEach((maps, i) => { g.globalAlpha = Math.min(1, Math.max(0.15, v * 4 - i)); text(`layer ${i + 1}`, 122 + i * 58, 32, INK, 11); maps.forEach((m, k) => picture(m, 122 + i * 58 + (k % 2) * 26, 40 + (k / 2 | 0) * 46 + 4, 24, 24)); g.globalAlpha = 1; });
      numbers(list, 300, 54, Math.ceil(128 * Math.max(0, v * 1.4 - 0.4)), 8); text('128 numbers', 300, 44, INK, 11.5);
      text('Each small square is what one learned filter sees in the picture.', 14, 220, GRAY, 11);
    },
    live: () => facts({ 'numbers in the network': n0(Faces.size()), 'pictures it learned from': '43,200', 'numbers for one face': Faces.NUMBERS }),
    math: 'L = - \\ln \\frac{e^{s \\, \\cos ( θ + m )}}{e^{s \\, \\cos ( θ + m )} + \\sum_j e^{s \\, \\cos θ_j}}', key: 'How it learned (ArcFace). θ is the angle to the right person, θ<sub>j</sub> to the others. It must win by an extra angle m, which pushes people apart.',
    code: () => source(Faces.embed),
    real: 'All faces here are drawn, also the ones it learned from. Real systems do the same with bigger networks and millions of photos.',
  },

  compare: {
    title: 'Face: comparing two lists', span: [144, 147], file: 'faces.js',
    say: 'Two pictures of one person give lists that point the same way. So it measures the angle to each person on staff. Nobody is close enough, so all it can say is: not staff.',
    draw({ u }) {
      const r = Faces.CHECKS.yard, cx = 96, cy = 190, L = 140, v = Math.min(1, u * 1.6);
      line([[cx, cy], [cx + L, cy]], INK, 2.5); text('this face', cx + L - 48, cy + 17, INK, 11);
      const need = Math.acos(Faces.NEED); g.fillStyle = 'rgba(78,201,138,.16)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, L, -need, 0); g.fill(); text('same person', cx + 62, cy - 20, GREEN, 10.5);
      r.scores.forEach(s => { const a = Math.acos(s.score); line([[cx, cy], [cx + Math.cos(a) * L * v, cy - Math.sin(a) * L * v]], RED, 2); });
      r.scores.forEach((s, i) => { const y = 58 + i * 46, x = 300, p = Faces.PEOPLE.find(q => q.id === s.id); picture(mug(p.pics[0]), 256, y - 14, 36, 36); text(s.name, x, y, INK, 12); rect(x, y + 7, 92, 8, 'rgba(255,255,255,.08)'); rect(x, y + 7, 92 * Math.max(0.01, s.score) * v, 8, RED); rect(x + 92 * Faces.NEED, y + 3, 2, 16, INK); text(s.score.toFixed(2), 432, y + 15, GRAY, 12, 'right'); });
      text(`line: ${Faces.NEED.toFixed(2)} needed`, 256, 204, GRAY, 11);
    },
    live() { const r = Faces.CHECKS.yard; return facts({ 'closest person on staff': r.best.score.toFixed(2), 'needed for a match': Faces.NEED.toFixed(2), 'answer': r.match ? 'staff' : 'not staff' }); },
    math: '\\text{alike} = \\frac{a \\cdot b}{ | a | \\, | b | } = \\text{cos} \\, θ', key: '1 means the same direction, 0 means nothing in common. A higher line stops more strangers but also turns away more staff.',
    code: () => `${`const alike = ${source(Faces.alike)};`}\n\n${source(Faces.check)}`,
    real: 'In the US government\'s test, a typical system missed 0.6% of people among 640,000, and 10% among 12 million. A short staff list is the easy case.',
  },

  photo: {
    title: 'Face: a person or a photo', span: [149, 152], file: 'faces.js',
    say: 'The nose sticks out, so when a real head turns, it moves against the eyes. Paper is flat, so everything moves together. And paper never blinks.',
    draw({ now }) {
      const s = Faces.PEOPLE[2].shape, a = Math.sin(now / 850) * 0.28, blink = now % 2600 > 2470;
      Faces.drawFace(g, s, 112, 104, 72, { turn: a, blink, dots: true });
      g.save(); g.translate(328, 104); g.scale(Math.cos(a * 1.8), 1); rect(-80, -94, 160, 188, '#d9d9d9'); rect(-72, -86, 144, 172, '#5a5d61'); Faces.drawFace(g, s, 0, 0, 58, { flat: true, dots: true, color: AMBER }); g.restore();
      text('a real head', 112, 216, GREEN, 12, 'center'); text('the photo at the door', 328, 216, RED, 12, 'center');
    },
    live() { const s = Faces.PEOPLE[2].shape; return facts({ 'nose moves, real head': `${n0(Faces.turnShift(s, 0.25, false) * 100)}%`, 'nose moves, photo': `${n0(Faces.CHECKS.photo.shift * 100)}%`, 'needed': `${n0(Faces.LIVE * 100)}%` }); },
    math: 'Δx = z \\, \\text{sin} \\, φ', key: 'z is how far a point sticks out, φ how far the head turns. On paper z is 0 everywhere.',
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
    math: 'H_i = \\text{SHA256} ( H_{i-1} \\, \\Vert \\, \\text{entry}_i )', key: 'The fingerprint of an entry depends on all the entries before it.',
    code: () => `${source(P.seal)}\n\n${source(sha256)}`,
    real: 'The last fingerprint is also stored somewhere else, so the owner of the log can\'t quietly rebuild it.',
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
    math: '\\text{cost} = - \\text{ln} ( 1 - p )', key: 'p is the chance to be noticed on one square. The logarithm turns a product of chances into a sum, so the shortest path is the least watched one.',
    code: () => source(H.bestNewCamera),
    real: 'Security engineers call this adversary path analysis.',
  },
};

// ---------- showing a card ----------
// Fills `el` with a card. `part` is what the voice talks about now: 'see', 'math' or 'code'.
export function mountCard(el, id, { long = false } = {}) {
  const c = CARDS[id];
  el.innerHTML = `<h2>${esc(c.title)}</h2>
    <canvas class="see" role="img" aria-label="${esc(c.say)}"></canvas>
    ${long ? `<p class="say">${esc(c.say)}</p>` : ''}
    <div class="live"></div>
    <div class="math">${tex(c.math)}<p>${c.key}</p></div>
    <div class="code"><span>${esc(c.file)}</span><pre>${paintCode(c.code())}</pre></div>
    ${long ? `<p class="real">${esc(c.real)}</p>` : ''}`;
  const cv = el.querySelector('canvas'), live = el.querySelector('.live');
  let last = '', lastAt = 0;
  return {
    id,
    part(p) { el.dataset.part = p; },
    draw(t, u, now = performance.now()) {
      const k = Math.min(3, (devicePixelRatio || 1) * Math.max(1, cv.clientWidth / W));
      if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(HH * k); }
      g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, HH);
      const x = { t, u, now, f: frameAt(t) };
      c.draw(x);
      if (now - lastAt > 200) { lastAt = now; const h = c.live(x); if (h !== last) { live.innerHTML = h; last = h; } }
    },
  };
}
