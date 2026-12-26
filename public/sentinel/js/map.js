// The common operating picture: a 3D terrain map in WebGL (three.js), with
// a custom shader for hillshade, contours, fire, coverage and evacuation
// zones, and HTML markers projected on top so labels stay crisp.

import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { SIZE, N, G, H, hAt } from './terrain.js';
import { WIND } from './fire.js';
import { DEVICES } from './world.js';
import { loadGround, groundMaterial, outerMesh, skyMesh, lampPoints } from './ground.js';
import * as Blaze from './blaze.js';
import { siteTextures, buildPlant, buildSteam, droneModel, personModel } from './plant.js';
import { loadPeople, stride, gait } from './people.js';
import * as Post from './post.js';

export const EX = 1.6; // vertical exaggeration, the same as in the shadows of ground.js
const Y = (x, y, agl = 0) => (Math.max(hAt(x, y), 0) + agl) / 1000 * EX;
export const v3 = (x, y, agl = 0) => new THREE.Vector3(x, Y(x, y, agl), -y);

let renderer, scene, camera, controls, mat, ovTex, ovData, prTex, prData, marksEl, wrap, cars = null;
let Q = { tier: 2, dpr: 1, dprMax: 1 }, sky = null, beacons = null, alive = [], busy = true, lastDraw = 0, moving = false;
const perf = { acc: 0, n: 0, since: 0, good: 0, fps: 60 };
const dyn = new Map(); // dynamic lines by key
const statics = {};    // static line groups by layer
let fly = null, pickCb = null;
const marks = new Map();

export async function init(el) {
  wrap = el;
  Q = tierGuess();
  renderer = new THREE.WebGLRenderer({ antialias: Q.tier > 1, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  refineTier();
  renderer.setPixelRatio(Q.dpr);
  renderer.setClearColor(0x05070a);
  el.appendChild(renderer.domElement);
  marksEl = document.createElement('div');
  marksEl.className = 'marks';
  el.appendChild(marksEl);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, 0.02, 220);
  camera.position.set(-6.5, 9.5, 11);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(-1.2, 0, 1.2);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.38;
  controls.minDistance = 0.15;
  controls.maxDistance = 38;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;

  const T = await loadGround(Q.small || Q.tier < 2);
  sky = skyMesh(); scene.add(sky);
  buildTerrain(T);
  buildBeacons();
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(el);
  resize();
  renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const p = groundAt(e.clientX, e.clientY);
    if (p && pickCb) pickCb(p, e);
  });
}
let downAt = null;

function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px';
  renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function buildTerrain(T) {
  const seg = Q.tier >= 2 && !Q.small ? N - 1 : 255;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const hgt = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = -pos.getZ(i);
    const h = hAt(x, y);
    hgt[i] = h;
    pos.setY(i, Math.max(h, -2) / 1000 * EX);
  }
  geo.setAttribute('aH', new THREE.BufferAttribute(hgt, 1));
  ovData = new Uint8Array(G * G * 4);
  for (let i = 0; i < G * G; i++) { ovData[i * 4] = 255; ovData[i * 4 + 1] = 255; }
  ovTex = new THREE.DataTexture(ovData, G, G, THREE.RGBAFormat);
  ovTex.magFilter = ovTex.minFilter = THREE.LinearFilter;
  ovTex.needsUpdate = true;
  // Second overlay: fire ensemble probability (R) = share of the 100 runs that burn each cell.
  prData = new Uint8Array(G * G * 4);
  prTex = new THREE.DataTexture(prData, G, G, THREE.RGBAFormat);
  prTex.magFilter = prTex.minFilter = THREE.LinearFilter;
  prTex.needsUpdate = true;

  const site = siteTextures();
  mat = groundMaterial(T, { ov: ovTex, pr: prTex, light: Blaze.lightTex, site, high: Q.tier >= 2 });
  const outer = outerMesh(), lamps = lampPoints(T, Y, Q.tier < 2), plant = buildPlant(Y, EX, site), steam = buildSteam(Y, WIND.from, Q.tier);
  scene.add(tiles(geo, seg), outer, lamps, plant.mesh, plant.wires, steam, ...Blaze.build(Q.tier));
  alive = [mat, sky.material, outer.material, lamps.material, plant.mesh.material, steam.material];
}

// The land in 64 squares. The graphics card skips the ones out of sight, and starts with
// the closest, so it doesn't color hills that are behind other hills.
function tiles(geo, seg) {
  const T = new THREE.Group(), n = 8, pos = geo.attributes.position, p = new THREE.Vector3(), edge = k => Math.round(k * seg / n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const g = new THREE.BufferGeometry(), index = [], box = new THREE.Box3(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    for (let y = edge(j); y < edge(j + 1); y++) for (let x = edge(i); x < edge(i + 1); x++) { const a = y * (seg + 1) + x, b = a + seg + 1; index.push(a, b, a + 1, b, b + 1, a + 1); for (const q of [a, b + 1]) box.expandByPoint(p.fromBufferAttribute(pos, q)); }
    g.setIndex(index); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); T.add(new THREE.Mesh(g, mat));
  }
  geo.index = null; return T;
}

// The drones, big enough to be seen from far away. `list`: id, place, height, whose it is, where it goes.
const fleet = new Map();
export function setDrones(list) {
  for (const d of fleet.values()) d.on = false;
  for (const q of list) {
    let d = fleet.get(q.id); if (!d) { d = { m: droneModel(q.ours ? '#58b8ff' : '#ff2f1c') }; scene.add(d.m); fleet.set(q.id, d); }
    d.on = true; d.q = q;
  }
  for (const d of fleet.values()) d.m.visible = d.on;
}
function stepDrones(ts) {
  for (const { m, q, on } of fleet.values()) {
    if (!on) continue; m.position.copy(v3(q.p[0], q.p[1], q.alt)); m.position.y += Math.sin(ts * 1.7 + q.p[0] * 9) * 0.002; const far = m.position.distanceTo(camera.position);
    m.scale.setScalar(Math.min(0.30, Math.max(0.012, far * (q.size || 0.045)))); m.rotation.set(0, Math.atan2(q.v?.[1] || 0, q.v?.[0] ?? 1), -0.16 + Math.sin(ts * 2.1 + q.p[1] * 7) * 0.03, 'YXZ'); m.userData.disc.uniforms.uTime.value = ts;
  }
}

// Someone on foot. Drawn bigger than life, or nobody would find them from up here.
let walker = null;
export const peopleReady = () => loadPeople().then(P => { if (!walker) { walker = { m: personModel(P.stranger), body: P.stranger, at: null, way: 0, steps: 0, speed: 0, rest: 1, still: 0 }; walker.m.visible = false; scene.add(walker.m); } }).catch(() => {});
export function setPerson(p) {
  if (!walker) return;
  walker.m.visible = !!p; if (!p) { walker.at = null; return; }
  if (!walker.at || Math.hypot(p[0] - walker.at[0], p[1] - walker.at[1]) > 0.05) walker.fresh = true;
  if (walker.at) { const dx = p[0] - walker.at[0], dy = p[1] - walker.at[1], d = Math.hypot(dx, dy); if (d > 1e-7 && d < 0.05) { walker.want = Math.atan2(dx, -dy); if (walker.fresh) { walker.way = walker.want; walker.rest = 0; walker.speed = 1.2; walker.fresh = false; } walker.gone = (walker.gone || 0) + d; } }
  walker.at = p;
}
function stepPerson(dt) {
  if (!walker?.at) return; const { m } = walker, who = m.userData.who, far = Math.hypot(camera.position.x - walker.at[0], camera.position.z + walker.at[1]), size = Math.min(0.014, Math.max(0.004, far * 0.075)), k = who.tall / size;
  const meters = (walker.gone || 0) * k; walker.gone = 0; if (dt > 0) walker.speed += (meters / dt - walker.speed) * Math.min(1, dt * 9);
  // Slows down into standing, instead of freezing in the middle of a step.
  walker.steps += meters / stride(walker.body, Math.min(1.7, walker.speed)); const rest = walker.speed < 0.25 ? 1 : 0; walker.rest += (rest - walker.rest) * Math.min(1, dt * 6); walker.still = walker.rest > 0.05 ? walker.still + dt : 0;
  const turn = ((walker.want ?? 0) - walker.way + Math.PI * 3) % (Math.PI * 2) - Math.PI; walker.way += turn * Math.min(1, dt * 4.5);
  m.position.copy(v3(walker.at[0], walker.at[1], 0.4)); m.scale.setScalar(1 / k); m.rotation.y = walker.way;
  who.move([...gait(walker.body, Math.min(1.7, Math.max(0.7, walker.speed)), walker.steps, 0).map(([a, s, n]) => [a, s * (1 - walker.rest), n]), ['still', walker.rest, 1 + walker.still]]);
}

// ---------- quality: a first guess from the device, then adapt to real frame times ----------
function tierGuess() {
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  const forced = +new URLSearchParams(location.search).get('q'); // ?q=1..3 forces a tier (testing)
  const tier = forced >= 1 && forced <= 3 ? forced : mobile ? 2 : cores >= 8 && mem >= 8 ? 3 : 2;
  const dprMax = Math.min(devicePixelRatio || 1, tier === 2 && !mobile ? 1.5 : 2);
  return { tier, small: mobile, dprMin: Math.min(1, dprMax), dprMax, dpr: dprMax, gpu: '', forced: forced >= 1 };
}
function refineTier() {
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    Q.gpu = gpu;
    if (Q.forced) return;
    if (/swiftshader|llvmpipe|software|basic render|mali-(4|t|g[35]\d\b)|adreno \(tm\) [345]/i.test(gpu)) { Q.tier = 1; Q.dprMax = Math.min(Q.dprMax, 1); Q.dpr = Q.dprMax; }
    else if (/intel.*(hd|uhd) graphics [0-9]{3}\b/i.test(gpu) && Q.tier > 2) { Q.tier = 2; Q.dprMax = Math.min(Q.dprMax, 1.5); Q.dpr = Q.dprMax; }
  } catch { /* keep the guess */ }
}
// Watches the time between pictures. A new sharpness waits for the next cut (settle), so
// nothing jumps in the middle of a shot. Some phones draw 30 pictures a second to save
// battery: when fewer pixels don't help, that is the reason, and the sharpness comes back.
function adapt(dt) {
  perf.acc += dt; perf.n++; perf.since += dt;
  if (perf.since < 2 || Q.forced) return;
  const avg = perf.acc / perf.n; perf.fps = 1 / avg;
  perf.acc = 0; perf.n = 0; perf.since = 0; if (Q.next || Q.capped) return;
  if (perf.before) { if (avg > perf.before.avg * 0.88) { Q.next = perf.before.dpr; Q.capped = true; } perf.before = null; return; }
  if (avg > 1 / 45) { if (Q.dpr > Q.dprMin) { Q.next = Math.max(Q.dprMin, Q.dpr * Math.max(0.6, Math.sqrt(1 / 62 / avg))); perf.before = { avg, dpr: Q.dpr }; } else if (Q.tier > 1) simpler(); }
}
/** Called when the picture changes anyway. */
export function settle() { perf.acc = perf.n = perf.since = 0; if (!Q.next) return; Q.dpr = Q.next; Q.next = 0; renderer.setPixelRatio(Q.dpr); resize(); }

/** Before the film: draws what is still to come once, so the graphics card has it ready, then measures how sharp it can be. `scenes` put things in place. */
export function rehearse(scenes) {
  const gl = renderer.getContext(), px = new Uint8Array(4), shown = [];
  const shot = () => { const t = performance.now(); lastDraw = 0; render(t + 100); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
  scene.traverse(o => { if (!o.visible) { shown.push(o); o.visible = true; } }); renderer.compile(scene, camera); for (const o of shown) o.visible = false;
  for (const f of scenes) { f(); shot(); }
  if (Q.forced) return; let ms = shot(); if (ms < 60) { const L = [shot(), shot(), shot()].sort((a, b) => a - b); ms = L[1]; }
  if (ms > 11) { Q.dpr = Math.max(Q.dprMin, Q.dpr * Math.sqrt(11 / ms)); if (ms > 40 && Q.tier > 1) simpler(); renderer.setPixelRatio(Q.dpr); resize(); }
  perf.acc = perf.n = perf.since = 0;
}
// Still slow with fewer pixels: leave out the smallest waves, the grain of the ground and the smoothed edges.
function simpler() { Q.tier = 1; mat.defines = {}; mat.needsUpdate = true; Post.simple(); }
export const quality = () => ({ tier: Q.tier, dpr: Q.dpr, dprMax: Q.dprMax, fps: Math.round(perf.fps), gpu: Q.gpu });
// While nothing moves, the map redraws at about 20 fps instead of 60.
export function setBusy(b) { busy = b; }

// Soft glowing points (a cheap bloom): red aviation beacons on towers, relays
// and the plant stacks, blinking out of phase.
const spriteVS = 'attribute float aS; attribute float aPh; attribute vec3 aC; varying float vPh; varying vec3 vC; uniform float uPx; void main(){ vPh = aPh; vC = aC; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aS * uPx / -mv.z; gl_Position = projectionMatrix * mv; }';
function buildBeacons() {
  const pts = [];
  for (const d of DEVICES) if (d.kind === 'tower' || d.kind === 'relay' || d.kind === 'radar') pts.push([d.p[0], d.p[1], (d.agl || 20) + 8, d.kind === 'tower' ? 1 : 0.6]);
  pts.push([-4.372, -1.545, 66, 0.8], [-4.372, -1.635, 66, 0.8]);
  const n = pts.length, pos = new Float32Array(n * 3), aS = new Float32Array(n), aPh = new Float32Array(n), aC = new Float32Array(n * 3);
  pts.forEach(([x, y, agl, s], i) => { pos.set([x, Y(x, y, agl), -y], i * 3); aS[i] = 60 * s; aPh[i] = (i * 0.37) % 1; aC.set([1, 0.16, 0.12], i * 3); });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  geo.setAttribute('aPh', new THREE.BufferAttribute(aPh, 1)); geo.setAttribute('aC', new THREE.BufferAttribute(aC, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
    vertexShader: spriteVS,
    fragmentShader: 'varying float vPh; varying vec3 vC; uniform float uTime; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float on = 0.25 + 0.75 * step(0.55, fract(uTime * 0.7 + vPh)); float a = (exp(-r * r * 9.0) * 0.9 + exp(-r * 2.6) * 0.25) * on; gl_FragColor = vec4(vC * a, a); }',
  });
  beacons = new THREE.Points(geo, m); beacons.frustumCulled = false; beacons.renderOrder = 6;
  scene.add(beacons);
}

export function setOverlay(fn) {
  // fn(i, j) -> [r, g, b, a] (0..255) or null to keep
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const v = fn(i, j);
    if (!v) continue;
    const k = (j * G + i) * 4;
    for (let c = 0; c < 4; c++) if (v[c] != null) ovData[k + c] = v[c];
  }
  ovTex.needsUpdate = true;
}
export const uniforms = () => mat.uniforms;
export function setProb(prob) {
  for (let i = 0; i < prob.length; i++) prData[i * 4] = prob[i];
  prTex.needsUpdate = true;
}

// Evacuating cars as one point cloud (about 900 points, updated every frame).
export function setCars(pos) {
  if (!cars) {
    const n = 1200, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    cars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd36b, size: 3.2, sizeAttenuation: false, transparent: true, opacity: 0.95, depthTest: false }));
    cars.renderOrder = 5; cars.frustumCulled = false;
    scene.add(cars);
  }
  if (!pos) { cars.visible = false; return; }
  cars.visible = true;
  const a = cars.geometry.attributes.position.array;
  let n = 0;
  for (let i = 0; i < pos.length; i += 2) {
    if (pos[i] !== pos[i]) continue;
    a[n * 3] = pos[i]; a[n * 3 + 1] = Y(pos[i], pos[i + 1], 6); a[n * 3 + 2] = -pos[i + 1]; n++;
  }
  cars.geometry.setDrawRange(0, n);
  cars.geometry.attributes.position.needsUpdate = true;
}
export const _ov = () => ovData;

export function line(pts, color, opacity = 1, dashed = false) {
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const m = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.08, gapSize: 0.06, depthTest: true })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const l = new THREE.Line(geo, m);
  if (dashed) l.computeLineDistances();
  return l;
}
// Polyline draped on the terrain.
export function drape(pts, agl = 6, step = 0.08) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let s = i === 1 ? 0 : 1; s <= n; s++) {
      const x = ax + (bx - ax) * s / n, y = ay + (by - ay) * s / n;
      out.push(v3(x, y, agl));
    }
  }
  return out;
}
export function circle(c, r, n = 64) { const a = []; for (let i = 0; i <= n; i++) { const w = i / n * Math.PI * 2; a.push([c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r]); } return a; }

// Static layers (built once, toggled on/off).
export function addStatic(layer, obj) {
  if (!statics[layer]) { statics[layer] = new THREE.Group(); scene.add(statics[layer]); }
  statics[layer].add(obj);
}
export function showLayer(layer, on) { if (statics[layer]) statics[layer].visible = on; }

// Dynamic line keyed by name; rebuilt only when its signature changes.
export function dline(key, pts3, color, opacity = 1, dashed = false, sig = null) {
  let rec = dyn.get(key);
  const s = sig ?? pts3.length + ':' + (pts3[0] ? pts3[0].x.toFixed(3) + pts3[pts3.length - 1].x.toFixed(3) + pts3[pts3.length - 1].z.toFixed(3) : '');
  if (rec && rec.sig === s) { rec.obj.visible = true; rec.used = true; return; }
  if (pts3.length < 2) { if (rec) rec.used = false; return; }
  // The same line with new points. Making a new one every picture would make the graphics card start over.
  if (rec && pts3.length <= rec.room) {
    const a = rec.obj.geometry.attributes.position; pts3.forEach((p, i) => a.setXYZ(i, p.x, p.y, p.z)); a.needsUpdate = true; rec.obj.geometry.setDrawRange(0, pts3.length);
    if (dashed) { const d = rec.obj.geometry.attributes.lineDistance; let sum = 0; pts3.forEach((p, i) => { if (i) sum += p.distanceTo(pts3[i - 1]); d.setX(i, sum); }); d.needsUpdate = true; }
    rec.obj.material.color.set(color); rec.obj.material.opacity = opacity; rec.obj.visible = true; rec.sig = s; rec.used = true; return;
  }
  if (rec) { scene.remove(rec.obj); rec.obj.geometry.dispose(); }
  const room = Math.ceil(pts3.length * 1.5) + 8, obj = line([...pts3, ...Array(room - pts3.length).fill(pts3.at(-1))], color, opacity, dashed);
  if (rec) { obj.material.dispose(); obj.material = rec.obj.material; } obj.geometry.setDrawRange(0, pts3.length); obj.frustumCulled = false;
  obj.renderOrder = 2;
  scene.add(obj);
  dyn.set(key, { obj, room, sig: s, used: true });
}
export function beginDyn() { for (const r of dyn.values()) r.used = false; }
export function endDyn() { for (const [k, r] of dyn) if (!r.used) r.obj.visible = false; }

// Wind particles
let wind = null;
export function windField(on, dirFrom, mph) {
  if (!wind) {
    const n = 520;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    wind = { obj: new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xcfe3ff, transparent: true, opacity: 0.28 })), p: [], n };
    for (let i = 0; i < n; i++) wind.p.push([(Math.random() - 0.5) * SIZE, (Math.random() - 0.5) * SIZE, Math.random()]);
    scene.add(wind.obj);
  }
  wind.obj.visible = on;
  wind.dir = dirFrom; wind.mph = mph;
}
function stepWind(dt) {
  if (!wind || !wind.obj.visible) return;
  const to = (wind.dir + 180) * Math.PI / 180, sp = wind.mph * 0.012;
  const dx = Math.sin(to) * sp, dy = Math.cos(to) * sp;
  const a = wind.obj.geometry.attributes.position.array;
  wind.p.forEach((q, i) => {
    q[0] += dx * dt * (0.8 + q[2] * 0.4); q[1] += dy * dt * (0.8 + q[2] * 0.4);
    q[2] += dt * 0.25;
    if (q[2] > 1 || Math.abs(q[0]) > SIZE / 2 || Math.abs(q[1]) > SIZE / 2) {
      const R = Math.min(8, camera.position.distanceTo(controls.target) * 0.6);
      q[0] = controls.target.x + (Math.random() - 0.5) * 2 * R; q[1] = -controls.target.z + (Math.random() - 0.5) * 2 * R; q[2] = 0;
    }
    const h = Y(q[0], q[1], 60), L = Math.min(0.22, wind.camd * 0.018);
    a.set([q[0], h, -q[1], q[0] - dx / sp * L, Y(q[0] - dx / sp * L, q[1] - dy / sp * L, 60), -(q[1] - dy / sp * L)], i * 6);
  });
  wind.obj.geometry.attributes.position.needsUpdate = true;
}

// HTML markers
export function mark(id, html, cls) {
  let m = marks.get(id);
  if (!m) {
    const el = document.createElement('div');
    el.className = 'mk ' + cls;
    el.dataset.id = id;
    marksEl.appendChild(el);
    m = { el, html: null, cls };
    marks.set(id, m);
  }
  if (m.html !== html) { m.el.innerHTML = html; m.html = html; }
  if (m.cls !== cls) { m.el.className = 'mk ' + cls + (m.el.classList.contains('quiet') ? ' quiet' : ''); m.cls = cls; }
  m.used = true;
  return m;
}
export function placeMark(id, x, y, agl = 0) { const m = marks.get(id); if (m) m.pos = [x, y, agl]; }
export function beginMarks() { for (const m of marks.values()) m.used = false; }
export function endMarks() { for (const [id, m] of marks) if (!m.used) { m.el.remove(); marks.delete(id); } }
const tmp = new THREE.Vector3();
// A name is hidden while it would cover a more important one.
const RANK = ['hostile', 'walker', 'pilot', 'fire', 'evac', 'ground', 'friend', 'big', 'place'];
const rank = m => { const i = RANK.findIndex(c => m.cls.split(' ').includes(c)); return i < 0 ? RANK.length : i; };
let turn = 0;
function clearNames() {
  if (turn++ % 12) return;
  const taken = [];
  const shown = [...marks.values()].filter(m => m.pos && m.at && !m.cls.includes('dev')).sort((a, b) => rank(a) - rank(b));
  for (const m of shown) {
    const l = m.el.querySelector('.l');
    if (!l) continue;
    if (m.measured !== m.html || turn % 120 === 1) { m.w = l.offsetWidth; m.h = l.offsetHeight; m.measured = m.html; }
    const mid = m.cls.includes('place'), x = m.at[0] + (mid ? -m.w / 2 : 10), y = m.at[1] + (mid ? -m.h / 2 : -8);
    const hit = taken.some(t => x < t[2] && x + m.w > t[0] && y < t[3] && y + m.h > t[1]);
    m.el.classList.toggle('quiet', hit);
    if (!hit) taken.push([x, y, x + m.w, y + m.h]);
  }
}
function layoutMarks() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  for (const m of marks.values()) {
    if (!m.pos) continue;
    tmp.copy(v3(m.pos[0], m.pos[1], m.pos[2]));
    const d = tmp.distanceTo(camera.position);
    tmp.project(camera);
    const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2;
    m.el.style.display = vis ? '' : 'none';
    m.at = vis ? [(tmp.x + 1) / 2 * w, (1 - tmp.y) / 2 * h] : null;
    if (vis) {
      m.el.style.transform = `translate3d(${m.at[0].toFixed(1)}px, ${m.at[1].toFixed(1)}px, 0)`;
      m.el.style.zIndex = String(1000 - Math.round(d * 10));
      m.el.classList.toggle('far', d > 16);
    }
  }
  clearNames();
}

export function onPick(cb) { pickCb = cb; }
// Ray march against the height field to find the ground under the cursor.
export function groundAt(cx, cy) {
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  let prev = null;
  for (let s = 0; s < 80; s += 0.02) {
    const p = o.clone().addScaledVector(d, s);
    const x = p.x, y = -p.z;
    if (Math.abs(x) > SIZE / 2 || Math.abs(y) > SIZE / 2) { if (prev) break; continue; }
    if (p.y <= Y(x, y)) return [x, y];
    prev = p;
  }
  return null;
}

export function flyTo(x, y, distKm = 7, tilt = 0.9, az = -0.55) {
  const target = new THREE.Vector3(x, Y(x, y), -y);
  const pos = new THREE.Vector3(x + Math.sin(az) * distKm * Math.sin(tilt), Y(x, y) + distKm * Math.cos(tilt), -y + Math.cos(az) * distKm * Math.sin(tilt));
  fly = { t: 0, a: { p: camera.position.clone(), t: controls.target.clone() }, b: { p: pos, t: target } };
}
export function zoom(f) {
  const off = camera.position.clone().sub(controls.target).multiplyScalar(f);
  fly = { t: 0, a: { p: camera.position.clone(), t: controls.target.clone() }, b: { p: controls.target.clone().add(off), t: controls.target.clone() } };
}

/** Puts the camera somewhere at once, without the flight. */
export function put(x, y, distKm, tilt, az) { goal = null; flyTo(x, y, distKm, tilt, az); camera.position.copy(fly.b.p); controls.target.copy(fly.b.t); fly = null; camera.lookAt(controls.target); }
/** Something else to draw instead of the map: the globe, or the drone's screen. Null brings the map back. */
let stage = null;
export function setStage(f) { stage = f; }

// While a scene plays, the camera follows a goal that keeps moving, like a helicopter
// shot. It has some weight: it speeds up and slows down softly.
let goal = null;
const speed = { p: new THREE.Vector3(), t: new THREE.Vector3() };
/** Is this place too far away to fly there in a second? */
export const isFar = (x, y, distKm) => Math.hypot(controls.target.x - x, controls.target.z + y) > distKm * 0.9 || camera.position.distanceTo(controls.target) > distKm * 3;
/** Where the camera should be: place, km away, how far it leans back, compass angle, and height of the target (m). */
export function aim(x, y, distKm, tilt, az, alt = 0, cut = false) {
  const h = Y(x, y) + alt / 1000 * EX, t = new THREE.Vector3(x, h, -y), p = new THREE.Vector3(x + Math.sin(az) * distKm * Math.sin(tilt), h + distKm * Math.cos(tilt), -y + Math.cos(az) * distKm * Math.sin(tilt));
  p.y = Math.max(p.y, Y(p.x, -p.z) + 0.06); if (cut) { camera.position.copy(p); controls.target.copy(t); goal = null; } if (!goal) { speed.p.set(0, 0, 0); speed.t.set(0, 0, 0); } goal = { p, t }; fly = null;
}
function soft(v, to, sp, dt) { const w = 2 / 0.62, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x ** 3); for (const k of ['x', 'y', 'z']) { const c = v[k] - to[k], q = (sp[k] + w * c) * dt; sp[k] = (sp[k] - w * q) * e; v[k] = to[k] + (c + q) * e; } }
function follow(dt) {
  if (!goal || !dt) return; soft(camera.position, goal.p, speed.p, dt); soft(controls.target, goal.t, speed.t, dt);
  camera.position.y = Math.max(camera.position.y, Y(camera.position.x, -camera.position.z) + 0.04); camera.lookAt(controls.target);
}

let last = performance.now();
export function render(time) {
  const dt = Math.min(0.1, (time - last) / 1000); last = time;
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 1.2);
    const k = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2;
    camera.position.lerpVectors(fly.a.p, fly.b.p, k);
    controls.target.lerpVectors(fly.a.t, fly.b.t, k);
    if (fly.t >= 1) fly = null;
  }
  moving = controls.update() || !!fly;
  // Idle: nothing playing, camera still. Redraw at ~20 fps to save battery.
  if (!busy && !moving && !stage && time - lastDraw < 50) return;
  const since = (time - lastDraw) / 1000, ddt = Math.min(0.25, since); lastDraw = time;
  adapt(ddt);
  const ts = time / 1000;
  marksEl.style.visibility = stage && !stage.marks ? 'hidden' : '';
  if (stage && !stage.map) { stage.draw({ renderer, w: wrap.clientWidth, h: wrap.clientHeight, now: time, dt: ddt, small: Q.tier < 2, dpr: Q.dpr }); return; }
  for (const m of alive) m.uniforms.uTime.value = ts;
  sky.position.copy(camera.position); follow(Math.min(1, since)); stepDrones(ts); stepPerson(ddt);
  const px = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)) / 1000;
  if (beacons) { beacons.material.uniforms.uTime.value = ts; beacons.material.uniforms.uPx.value = px; }
  alive[3].uniforms.uPx.value = px;
  Blaze.step(mat.uniforms.uFire.value, ts, ovData, Y);
  if (wind) wind.camd = camera.position.distanceTo(controls.target);
  stepWind(ddt);
  Post.render(renderer, scene, camera, ts, Q.tier);
  layoutMarks();
  if (stage) stage.draw({ renderer, w: wrap.clientWidth, h: wrap.clientHeight, now: time, dt: ddt, small: Q.tier < 2, dpr: Q.dpr });
}
export const THREE_ = THREE;
export const add = o => scene.add(o);
export const canvas = () => renderer.domElement;
export const parts = () => ({ scene, camera, renderer });
export const cameraDistance = () => camera.position.distanceTo(controls.target);
