// Live labs for "How Sentinel is built". Every lab imports the same modules the
// demo runs (../js/*.js), feeds them new inputs and draws the result. Nothing
// here is pre-recorded: change an input and the real code runs again.

import { loadTerrain, H, N, SIZE, G, GH, CELL, los, hAt } from '../js/terrain.js';
import { arrivalMap, arrivalAt, arrivalAlong, NONE, IGNITION, WIND } from '../js/fire.js';
import { Fusion } from '../js/fusion.js';
import { solve as tdoaSolve, hyperbola, C_KM_US } from '../js/tdoa.js';
import { SATS, look, passes, firstHeatPass } from '../js/sat.js';
import { members, RUNS, HORIZON } from '../js/ensemble.js';
import { ROADS, PLACES, DEVICES, TEAMS, place } from '../js/world.js';
import { route } from '../js/net.js';
import { clock, compass, fmtMin, rng as _r, esc } from './labutil.js';

const $ = (s, r = document) => r.querySelector(s);
const DPR = Math.min(2, window.devicePixelRatio || 1);
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const rnd = Math.random;

// ---------------------------------------------------------------- canvas view
// A view maps world km to canvas pixels: centre (cx, cy) and width in km.
function makeView(cv, cx, cy, span, aspect) {
  const v = { cv, ctx: cv.getContext('2d'), cx, cy, span, aspect, W: 0, H: 0 };
  v.size = () => {
    const w = Math.round(cv.clientWidth * DPR) || 800;
    const h = Math.round(cv.clientHeight * DPR) || Math.round(w * aspect);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    v.W = w; v.H = h; v.k = w / span; v.spanY = span * h / w;
  };
  v.px = (x, y) => [(x - v.cx) * v.k + v.W / 2, (v.cy - y) * v.k + v.H / 2];
  v.world = (px, py) => [(px - v.W / 2) / v.k + v.cx, v.cy - (py - v.H / 2) / v.k];
  v.event = e => { const r = cv.getBoundingClientRect(); return v.world((e.clientX - r.left) * DPR * (cv.width / (r.width * DPR)), (e.clientY - r.top) * DPR * (cv.height / (r.height * DPR))); };
  v.size();
  return v;
}

// Hillshade of the real elevation, drawn once (512 x 512) and reused by every map lab.
let SHADE = null;
function hillshade() {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), img = x.createImageData(N, N), d = img.data;
  const cell = SIZE / (N - 1) * 1000, L = [-0.57, 0.57, 0.6];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, h = H[k];
    const hx = (H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)]) / (2 * cell) * 2.2;
    const hy = (H[Math.max(0, j - 1) * N + i] - H[Math.min(N - 1, j + 1) * N + i]) / (2 * cell) * 2.2;
    const n = Math.hypot(hx, hy, 1), s = Math.max(0, (-hx * L[0] - hy * L[1] + L[2]) / n);
    let r, g, b;
    if (h < 1.5) { const w = 0.5 + 0.5 * s; r = 8 * w; g = 18 * w; b = 30 + 8 * w; }
    else { const e = Math.min(1, h / 520), base = 34 + e * 40, l = base * (0.35 + 1.05 * s); r = l * 0.92; g = l * 0.97; b = l * 1.04; }
    d[k * 4] = r; d[k * 4 + 1] = g; d[k * 4 + 2] = b; d[k * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}
function baseMap(v, { roads = true, labels = true } = {}) {
  const { ctx } = v;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05080d'; ctx.fillRect(0, 0, v.W, v.H);
  const px = N / SIZE, sx = (v.cx - v.span / 2 + SIZE / 2) * px, sy = (SIZE / 2 - (v.cy + v.spanY / 2)) * px;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(SHADE, sx, sy, v.span * px, v.spanY * px, 0, 0, v.W, v.H);
  if (roads) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const r of ROADS) {
      ctx.beginPath(); r.pts.forEach((p, i) => { const [a, b] = v.px(...p); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 3.2 * DPR; ctx.stroke();
      ctx.strokeStyle = 'rgba(225,230,240,.42)'; ctx.lineWidth = 1.3 * DPR; ctx.stroke();
    }
  }
  if (labels) {
    ctx.font = `${11 * DPR}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center';
    for (const p of PLACES) {
      if (!['town', 'hospital', 'plant', 'station'].includes(p.kind)) continue;
      const [a, b] = v.px(...p.p);
      if (a < 0 || b < 0 || a > v.W || b > v.H) continue;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(a, b, 2.6 * DPR, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillText(p.name, a + 1, b - 7 * DPR + 1);
      ctx.fillStyle = 'rgba(240,242,248,.9)'; ctx.fillText(p.name, a, b - 7 * DPR);
    }
  }
}
const poly = (v, pts, style, w = 2, dash = null) => {
  const { ctx } = v; if (!pts || pts.length < 2) return;
  ctx.beginPath(); pts.forEach((p, i) => { const [a, b] = v.px(...p); i ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
  ctx.setLineDash(dash ? dash.map(d => d * DPR) : []); ctx.strokeStyle = style; ctx.lineWidth = w * DPR; ctx.stroke(); ctx.setLineDash([]);
};
const dot = (v, p, r, fill, ring) => {
  const { ctx } = v, [a, b] = v.px(...p);
  ctx.beginPath(); ctx.arc(a, b, r * DPR, 0, 7); ctx.fillStyle = fill; ctx.fill();
  if (ring) { ctx.lineWidth = 1.5 * DPR; ctx.strokeStyle = ring; ctx.stroke(); }
};
const tag = (v, p, text, color = '#fff', dy = -10) => {
  const { ctx } = v, [a, b] = v.px(...p);
  ctx.font = `600 ${11 * DPR}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillText(text, a + 1, b + dy * DPR + 1);
  ctx.fillStyle = color; ctx.fillText(text, a, b + dy * DPR);
};
const debounce = fn => { let q = false; return () => { if (q) return; q = true; requestAnimationFrame(() => { q = false; fn(); }); }; };
const visible = el => new Promise(res => {
  if (!('IntersectionObserver' in window)) return res();
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); res(); } }, { rootMargin: '300px' });
  io.observe(el);
});
const hm = m => m >= NONE ? 'never' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min`;

// ================================================================ 1. FIRE LAB
function fireLab() {
  const root = $('#lab-fire'); if (!root) return;
  const cv = $('canvas', root), v = makeView(cv, 0.6, -0.6, 19, 0.72);
  const S = { ign: IGNITION.slice(), wind: { ...WIND }, arr: null, ms: 0, prob: null, ens: null };
  const over = document.createElement('canvas'); over.width = over.height = G;
  const ox = over.getContext('2d'), oimg = ox.createImageData(G, G);
  const dir = $('#f-dir'), spd = $('#f-spd'), out = $('#f-out');

  function paintArrival() {
    const d = oimg.data, a = S.arr;
    for (let k = 0; k < G * G; k++) {
      const m = a[k], i = k * 4;
      if (S.prob) {
        const p = S.prob[k] / 255;
        if (p < 0.03) { d[i + 3] = 0; continue; }
        d[i] = 255; d[i + 1] = 214 - 190 * p; d[i + 2] = 70 - 60 * p; d[i + 3] = 40 + 200 * Math.pow(p, 0.7); continue;
      }
      if (m > 240) { d[i + 3] = 0; continue; }
      const u = m / 240;
      const iso = Math.floor(m / 30) !== Math.floor((a[k + 1] ?? m) / 30) || Math.floor(m / 30) !== Math.floor((a[k + G] ?? m) / 30);
      d[i] = 255; d[i + 1] = iso ? 245 : 200 - 150 * u; d[i + 2] = iso ? 220 : 70 - 60 * u; d[i + 3] = iso ? 235 : 190 - 110 * u;
    }
    ox.putImageData(oimg, 0, 0);
  }

  function compute() {
    const r = arrivalMap(S.wind, S.ign);
    S.arr = r.arr; S.ms = r.ms; S.prob = null; S.ens = null;
    paintArrival(); report(); draw();
  }

  function threats() {
    const list = PLACES.filter(p => ['town', 'hospital', 'plant', 'station'].includes(p.kind)).map(p => ({ p, m: arrivalAt(S.arr, ...p.p) }));
    return list.filter(x => x.m < 240).sort((a, b) => a.m - b.m);
  }
  function plan() {
    // Send the nearest fire engine to the most threatened place, avoiding roads the fire will cut.
    const th = threats().filter(x => x.p.kind !== 'station');
    if (!th.length) return null;
    const goal = th[0];
    const engines = TEAMS.filter(t => t.kind === 'fire').map(t => ({ t, burn: arrivalAt(S.arr, ...t.home) })).filter(e => e.burn > 20);
    let best = null;
    for (const e of engines) {
      const safe = route(e.t.home, goal.p.p, { fire: { arr: S.arr, nowMin: 15, speed: e.t.speed, minPerSec: 0.25 } });
      const naive = route(e.t.home, goal.p.p);
      if (!safe.pts) continue;
      if (!best || safe.len < best.safe.len) best = { e, safe, naive, goal };
    }
    return best;
  }

  function report() {
    const th = threats(), roads = ROADS.map(r => ({ r, ...arrivalAlong(S.arr, r.pts) })).filter(x => x.min < 180).sort((a, b) => a.min - b.min);
    S.plan = plan();
    const P = S.plan;
    out.innerHTML = `
      <div class="say${th.length ? ' b' : ''}">${th.length ? `Fire reaches <b>${esc(th[0].p.name)}</b> in <b>${hm(th[0].m)}</b>.` : 'No town is reached within 4 hours.'}</div>
      <div>${th.slice(0, 5).map(x => `<div class="row"><span>${esc(x.p.name)}</span><span class="${x.m < 90 ? 'bad' : 'warn'}">${hm(x.m)}</span></div>`).join('') || ''}</div>
      ${roads.length ? `<div><div class="row"><span>Roads cut first</span><span></span></div>${roads.slice(0, 3).map(x => `<div class="row"><span>${esc(x.r.name)}</span><span>${hm(x.min)}</span></div>`).join('')}</div>` : ''}
      ${P ? `<div class="row"><span>Send</span><span>${esc(P.e.t.name)} by ${esc(P.safe.via.slice(0, 2).join(', '))}</span></div>${P.safe.closed.length ? `<div class="row"><span>Avoids</span><span class="warn">${P.safe.closed.length} road segment${P.safe.closed.length === 1 ? '' : 's'} the fire cuts</span></div>` : ''}` : ''}
      <div class="ms">fire model ${S.ms.toFixed(0)} ms · ${(G * G).toLocaleString('en-US')} cells · Dijkstra on real terrain${S.ens ? ` · ensemble ${S.ens.ms.toFixed(0)} ms (${S.ens.how})` : ''}</div>`;
    $('#f-dirv').textContent = `${compass(S.wind.from)} (${Math.round(S.wind.from)}°)`;
    $('#f-spdv').textContent = `${Math.round(S.wind.mph)} mph`;
    $('#f-leg').innerHTML = S.prob
      ? '<span><i style="background:#ffd23c"></i>reached in a few runs</span><span><i style="background:#ff2a0a"></i>reached in most of 100 runs</span>'
      : '<span><i style="background:#ffd246"></i>first hour</span><span><i style="background:#ff6a1a"></i>hours 2 to 4</span><span><i style="background:#fff4dc"></i>every 30 min</span><span><i style="background:#5ad1ff"></i>engine route</span>';
  }

  function draw() {
    v.size(); baseMap(v);
    const { ctx } = v;
    const px = G / SIZE, [x0, y0] = v.px(-SIZE / 2, SIZE / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = S.prob ? 'source-over' : 'screen';
    ctx.drawImage(over, x0, y0, SIZE * v.k, SIZE * v.k);
    ctx.globalCompositeOperation = 'source-over';
    void px;
    const P = S.plan;
    if (P) {
      if (P.naive.pts && P.safe.closed.length) poly(v, P.naive.pts, 'rgba(255,107,107,.75)', 2, [4, 4]);
      poly(v, P.safe.pts, 'rgba(0,0,0,.6)', 5); poly(v, P.safe.pts, '#5ad1ff', 2.6);
      dot(v, P.e.t.home, 5, '#5ad1ff', '#fff'); tag(v, P.e.t.home, P.e.t.id, '#5ad1ff', 18);
    }
    // ignition and wind arrow
    dot(v, S.ign, 6, '#ff3b1f', '#fff');
    const to = (S.wind.from + 180) * Math.PI / 180, L = 1.2 + S.wind.mph / 20;
    const a = [S.ign[0] - Math.sin(to) * L * 1.4, S.ign[1] - Math.cos(to) * L * 1.4], b = [S.ign[0] - Math.sin(to) * 0.5, S.ign[1] - Math.cos(to) * 0.5];
    poly(v, [a, b], 'rgba(255,255,255,.85)', 2);
    const [bx, by] = v.px(...b), ang = Math.atan2(-(Math.cos(to)), Math.sin(to));
    ctx.save(); ctx.translate(bx, by); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-9 * DPR, -5 * DPR); ctx.lineTo(-9 * DPR, 5 * DPR); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
    tag(v, a, `wind ${Math.round(S.wind.mph)} mph`, '#fff', -6);
  }

  const recompute = debounce(compute);
  cv.addEventListener('click', e => {
    const p = v.event(e);
    if (hAt(...p) < 2) { $('#f-note').textContent = 'That is the sea. Fires need land: click on the hills.'; return; }
    $('#f-note').textContent = '';
    S.ign = p; recompute();
  });
  dir.addEventListener('input', () => { S.wind.from = +dir.value; recompute(); });
  spd.addEventListener('input', () => { S.wind.mph = +spd.value; recompute(); });
  $('#f-rand').addEventListener('click', () => {
    let p; do { p = [(rnd() - 0.5) * SIZE * 0.8, (rnd() - 0.5) * SIZE * 0.7]; } while (hAt(...p) < 60);
    S.ign = p; S.wind.from = Math.round(rnd() * 360); S.wind.mph = Math.round(4 + rnd() * 28);
    dir.value = S.wind.from; spd.value = S.wind.mph; compute();
  });
  $('#f-reset').addEventListener('click', () => { S.ign = IGNITION.slice(); S.wind = { ...WIND }; dir.value = WIND.from; spd.value = WIND.mph; compute(); });
  $('#f-ens').addEventListener('click', () => runEns());

  function runEns() {
    const btn = $('#f-ens'); btn.disabled = true;
    const ms = members(RUNS, 1043 + Math.round(S.ign[0] * 100), S.wind), t0 = performance.now();
    const finish = (hits, how) => {
      S.prob = new Uint8Array(G * G);
      for (let i = 0; i < hits.length; i++) S.prob[i] = Math.round(hits[i] / RUNS * 255);
      S.ens = { ms: performance.now() - t0, how };
      paintArrival(); report(); draw(); btn.disabled = false; btn.textContent = 'Run 100 forecasts';
    };
    let w = null;
    try { w = new Worker(new URL('../js/ensemble-worker.js', import.meta.url), { type: 'module' }); } catch { w = null; }
    const fallback = () => {
      if (w) { try { w.terminate(); } catch {} w = null; }
      const hits = new Uint16Array(G * G); let k = 0;
      const chunk = () => {
        const end = Math.min(ms.length, k + 4);
        for (; k < end; k++) { const a = arrivalMap({ from: ms[k].from, mph: ms[k].mph }, S.ign, ms[k].R0).arr; for (let i = 0; i < a.length; i++) if (a[i] <= HORIZON) hits[i]++; }
        btn.textContent = `Running ${k} / ${ms.length}`;
        if (k < ms.length) setTimeout(chunk, 0); else finish(hits, 'main thread');
      };
      chunk();
    };
    if (!w) return fallback();
    let started = false;
    const timer = setTimeout(() => { if (!started) fallback(); }, 2500);
    w.onerror = () => { clearTimeout(timer); if (!started) fallback(); };
    w.onmessage = ev => {
      const d = ev.data;
      if (d.type === 'progress') { started = true; btn.textContent = `Running ${d.k} / ${d.n}`; }
      if (d.type === 'done') { clearTimeout(timer); w.terminate(); finish(d.hits, 'background thread'); }
    };
    w.postMessage({ gh: GH, members: ms, ign: S.ign });
  }

  addEventListener('resize', debounce(draw));
  compute();
}

// ============================================================= 2. TRACKER LAB
function trackLab() {
  const root = $('#lab-track'); if (!root) return;
  const cv = $('canvas', root), v = makeView(cv, 0, 0, 6, 0.6);
  const COLORS = ['#ff6b6b', '#5ad1ff', '#ffd166', '#b392ff', '#5fd39a', '#ff9f43'];
  let S;
  const nIn = $('#t-n'), noiseIn = $('#t-noise'), clutIn = $('#t-clut');

  function scenario() {
    const n = +nIn.value, r = Math.random;
    // Every drone flies through the same small area in the middle, so their paths cross.
    const X = [(r() - 0.5) * 0.6, (r() - 0.5) * 0.4];
    const drones = [];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI + r() * 0.5, R = 2.6;
      const A = [X[0] - Math.cos(a0) * R, X[1] - Math.sin(a0) * R * 0.62], B = [X[0] + Math.cos(a0) * R, X[1] + Math.sin(a0) * R * 0.62];
      const bend = (r() - 0.5) * 1.6, t0 = (r() - 0.5) * 2.2;
      drones.push({ id: 'D' + i, col: COLORS[i], at: t => {
        const u = Math.min(1, Math.max(0, (t - 1 - t0 * 0.3) / 22));
        const m = [(A[0] + B[0]) / 2 - (B[1] - A[1]) * bend * 0.12, (A[1] + B[1]) / 2 + (B[0] - A[0]) * bend * 0.12];
        const q = (1 - u) * (1 - u), w = 2 * u * (1 - u), z = u * u;
        return u <= 0 || u >= 1 ? null : [q * A[0] + w * m[0] + z * B[0], q * A[1] + w * m[1] + z * B[1]];
      } });
    }
    S = { t: 0, drones, fusion: new Fusion(), naive: naiveTracker(), raws: [], truthTrail: drones.map(() => []), run: true, done: false };
  }

  // A simple tracker for comparison: match each blip to the nearest track, no motion model.
  function naiveTracker() {
    const tr = [];
    let next = 1;
    return {
      tr,
      step(t, reps) {
        const used = new Set();
        for (const r of reps) {
          let best = null, bd = 0.35;
          for (const x of tr) { if (used.has(x)) continue; const d = Math.hypot(x.p[0] - r.p[0], x.p[1] - r.p[1]); if (d < bd) { bd = d; best = x; } }
          if (!best) { best = { id: next++, p: r.p, hits: 0, last: t, truths: new Set(), hist: [] }; tr.push(best); }
          used.add(best); best.p = r.p; best.hits++; best.last = t; best.hist.push(r.p); if (best.hist.length > 60) best.hist.shift();
          if (r.truth) { if (best.truth && best.truth !== r.truth) best.swaps = (best.swaps || 0) + 1; best.truth = r.truth; best.truths.add(r.truth); }
        }
        for (let i = tr.length - 1; i >= 0; i--) if (t - tr[i].last > 1.25) tr.splice(i, 1);
        for (const x of tr) if (x.hits >= 3) x.ok = true;
      },
    };
  }

  const swapsK = new Map(), swapsN = { n: 0, seen: new Map() };
  function step() {
    const dt = 0.25, t = S.t, sig = +noiseIn.value / 1000, lam = +clutIn.value, r = Math.random;
    const reps = [];
    S.drones.forEach((d, i) => {
      const p = d.at(t); if (!p) return;
      S.truthTrail[i].push(p);
      if (r() < 0.93) reps.push({ p: [p[0] + gauss(r) * sig, p[1] + gauss(r) * sig], kind: 'radar', sensor: 'R-1', domain: 'air', truth: d.id, alt: 90 });
    });
    let c = 0; const L = Math.exp(-lam); let pr = 1; while ((pr *= r()) > L) c++;
    for (let k = 0; k < c; k++) reps.push({ p: [(r() - 0.5) * v.span, (r() - 0.5) * v.spanY], kind: 'radar', sensor: 'R-1', domain: 'air', clutter: true });
    reps.sort(() => r() - 0.5);
    S.fusion.step(t, reps, dt);
    S.naive.step(t, reps);
    S.raws.push(...reps.map(q => ({ p: q.p, t, clutter: q.clutter })));
    S.raws = S.raws.filter(q => t - q.t < 1.5);
    // Identity bookkeeping: a swap is a confirmed track whose drone changes.
    for (const tr of S.fusion.snapshot(t)) {
      if (!tr.truth) continue;
      const prev = swapsK.get(tr.id);
      if (prev && prev !== tr.truth) S.kSwaps = (S.kSwaps || 0) + 1;
      swapsK.set(tr.id, tr.truth);
    }
    S.t += dt;
    if (S.t > 27) { S.done = true; }
  }

  function draw() {
    v.size();
    const { ctx } = v;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createRadialGradient(v.W / 2, v.H / 2, 0, v.W / 2, v.H / 2, v.W * 0.7);
    g.addColorStop(0, '#0b1420'); g.addColorStop(1, '#04070b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, v.W, v.H);
    ctx.strokeStyle = 'rgba(120,160,255,.07)'; ctx.lineWidth = 1;
    for (let x = -3; x <= 3; x += 0.5) poly(v, [[x, -2], [x, 2]], 'rgba(120,160,255,.06)', 1);
    for (let y = -2; y <= 2; y += 0.5) poly(v, [[-3.5, y], [3.5, y]], 'rgba(120,160,255,.06)', 1);
    // sweep
    const ang = (performance.now() / 1400) % (Math.PI * 2), [cx, cy] = v.px(0, -1.8);
    const sw = ctx.createConicGradient ? ctx.createConicGradient(ang - 0.6, cx, cy) : null;
    if (sw) { sw.addColorStop(0, 'rgba(90,209,255,0)'); sw.addColorStop(0.09, 'rgba(90,209,255,.07)'); sw.addColorStop(0.1, 'rgba(90,209,255,0)'); ctx.fillStyle = sw; ctx.fillRect(0, 0, v.W, v.H); }
    // truth
    if ($('#t-truth').checked) S.truthTrail.forEach((tr, i) => poly(v, tr, S.drones[i].col + '55', 1, [2, 4]));
    for (const q of S.raws) dot(v, q.p, 1.6, q.clutter ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.75)');
    const ids = [...swapsK.keys()];
    for (const tr of S.fusion.snapshot(S.t)) {
      const di = S.drones.findIndex(d => d.id === swapsK.get(tr.id));
      if (di < 0) { dot(v, tr.p, 2.2, 'rgba(160,165,180,.5)'); continue; }
      const col = S.drones[di].col;
      poly(v, tr.hist, col, 1.8);
      const [a, b] = v.px(...tr.p), [M, m, th] = tr.ell;
      ctx.save(); ctx.translate(a, b); ctx.rotate(-th); ctx.beginPath(); ctx.ellipse(0, 0, Math.max(2, M * v.k), Math.max(2, m * v.k), 0, 0, 7); ctx.strokeStyle = col; ctx.lineWidth = 1.2 * DPR; ctx.stroke(); ctx.restore();
      dot(v, tr.p, 3.4, col, '#fff');
      tag(v, tr.p, tr.id.replace('TRK-0', 'T'), col, -12);
    }
    void ids;
    const naiveTracks = S.naive.tr.filter(x => x.ok);
    const nSw = S.naive.tr.reduce((s, x) => s + (x.swaps || 0), 0) + (S.naiveSwapsDead || 0);
    S.naiveSwapsDead = S.naiveSwapsDead || 0;
    const kSw = S.kSwaps || 0;
    $('#t-out').innerHTML = `
      <div class="row"><span>Kalman + Hungarian (Sentinel)</span><span class="${kSw ? 'bad' : 'good'}">${kSw} swap${kSw === 1 ? '' : 's'}</span></div>
      <div class="row"><span>Nearest match (naive)</span><span class="${nSw ? 'bad' : 'good'}">${nSw} swap${nSw === 1 ? '' : 's'}</span></div>
      <div class="row"><span>Global assignments solved</span><span>${S.fusion.solves}</span></div>
      <div class="row"><span>Moments with 2+ possible matches</span><span>${S.fusion.ambiguous}</span></div>
      <div class="row"><span>Blips thrown away as clutter</span><span>${S.fusion.rejected}</span></div>
      <div class="ms">t = ${S.t.toFixed(1)} s · ${naiveTracks.length} naive tracks alive</div>`;
  }

  let last = 0, acc = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (S.run && !S.done) { acc += dt; while (acc > 0.06) { acc -= 0.06; step(); } }
    draw();
    if (S.done && !S.hold) { S.hold = now; }
    if (S.done && now - S.hold > 2600 && $('#t-loop').checked) { swapsK.clear(); scenario(); }
    if (onScreen) requestAnimationFrame(loop); else running = false;
  }
  let onScreen = false, running = false;
  new IntersectionObserver(es => { onScreen = es.some(e => e.isIntersecting); if (onScreen && !running) { running = true; last = performance.now(); requestAnimationFrame(loop); } }).observe(cv);
  $('#t-new').addEventListener('click', () => { swapsK.clear(); scenario(); });
  for (const el of [nIn, noiseIn, clutIn]) el.addEventListener('input', () => {
    $('#t-nv').textContent = nIn.value; $('#t-noisev').textContent = noiseIn.value + ' m'; $('#t-clutv').textContent = clutIn.value + ' per scan';
  });
  nIn.addEventListener('change', () => { swapsK.clear(); scenario(); });
  scenario();
}

// ================================================================ 3. TDOA LAB
function tdoaLab() {
  const root = $('#lab-tdoa'); if (!root) return;
  const cv = $('canvas', root), v = makeView(cv, -3.9, -1.2, 7.5, 0.66);
  const RX = DEVICES.filter(d => d.kind === 'rf').map(d => ({ id: d.id, p: d.p.slice() }));
  const S = { src: [-3.73, -2.3], fixes: [], last: null };
  const nsIn = $('#d-ns');

  function burst() {
    const ns = +nsIn.value, r = Math.random;
    const arr = RX.map(x => ({ id: x.id, p: x.p, us: Math.hypot(S.src[0] - x.p[0], S.src[1] - x.p[1]) / C_KM_US + gauss(r) * ns / 1000 }));
    const t0 = performance.now();
    const fix = tdoaSolve(arr);
    fix.ms = performance.now() - t0;
    fix.arr = arr;
    fix.errM = Math.hypot(fix.p[0] - S.src[0], fix.p[1] - S.src[1]) * 1000;
    const k = ns / 18; fix.ellS = [fix.ell[0] * k, fix.ell[1] * k, fix.ell[2]];
    S.last = fix; S.fixes.push(fix.p); if (S.fixes.length > 40) S.fixes.shift();
  }
  function draw() {
    v.size(); baseMap(v);
    const { ctx } = v, f = S.last;
    if (f) {
      f.arr.slice(1).forEach((q, i) => {
        const d = (q.us - f.arr[0].us) * C_KM_US;
        poly(v, hyperbola(q.p, f.arr[0].p, d, 4, 80), 'rgba(255,120,200,.85)', 1.8);
      });
      for (const p of S.fixes) dot(v, p, 1.8, 'rgba(255,170,220,.55)');
      const [a, b] = v.px(...f.p), [M, m, th] = f.ellS;
      ctx.save(); ctx.translate(a, b); ctx.rotate(-th); ctx.beginPath(); ctx.ellipse(0, 0, Math.max(3, M * v.k), Math.max(3, m * v.k), 0, 0, 7); ctx.strokeStyle = '#ff9bd2'; ctx.lineWidth = 1.5 * DPR; ctx.stroke(); ctx.restore();
    }
    for (const x of RX) { dot(v, x.p, 5.5, '#0b0d12', '#9fb0ff'); tag(v, x.p, x.id, '#c9d1ff', -11); }
    const [sx, sy] = v.px(...S.src);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * DPR; ctx.beginPath(); ctx.moveTo(sx - 6 * DPR, sy - 6 * DPR); ctx.lineTo(sx + 6 * DPR, sy + 6 * DPR); ctx.moveTo(sx + 6 * DPR, sy - 6 * DPR); ctx.lineTo(sx - 6 * DPR, sy + 6 * DPR); ctx.stroke();
    if (f) {
      $('#d-out').innerHTML = `
        <div class="say">Found within <b>${f.errM < 1000 ? Math.round(f.errM) + ' m' : (f.errM / 1000).toFixed(1) + ' km'}</b> of the real remote control.</div>
        ${f.diffs.map(x => `<div class="row"><span>${x.a} heard it after ${x.b}</span><span>${x.ns > 0 ? '+' : ''}${x.ns.toLocaleString('en-US')} ns</span></div>`).join('')}
        <div class="row"><span>95% error ellipse</span><span>${Math.round(f.ellS[0] * 1000)} × ${Math.round(f.ellS[1] * 1000)} m</span></div>
        <div class="row"><span>Gauss-Newton iterations</span><span>${f.iters}</span></div>
        <div class="ms">solve ${f.ms < 0.1 ? 'under 0.1' : f.ms.toFixed(2)} ms · light moves 30 cm per nanosecond</div>`;
    }
  }
  cv.addEventListener('click', e => { S.src = v.event(e); S.fixes = []; burst(); draw(); });
  nsIn.addEventListener('input', () => { $('#d-nsv').textContent = nsIn.value + ' ns'; S.fixes = []; });
  $('#d-rand').addEventListener('click', () => { S.src = [v.cx + (Math.random() - 0.5) * v.span * 0.85, v.cy + (Math.random() - 0.5) * v.spanY * 0.85]; S.fixes = []; burst(); draw(); });
  let on = false;
  new IntersectionObserver(es => { on = es.some(e => e.isIntersecting); }).observe(cv);
  setInterval(() => { if (on && !document.hidden) { burst(); draw(); } }, 450);
  addEventListener('resize', debounce(draw));
  burst(); draw();
}

// ============================================================ 4. SATELLITE LAB
function satLab() {
  const root = $('#lab-sat'); if (!root) return;
  const cv = $('canvas', root), ctx = cv.getContext('2d');
  const tIn = $('#s-t');
  const COL = { 'THERMA-2': '#ff8a3d', 'THERMA-1': '#ffd166', 'OPTIK-7': '#5ad1ff' };
  function draw() {
    const w = Math.round(cv.clientWidth * DPR) || 600, h = Math.round(cv.clientHeight * DPR) || Math.round(w * 0.62);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#04060a'; ctx.fillRect(0, 0, w, h);
    const tFrom = +tIn.value;
    $('#s-tv').textContent = clock(tFrom, false);
    const t0 = performance.now();
    const hp = firstHeatPass(tFrom, tFrom + 3000);
    const list = SATS.flatMap(s => passes(s, tFrom, tFrom + 960, 10).map(p => ({ ...p, s })));
    const ms = performance.now() - t0;
    // sky plot: centre = straight up, edge = horizon
    const side = w > h * 1.5, R = Math.min(h * 0.42, (side ? w * 0.6 : w) * 0.42), cx = side ? h * 0.5 : w / 2, cy = side ? h * 0.5 : h * 0.47;
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = DPR;
    for (const el of [0, 30, 60]) { ctx.beginPath(); ctx.arc(cx, cy, R * (1 - el / 90), 0, 7); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.font = `${10 * DPR}px Inter, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - R - 6 * DPR); ctx.fillText('S', cx, cy + R + 14 * DPR); ctx.fillText('E', cx + R + 10 * DPR, cy + 4 * DPR); ctx.fillText('W', cx - R - 10 * DPR, cy + 4 * DPR);
    ctx.beginPath(); ctx.arc(cx, cy, R * (1 - 80 / 90), 0, 7); ctx.fillStyle = 'rgba(255,138,61,.12)'; ctx.fill();
    const P = (az, el) => { const rr = R * (1 - el / 90), a = az * Math.PI / 180; return [cx + Math.sin(a) * rr, cy - Math.cos(a) * rr]; };
    for (const p of list) {
      ctx.beginPath(); p.track.forEach(([az, el], i) => { const [x, y] = P(az, el); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = COL[p.s.id]; ctx.globalAlpha = hp && p.s.id === hp.sat.id && Math.abs(p.max - hp.t) < 4 ? 1 : 0.45; ctx.lineWidth = 2 * DPR; ctx.stroke(); ctx.globalAlpha = 1;
      const [x, y] = P(p.maxAz, p.maxEl); ctx.beginPath(); ctx.arc(x, y, 3 * DPR, 0, 7); ctx.fillStyle = COL[p.s.id]; ctx.fill();
    }
    // right side: list
    ctx.textAlign = 'left'; let y = 26 * DPR; const X = h + 4 * DPR;
    if (side) {
    ctx.font = `600 ${12 * DPR}px Inter, sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText('Next passes over the county', X, y); y += 22 * DPR;
    ctx.font = `${11.5 * DPR}px Inter, sans-serif`;
    for (const p of list.sort((a, b) => a.max - b.max).slice(0, 7)) {
      ctx.fillStyle = COL[p.s.id]; ctx.fillText(p.s.name, X, y);
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillText(`${clock(p.max, false)} · ${Math.round(p.maxEl)}° high`, X + 72 * DPR, y);
      y += 19 * DPR;
    }
    }
    $('#s-out').innerHTML = hp ? `
      <div class="say">A fire that starts at ${clock(tFrom, false)} is seen by <b>${esc(hp.sat.name)}</b> at <b>${clock(hp.t, false)}</b>, ${fmtMin((hp.t - tFrom) * 15 / 60)} later.</div>
      <div class="row"><span>Elevation when it fires</span><span>${hp.el.toFixed(1)}°</span></div>
      <div class="row"><span>Heat pixel</span><span>${hp.sat.pixel} m wide</span></div>
      <div class="ms">${SATS.length} orbits propagated with J2 · ${ms.toFixed(1)} ms</div>` : '<div class="say b">No heat satellite overhead in the next hours.</div>';
  }
  tIn.addEventListener('input', debounce(draw));
  addEventListener('resize', debounce(draw));
  draw();
}

// ================================================================= 5. LOS LAB
function losLab() {
  const root = $('#lab-los'); if (!root) return;
  const cv = $('canvas', root), v = makeView(cv, -2.6, -1.4, 11, 0.62);
  const hIn = $('#l-h');
  const S = { cam: [-4.05, -1.62] };
  const NG = 150, R = 4.2;
  const over = document.createElement('canvas'); over.width = over.height = NG;
  const ox = over.getContext('2d'), img = ox.createImageData(NG, NG);
  function compute() {
    const t0 = performance.now(), agl = +hIn.value, d = img.data; let vis = 0, tot = 0;
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
      const x = S.cam[0] + (i / (NG - 1) - 0.5) * 2 * R, y = S.cam[1] - (j / (NG - 1) - 0.5) * 2 * R, k = (j * NG + i) * 4;
      const r = Math.hypot(x - S.cam[0], y - S.cam[1]);
      if (r > R) { d[k + 3] = 0; continue; }
      tot++;
      const ok = los(S.cam[0], S.cam[1], agl, x, y, 2, 0.05);
      if (ok) { vis++; d[k] = 90; d[k + 1] = 209; d[k + 2] = 255; d[k + 3] = 120; }
      else { const hatch = ((i + j) % 6) < 2; d[k] = 255; d[k + 1] = 90; d[k + 2] = 90; d[k + 3] = hatch ? 120 : 34; }
    }
    ox.putImageData(img, 0, 0);
    S.ms = performance.now() - t0; S.pct = vis / tot; S.n = tot;
    draw();
  }
  function draw() {
    v.size(); baseMap(v);
    const { ctx } = v, [a, b] = v.px(S.cam[0] - R, S.cam[1] + R);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(over, a, b, 2 * R * v.k, 2 * R * v.k); ctx.imageSmoothingEnabled = true;
    dot(v, S.cam, 6, '#5ad1ff', '#fff'); tag(v, S.cam, `camera, ${hIn.value} m mast`, '#fff', -12);
    $('#l-out').innerHTML = `<div class="say">This camera can see <b>${Math.round(S.pct * 100)}%</b> of the ground within ${R} km.</div>
      <div class="row"><span>Hidden behind hills</span><span class="bad">${Math.round((1 - S.pct) * 100)}%</span></div>
      <div class="ms">${S.n.toLocaleString('en-US')} sight lines over real terrain, with Earth curvature · ${S.ms.toFixed(0)} ms</div>`;
  }
  cv.addEventListener('click', e => { S.cam = v.event(e); compute(); });
  hIn.addEventListener('input', () => { $('#l-hv').textContent = hIn.value + ' m'; });
  hIn.addEventListener('change', compute);
  addEventListener('resize', debounce(draw));
  compute();
}

// ================================================================ 6. EVAC LAB
async function evacLab() {
  const root = $('#lab-evac'); if (!root) return;
  const { evacRun, carsAt } = await import('../js/evac.js');
  const cv = $('canvas', root), v = makeView(cv, 0.6, -2.0, 7.5, 0.6);
  const ch = $('#e-chart'), cx = ch.getContext('2d');
  const runs = { split: evacRun('split'), west: evacRun('west') };
  const S = { plan: 'split', sec: 0, playing: true };
  const end = Math.max(runs.split.counts.at(-1).min, runs.west.counts.at(-1).min) * 60;
  function chart() {
    const w = Math.round(ch.clientWidth * DPR) || 600, h = Math.round(110 * DPR);
    if (ch.width !== w) { ch.width = w; ch.height = h; }
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, w, h);
    const maxM = end / 60, maxC = runs.split.cars, X = m => 8 * DPR + m / maxM * (w - 16 * DPR), Y = c => h - 18 * DPR - c / maxC * (h - 30 * DPR);
    cx.strokeStyle = 'rgba(255,255,255,.08)'; cx.lineWidth = DPR;
    for (let m = 0; m <= maxM; m += 10) { cx.beginPath(); cx.moveTo(X(m), 6 * DPR); cx.lineTo(X(m), h - 18 * DPR); cx.stroke(); cx.fillStyle = 'rgba(255,255,255,.4)'; cx.font = `${10 * DPR}px Inter, sans-serif`; cx.fillText(m + ' min', X(m) + 2 * DPR, h - 5 * DPR); }
    for (const [k, col] of [['west', '#ff6b6b'], ['split', '#ffd166']]) {
      cx.beginPath(); runs[k].counts.forEach((c, i) => { const x = X(c.min), y = Y(c.safe); i ? cx.lineTo(x, y) : cx.moveTo(x, y); });
      cx.strokeStyle = col; cx.lineWidth = (S.plan === k ? 2.4 : 1.3) * DPR; cx.globalAlpha = S.plan === k ? 1 : 0.55; cx.stroke(); cx.globalAlpha = 1;
    }
    cx.strokeStyle = '#fff'; cx.beginPath(); cx.moveTo(X(S.sec / 60), 6 * DPR); cx.lineTo(X(S.sec / 60), h - 18 * DPR); cx.stroke();
  }
  function draw() {
    v.size(); baseMap(v);
    const res = runs[S.plan], c = carsAt(res, S.sec);
    if (c && c.pos) {
      const { ctx } = v; ctx.fillStyle = '#ffd166';
      for (let i = 0; i < c.pos.length; i += 2) { if (Number.isNaN(c.pos[i])) continue; const [a, b] = v.px(c.pos[i], c.pos[i + 1]); ctx.fillRect(a - 1.3 * DPR, b - 1.3 * DPR, 2.6 * DPR, 2.6 * DPR); }
    }
    chart();
    const left = res.cars - (c ? c.c.safe : 0);
    $('#e-out').innerHTML = `
      <div class="say">${S.plan === 'split' ? 'Both roads out' : 'One road out'}: everyone is clear in <b>${Math.round(res.clearMin)} min</b>.</div>
      <div class="row"><span>Cars simulated</span><span>${res.cars}</span></div>
      <div class="row"><span>Still in the zone</span><span>${left}</span></div>
      <div class="row"><span>Longest queue</span><span>${res.maxQ} cars on ${({ SKY: 'Skyline Road', PHW: 'Pine Hollow Road' })[res.maxQroad] || 'a side street'}</span></div>
      <div class="ms">minute ${Math.round(S.sec / 60)} · simulated in ${res.ms.toFixed(0)} ms</div>`;
  }
  let last = performance.now(), on = false;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (S.playing) { S.sec += dt * 60 * 6; if (S.sec > end + 60) S.sec = 0; }
    draw();
    if (on) requestAnimationFrame(loop);
  }
  new IntersectionObserver(es => { const was = on; on = es.some(e => e.isIntersecting); if (on && !was) { last = performance.now(); requestAnimationFrame(loop); } }).observe(cv);
  root.querySelectorAll('[data-plan]').forEach(b => b.addEventListener('click', () => {
    S.plan = b.dataset.plan; S.sec = 0;
    root.querySelectorAll('[data-plan]').forEach(x => x.classList.toggle('pri', x === b));
  }));
  draw();
}

// ============================================================= 7. RE-SIM LAB
async function resimLab() {
  const root = $('#lab-resim'); if (!root) return;
  const E = await import('../js/engine.js');
  const { evacRun } = await import('../js/evac.js');
  const boxes = [...root.querySelectorAll('input[data-p]')];
  const strip = $('canvas', root), sx = strip.getContext('2d');
  function runIt() {
    const actions = boxes.filter(b => !b.checked).map(b => ({ type: 'decide', id: b.dataset.p, ok: false, t: 0, by: 'You' }));
    const S = E.run(actions);
    const g = E.gridState(200);
    const e41 = S.e41Blocked ? `<span class="bad">stuck at ${clock(S.e41Blocked, false)}, road burning</span>` : '<span class="good">reaches Pine Hollow</span>';
    const sheriff = S.vStopped ? `<span class="good">stopped at ${clock(S.vStopped, false)}</span>` : '<span class="bad">gets away</span>';
    const fire = S.contained ? `<span class="good">contained at ${clock(S.contained, false)}</span>` : '<span class="bad">not contained</span>';
    const hosp = g.hospital === 'Grid power' ? '<span class="good">keeps grid power</span>' : '<span class="bad">on backup generator</span>';
    const evac = S.props.P7 && S.props.P7.status === 'approved' ? `<span class="good">1,860 people out in ${Math.round(evacRun('split').clearMin)} min</span>` : '<span class="bad">no order sent</span>';
    const good = [S.vStopped, S.contained, g.hospital === 'Grid power', !S.e41Blocked].filter(Boolean).length;
    $('#r-out').innerHTML = `
      <div class="say${good < 4 ? ' b' : ''}">${good === 4 ? 'Best outcome: everyone safe, pilot stopped, lights on.' : 'Your decisions changed the night. See what happened below.'}</div>
      <div class="row"><span>Drone pilot</span>${sheriff}</div>
      <div class="row"><span>Engine 41</span>${e41}</div>
      <div class="row"><span>The fire</span>${fire}</div>
      <div class="row"><span>Hospital at 2:42 AM</span>${hosp}</div>
      <div class="row"><span>Pine Hollow</span>${evac}</div>
      <div class="ms">whole night re-simulated: ${S.frames.length} frames, ${S.events.length} events, ${S.ms.toFixed(0)} ms</div>`;
    // event strip
    const w = Math.round(strip.clientWidth * DPR) || 600, h = Math.round(46 * DPR);
    if (strip.width !== w) { strip.width = w; strip.height = h; }
    sx.clearRect(0, 0, w, h);
    sx.fillStyle = 'rgba(255,255,255,.06)'; sx.fillRect(0, h / 2 - 1, w, 2);
    const col = { crit: '#ff6b6b', warn: '#ffb547', ok: '#5fd39a', ai: '#b392ff', info: '#9fb0ff' };
    for (const e of S.events) { sx.fillStyle = col[e.sev] || '#9fb0ff'; const x = e.t / E.END * (w - 4 * DPR) + 2 * DPR; sx.fillRect(x - DPR, 8 * DPR, 2 * DPR, h - 16 * DPR); }
  }
  boxes.forEach(b => b.addEventListener('change', runIt));
  $('#r-all').addEventListener('click', () => { boxes.forEach(b => (b.checked = true)); runIt(); });
  runIt();
}

// ============================================================= 8. RULES LAB
async function rulesLab() {
  const out = $('#rl-out'); if (!out) return;
  const E = await import('../js/engine.js');
  const rows = [];
  let total = 0;
  for (const r of E.RULES) {
    const S = E.run([{ type: 'rule', id: r.id, on: false, t: 0, by: 'You' }]);
    total += S.ms;
    const lost = [];
    if (!S.vStopped) lost.push('the pilot gets away');
    if (!S.contained) lost.push('the fire is not contained');
    if (S.e41Blocked) lost.push('Engine 41 drives into the fire');
    if (!S.gridSwitched) lost.push('the hospital goes onto backup power');
    if (!S.props.P7) lost.push('nobody is told to leave Pine Hollow');
    if (!S.heldAt) lost.push('nobody stops the person at the plant');
    if (!S.policeAt) lost.push('the police get no report');
    if (!S.props.P8) lost.push('the evidence is never sealed');
    if (!S.props.P4 && !lost.length) lost.push('no drone maps the real fire edge (the forecast still holds tonight)');
    if (!S.props.P1 && S.vStopped) lost.splice(0, 0, 'no drone follows the intruder (the plate camera still finds the SUV)');
    rows.push(`<div class="row"><span><b>${r.id}</b> off · ${esc(r.then.charAt(0).toLowerCase() + r.then.slice(1))}</span><span class="${lost.length && !lost[0].includes('(') ? 'bad' : 'warn'}">${esc(lost.join('; ') || 'nothing changes')}</span></div>`);
  }
  out.innerHTML = rows.join('') + `<div class="ms">${E.RULES.length} full replays of the night, ${total.toFixed(0)} ms in your browser</div>`;
}

// ============================================================= 9. FACES LAB
async function facesLab() {
  const F = await import('../js/faces.js'), n = $('#fa-n');
  const draw = () => {
    const need = +n.value, e = F.errors(need), pc = v => (v / e.n * 100).toFixed(1) + '%';
    $('#fa-v').textContent = need.toFixed(2);
    $('#fa-out').innerHTML = `<div class="row"><span>Strangers let in (false accept rate)</span><span class="${e.wrongIn ? 'bad' : 'good'}">${e.wrongIn} of ${e.n} · ${pc(e.wrongIn)}</span></div>
      <div class="row"><span>Staff turned away (false reject rate)</span><span class="${e.wrongOut ? 'warn' : 'good'}">${e.wrongOut} of ${e.n} · ${pc(e.wrongOut)}</span></div>
      <div class="row"><span>The person tonight</span><span class="${F.CHECKS.yard.best.score >= need ? 'bad' : 'good'}">best score ${F.CHECKS.yard.best.score.toFixed(2)} · ${F.CHECKS.yard.best.score >= need ? 'let in by mistake' : 'not staff'}</span></div>`;
  };
  n.addEventListener('input', draw); draw();
}

// ------------------------------------------------------------------ boot
const sections = [['#lab-fire', fireLab], ['#lab-track', trackLab], ['#lab-tdoa', tdoaLab], ['#lab-sat', satLab], ['#lab-los', losLab], ['#lab-evac', evacLab], ['#lab-resim', resimLab], ['#lab-rules', rulesLab], ['#lab-faces', facesLab]];
(async () => {
  // The tracker and satellite labs need no terrain; the rest wait for it.
  trackLab(); satLab();
  await loadTerrain();
  SHADE = hillshade();
  for (const [sel, fn] of sections) {
    if (sel === '#lab-track' || sel === '#lab-sat') continue;
    const el = $(sel); if (!el) continue;
    visible(el).then(() => { try { fn(); } catch (err) { console.error(sel, err); } });
  }
  document.body.classList.add('labs-ready');
})();
void _r; void CELL;
