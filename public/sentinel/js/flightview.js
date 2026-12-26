// What the drone's screen shows, drawn from the flight in drone.js:
// the night camera, the map its laser builds, and three charts.
// All of it reads the same moment `t`, so the three always agree.

import * as THREE from './vendor/three.module.min.js';
import { fly, scan, at, rng, BOXES, TANKS, POLES, TREES, WIRES, FENCE, GUARD, guardAt, personAt, LENGTH, DT, KEEP } from './drone.js';

const FT = 3.28084, MPH = 2.23694;
const V = (x, y, z) => new THREE.Vector3(x, z, -y); // metres in the yard -> the 3D scene
let F = null, night = null, laser = null, scanned = 0;
const pts = [];

/** Works out the flight. Call `more()` until it is true: the laser is done in small parts. */
export function prepare() { F ||= fly(); return F; }
export function more(steps = 12, beams) {
  prepare(); const to = Math.min(F.track.length, scanned + steps);
  for (; scanned < to; scanned++) scan(F, scanned, pts, beams);
  return scanned === F.track.length;
}

// ---------- the night camera ----------
// One mesh for everything that stands still. `heat` is how warm it is, 0 to 1.
function builder() {
  const pos = [], nor = [], heat = [], rough = [];
  const add = (geo, h, r = 0.05, m) => {
    if (m) geo.applyMatrix4(m); const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); heat.push(h); rough.push(r); }
  };
  const box = (x, y, z, w, d, h, t, r) => add(new THREE.BoxGeometry(w, h, d).translate(x, z + h / 2, -y), t, r);
  const post = (x, y, z, r, h, t, r2 = r, sides = 10) => add(new THREE.CylinderGeometry(r2, r, h, sides).translate(x, z + h / 2, -y), t, 0.04);
  const rod = (a, b, r, t) => { const A = V(...a), B = V(...b), d = B.clone().sub(A); add(new THREE.CylinderGeometry(r, r, d.length(), 5), t, 0.02, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); };
  const done = () => { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['heat', heat, 1], ['rough', rough, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; };
  return { add, box, post, rod, done };
}

function yard() {
  const B = builder(), r = rng(7);
  for (const [x, y, w, d, h, what] of BOXES) {
    if (what === 'building') {
      B.box(x, y, 0, w * 2, d * 2, h, 0.36, 0.05); B.box(x, y, h, w * 2 + 0.5, d * 2 + 0.5, 0.35, 0.2);
      for (let k = 0; k < 7; k++) { const u = x - w + 2.2 + k * 3.3; if (Math.abs(u - 18) < 1.4) continue; B.box(u, y - d, 2.9, 1.7, 0.16, 1.6, 0.62, 0.02); B.box(u, y - d - 0.06, 3, 1.5, 0.14, 1.4, 0.13, 0.02); B.box(u, y - d - 0.1, 3, 0.07, 0.14, 1.4, 0.5, 0); }
      for (let k = 0; k < 3; k++) { const u = y - d + 2.4 + k * 4; B.box(x - w, u, 2.9, 0.16, 1.7, 1.6, 0.62, 0.02); B.box(x - w - 0.06, u, 3, 0.14, 1.5, 1.4, 0.13, 0.02); }
      B.box(18, y - d, 0, 1.5, 0.2, 2.5, 0.58); B.box(18, y - d - 0.07, 0.05, 1.2, 0.2, 2.25, 0.42); B.box(18.42, y - d - 0.2, 1.05, 0.08, 0.1, 0.16, 0.8); B.box(18, y - d - 0.7, 2.75, 2.2, 1.4, 0.12, 0.28); B.box(19.3, y - d - 0.12, 2.2, 0.24, 0.2, 0.3, 1); B.box(18, y - d - 0.8, 0, 2.4, 1.6, 0.14, 0.3);
      for (const k of [-w, w]) B.post(x + k * 0.985, y - d - 0.1, 0, 0.07, h, 0.44);
      for (let k = 0; k < 9; k++) B.box(x, y - d - 0.01, 0.6 + k * 0.62, w * 2 + 0.02, 0.05, 0.03, 0.3, 0);
    } else if (what === 'transformer') {
      B.box(x, y, 0, 6.8, 5, 0.3, 0.3); B.box(x, y, 0.3, 4.4, 2.6, 2.9, 0.74, 0.03);
      for (const s of [-1, 1]) for (let k = 0; k < 11; k++) B.box(x - 1.9 + k * 0.38, y + s * 1.65, 0.7, 0.1, 0.62, 2.2, 0.92, 0.02);
      for (const s of [-1, 1]) B.rod([x - 2, y + s * 1.6, 2.95], [x + 2, y + s * 1.6, 2.95], 0.09, 0.95);
      B.add(new THREE.CylinderGeometry(0.42, 0.42, 3, 14).rotateZ(Math.PI / 2).translate(x, 3.95, -(y + 0.8)), 0.82, 0.03);
      for (const k of [-1.4, 0, 1.4]) { B.post(x + k, y - 0.5, 3.2, 0.09, 1.7, 0.5); for (let j = 0; j < 6; j++) B.post(x + k, y - 0.5, 3.35 + j * 0.22, 0.24, 0.07, 0.42, 0.15); B.rod([x + k, y - 0.5, 4.9], [x + k, 3 + k, 10.4], 0.035, 0.6); }
      B.box(x + 2.5, y - 0.6, 0.6, 0.5, 0.9, 1.3, 0.6);
    } else if (what === 'truck') {
      B.box(x - 0.6, y, 0.55, 3.4, 2, 0.75, 0.3); B.box(x + 1.55, y, 0.55, 1.5, 1.95, 1.5, 0.34); B.box(x + 1.5, y, 1.35, 1.56, 1.8, 0.55, 0.12); B.box(x + 2.32, y, 0.6, 0.1, 1.6, 0.55, 0.78);
      for (const a of [-1.5, 1.5]) for (const s of [-0.9, 0.9]) B.add(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16).rotateX(Math.PI / 2).translate(x + a, 0.42, -(y + s)), 0.55);
    } else if (what === 'container' || what === 'shed') {
      B.box(x, y, 0.1, w * 2, d * 2, h - 0.1, what === 'shed' ? 0.3 : 0.24, 0.04);
      for (let k = 0; k <= w * 2 / 0.34; k++) for (const s of [-1, 1]) B.box(x - w + k * 0.34, y + s * d, 0.2, 0.12, 0.1, h - 0.4, 0.31, 0.02);
      if (what === 'shed') { B.box(x, y, h, 2, 2, 0.12, 0.42); B.box(x + w, y, 0, 0.1, 1.1, 2.2, 0.4); }
    } else B.box(x, y, 0, w * 2, d * 2, h, what === 'wall' ? 0.29 : 0.4, 0.07);
    if (what === 'roof unit') for (const s of [-2, 2]) B.post(x + s, y, h, 1.1, 0.12, 0.85, 1.1, 20);
  }
  for (const [x, y, q, h] of TANKS) { B.post(x, y, 0, q, h, 0.33, q, 28); B.post(x, y, h, q + 0.08, 0.2, 0.45, q + 0.08, 28); B.post(x, y, h * 0.5, q + 0.04, 0.1, 0.42, q + 0.04, 28); for (let k = 0; k < 14; k++) B.box(x - q - 0.12, y, 0.5 + k * 0.42, 0.05, 0.5, 0.05, 0.4); }
  for (const [x, y, q, h] of POLES) { // steel lattice towers
    const c = (k, z) => [x + [-1, 1, 1, -1][k % 4] * (0.9 - z / h * 0.62), y + [-1, -1, 1, 1][k % 4] * (0.9 - z / h * 0.62), z];
    for (let k = 0; k < 4; k++) { B.rod(c(k, 0), c(k, h), 0.05, 0.42); for (let z = 0; z < h - 0.5; z += 1.3) { B.rod(c(k, z), c(k + 1, z + 1.3), 0.025, 0.38); B.rod(c(k, z), c(k + 1, z), 0.025, 0.38); } }
    B.rod([x, y - 2.2, 12.6], [x, y + 2.2, 12.6], 0.09, 0.42); for (const s of [-1.6, 0, 1.6]) for (let j = 0; j < 4; j++) B.post(x, y + s, 12.35 - j * 0.16, 0.13, 0.06, 0.5, 0.07);
  }
  for (const [a, b] of WIRES) B.rod(a, b, 0.03, 0.62);
  for (const [x, y, w, d] of [[0, 1, FENCE.x, 0], [0, -1, FENCE.x, 0], [1, 0, 0, FENCE.y], [-1, 0, 0, FENCE.y]]) for (let k = -1; k <= 1.001; k += w ? 1 / 15 : 0.1) { const px = w ? k * w : x * FENCE.x, py = w ? y * FENCE.y : k * d; B.post(px, py, 0, 0.045, 2.5, 0.4, 0.045, 6); B.rod([px, py, 2.45], [px + x * 0.35, py + y * 0.35, 2.85], 0.02, 0.4); }
  // trees: a trunk, branches, and small leaves in clumps
  for (const [x, y, h, q] of TREES) {
    const top = h - q * 1.15; B.rod([x, y, 0], [x, y, top], 0.2, 0.5);
    for (let k = 0; k < 9; k++) { const a = r() * 6.28, z = h * (0.32 + r() * 0.3), s = q * (0.6 + r() * 0.3); B.rod([x, y, z], [x + Math.cos(a) * s, y + Math.sin(a) * s, z + q * (0.4 + r())], 0.05, 0.46); }
    for (let k = 0; k < 46; k++) {
      const a = r() * 6.28, e = Math.acos(1 - 2 * r()), s = q * (0.55 + 0.45 * r()), c = [x + Math.sin(e) * Math.cos(a) * s, y + Math.sin(e) * Math.sin(a) * s, top + Math.cos(e) * s * 1.05];
      for (let j = 0; j < 16; j++) { const g = new THREE.PlaneGeometry(0.34, 0.2); g.rotateX(r() * 6).rotateY(r() * 6).translate(c[0] + (r() - 0.5) * 1.5, c[2] + (r() - 0.5) * 1.2, -(c[1] + (r() - 0.5) * 1.5)); B.add(g, 0.4 + r() * 0.16, 0.02); }
    }
  }
  // grass along the fence, and loose stones
  for (let k = 0; k < 2600; k++) {
    const x = (r() * 2 - 1) * 54, y = (r() * 2 - 1) * 40, out = Math.abs(x) > 44 || Math.abs(y) > 28.6; if (!out && r() > 0.13) continue;
    const g = new THREE.PlaneGeometry(0.03, 0.2 + r() * 0.4); g.rotateZ((r() - 0.5) * 0.9).rotateY(r() * 6).translate(x, 0.14, -y); B.add(g, 0.42 + r() * 0.14, 0);
  }
  return B.done();
}

const NOISE = `
  float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
  float fb(vec2 p){ mat2 m = mat2(0.8, 0.6, -0.6, 0.8); float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = m * p * 2.13 + 7.1; a *= 0.5; } return s; }`;
const VERT = `attribute float heat; attribute float rough; varying float vHeat, vRough; varying vec3 vN, vW, vL; uniform float uHeat;
  void main(){ vL = position; vHeat = heat + uHeat; vRough = rough; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const thermal = (body = '') => new THREE.ShaderMaterial({
  side: THREE.DoubleSide, uniforms: { uHeat: { value: 0 } }, vertexShader: VERT,
  fragmentShader: `varying float vHeat, vRough; varying vec3 vN, vW, vL; ${NOISE}
    void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n; float h = vHeat, d = length(cameraPosition - vW);
      ${body || `h -= max(n.y, 0.0) * 0.10; h += (vn(vW.xz * 1.7 + vW.y * 2.3) - 0.5) * vRough * 2.0 + (vn(vec2(vW.x + vW.z, vW.y) * 9.0) - 0.5) * vRough; h *= 0.84 + 0.16 * dot(n, v); h -= 0.05 * exp(-vW.y * 1.4) * step(abs(n.y), 0.5);`}
      gl_FragColor = vec4(mix(h, 0.27, 1.0 - exp(-d * 0.011)), 0.0, 0.0, 1.0); }`,
});

// A person made of rounded parts that swing while they walk or run.
function figure(warm = 0) {
  const g = new THREE.Group(), mat = thermal(`float cloth = step(h, 0.85), a = atan(vL.x, vL.z);
    float fold = fb(vec2(a * 1.6 + vL.y * 5.0, vL.y * 13.0)) - 0.47, soft = fb(vL.xy * 5.0 + 3.0) - 0.47;
    h += cloth * (0.07 + fold * 0.22 + soft * 0.12); h *= mix(0.86, 0.66, cloth) + mix(0.16, 0.38, cloth) * pow(dot(n, v), 0.8); h -= cloth * 0.06 * max(n.y, 0.0);`), parts = {};
  const part = (geo, h) => { const n = geo.attributes.position.count; geo.setAttribute('heat', new THREE.BufferAttribute(new Float32Array(n).fill(h + warm), 1)); geo.setAttribute('rough', new THREE.BufferAttribute(new Float32Array(n), 1)); return new THREE.Mesh(geo, mat); };
  const cap = (r, l, h, r2 = r) => { const c = new THREE.CapsuleGeometry(r, l, 5, 12); const p = c.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.5 - p.getY(i) / (l + 2 * r), s = 1 + (r2 / r - 1) * k; p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); } c.computeVertexNormals(); return part(c.translate(0, -l / 2, 0), h); };
  const joint = (x, y, z, to) => { const j = new THREE.Group(); j.position.set(x, y, z); to.add(j); return j; };
  const hips = parts.hips = joint(0, 0.94, 0, g), chest = parts.chest = joint(0, 0.06, 0, hips);
  // a loose jacket: narrow at the neck, wide at the shoulders, open over the hips
  const cut = [[0.05, 0.6], [0.075, 0.545], [0.16, 0.525], [0.235, 0.485], [0.24, 0.41], [0.212, 0.28], [0.2, 0.14], [0.205, 0], [0.216, -0.13], [0.2, -0.16], [0.12, -0.15]].reverse().map(([x, y]) => new THREE.Vector2(x, y));
  chest.add(part(new THREE.LatheGeometry(new THREE.SplineCurve(cut).getPoints(36), 28).scale(1.06, 1, 0.68), 0.6));
  chest.add(part(new THREE.CapsuleGeometry(0.1, 0.17, 6, 14).scale(1.3, 1, 0.75).translate(0, 0.29, -0.19), 0.34)); // a cold backpack
  for (const s of [-0.11, 0.11]) chest.add(part(new THREE.TorusGeometry(0.17, 0.016, 5, 16, 2.6).rotateY(Math.PI / 2).rotateX(-0.2).translate(s, 0.33, 0.0), 0.34));
  hips.add(part(new THREE.SphereGeometry(0.17, 14, 10).scale(1, 0.8, 0.8).translate(0, -0.03, 0), 0.54));
  const head = parts.head = joint(0, 0.61, 0.01, chest);
  head.add(part(new THREE.CapsuleGeometry(0.055, 0.08, 4, 10), 0.9)); head.add(part(new THREE.SphereGeometry(0.112, 18, 14).scale(0.88, 1.12, 1).translate(0, 0.14, 0.015), 1.0));
  head.add(part(new THREE.SphereGeometry(0.142, 20, 14, 0, 6.3, 0, 1.95).scale(0.88, 1.1, 1.02).rotateX(-0.95).translate(0, 0.15, -0.022), 0.56)); // the hood
  head.add(part(new THREE.TorusGeometry(0.085, 0.05, 8, 18).rotateX(Math.PI / 2).scale(1.1, 0.9, 1).translate(0, -0.005, -0.012), 0.58)); // and its collar
  for (const [k, s] of [['L', -1], ['R', 1]]) {
    const arm = parts['arm' + k] = joint(s * 0.215, 0.455, 0, chest); arm.add(cap(0.07, 0.2, 0.6, 0.06)); const fore = parts['fore' + k] = joint(0, -0.28, 0, arm); fore.add(cap(0.063, 0.15, 0.58, 0.056)); fore.add(part(new THREE.SphereGeometry(0.044, 10, 8).scale(0.75, 1.35, 0.6).translate(0, -0.27, 0), 0.95));
    const leg = parts['leg' + k] = joint(s * 0.095, -0.04, 0, hips); leg.add(cap(0.104, 0.3, 0.55, 0.082)); const shin = parts['shin' + k] = joint(0, -0.43, 0, leg); shin.add(cap(0.08, 0.3, 0.5, 0.07)); shin.add(part(new THREE.CapsuleGeometry(0.052, 0.17, 5, 10).rotateX(Math.PI / 2).scale(0.9, 0.9, 1).translate(0, -0.43, 0.06), 0.4));
  }
  return { g, parts };
}
function stride({ g, parts: P }, p, dir, speed, far, hands = 0) {
  g.position.copy(V(p[0], p[1], 0)); g.rotation.y = dir;
  const run = Math.min(1, speed / 3.6), w = far * (speed > 2 ? 2.5 : 3.4), a = Math.min(1, speed / 1.2) * (0.42 + 0.42 * run);
  for (const [k, s] of [['L', 0], ['R', Math.PI]]) {
    const q = Math.sin(w + s); P['leg' + k].rotation.x = -q * a; P['shin' + k].rotation.x = Math.max(0.05, Math.cos(w + s)) * a * 1.35 + 0.05;
    P['arm' + k].rotation.x = q * a * 0.9 * (1 - hands) - hands * 2.65; P['arm' + k].rotation.z = (k === 'L' ? -1 : 1) * (0.1 + hands * 0.28); P['fore' + k].rotation.x = -(0.25 + run * 1.25) * (1 - hands) - hands * 0.5;
  }
  P.hips.position.y = 0.93 + Math.abs(Math.cos(w)) * 0.05 * a; P.chest.rotation.x = 0.04 + run * 0.2; P.chest.rotation.y = Math.sin(w) * 0.12 * a; P.head.rotation.x = -run * 0.12;
}

const FULL = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function buildNight(small) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(46, 1.5, 0.1, 260); scene.background = new THREE.Color(0.05, 0, 0);
  scene.add(new THREE.Mesh(yard(), thermal()));
  const ground = new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2), n = ground.attributes.position.count; for (const k of ['heat', 'rough']) ground.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n), 1));
  scene.add(new THREE.Mesh(ground, thermal(`vec2 q = vW.xz; float yard = step(abs(q.x), ${FENCE.x}.0) * step(abs(q.y), ${FENCE.y}.0);
    float near = exp(-d * 0.05), gravel = 0.31 + (fb(q * 0.21) - 0.47) * 0.20 + (fb(q * 6.0) - 0.47) * 0.13 * near + (vn(q * 38.0) - 0.5) * 0.10 * near, grass = 0.21 + (fb(q * 0.4) - 0.47) * 0.22 + (fb(q * vec2(9.0, 6.0)) - 0.47) * 0.20 * (0.3 + near);
    float bend = q.y + sin(q.x * 0.05) * 0.6, side = fb(q * 1.3) * 0.25; h = mix(grass, gravel, yard); h = mix(h, 0.43 + (fb(q * 1.1) - 0.47) * 0.10 + (vn(q * 30.0) - 0.5) * 0.035 * near, smoothstep(2.7, 2.4, abs(bend) + side) * 0.85);
    for (int k = 0; k < 3; k++) { vec2 c = vec2(-26.0 + 15.0 * float(k), 8.0), e = max(abs(q - c) - vec2(3.0, 2.0), 0.0); h += 0.20 * exp(-length(e) * 0.75); }
    h += 0.03 * smoothstep(0.16, 0.0, abs(abs(bend) - 1.0)) * yard;`)));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vD; ${NOISE} void main(){ float y = max(vD.y, 0.0), h = 0.27 * exp(-y * 9.0) + 0.045; h += vn(vD.xz / (y + 0.12) * 1.6) * 0.05 * exp(-y * 3.0); gl_FragColor = vec4(h, 0.0, 0.0, 1.0); }` })); scene.add(sky);
  // the wire mesh of the fence
  const mesh = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vW; void main(){ float d = length(cameraPosition - vW), u = (abs(vW.z) > ${FENCE.y - 0.1} ? vW.x : vW.z); vec2 q = vec2(u + vW.y, u - vW.y) * 9.0, f = abs(fract(q) - 0.5), w = fwidth(q); float l = max(smoothstep(0.07 + w.x, 0.0, 0.5 - f.x), smoothstep(0.07 + w.y, 0.0, 0.5 - f.y)); gl_FragColor = vec4(0.43, 0.0, 0.0, mix(l * 0.85, 0.24, smoothstep(9.0, 26.0, d))); }` });
  for (const [w, x, y, turn] of [[90, 0, 30, 0], [90, 0, -30, 0], [60, 45, 0, 1], [60, -45, 0, 1]]) scene.add(new THREE.Mesh(new THREE.PlaneGeometry(w, 2.4).rotateY(turn * Math.PI / 2).translate(x, 1.2, -y), mesh));
  const person = figure(), guard = figure(-0.03); scene.add(person.g, guard.g);
  // The picture a thermal camera makes: soft, a little grainy, warm things glow.
  const target = new THREE.WebGLRenderTarget(640, 420, { type: THREE.HalfFloatType, samples: small ? 0 : 4 });
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { uPic: { value: target.texture }, uTime: { value: 0 }, uPx: { value: new THREE.Vector2(1 / 640, 1 / 420) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uPic; uniform float uTime; uniform vec2 uPx; ${NOISE}
      float at(vec2 o){ return texture2D(uPic, vUv + o * uPx).r; }
      void main(){ float c = at(vec2(0)), s = (at(vec2(0.8,0)) + at(vec2(-0.8,0)) + at(vec2(0,0.8)) + at(vec2(0,-0.8))) * 0.25, h = mix(c, s, 0.45) + (c - s) * 0.35, glow = 0.0;
        for (int i = 0; i < 12; i++) { float a = float(i) * 2.4, r = 3.0 + float(i) * 1.3; glow += max(at(vec2(cos(a), sin(a)) * r) - 0.6, 0.0); }
        h += glow * 0.045; h += (h2(vUv * 811.0 + fract(uTime * 7.31)) - 0.5) * 0.035 + (h2(vec2(floor(vUv.x / uPx.x), 3.0)) - 0.5) * 0.010;
        vec2 q = vUv - 0.5; h *= 1.0 - dot(q, q) * 0.42; h = clamp((h - 0.08) * 1.38, 0.0, 1.0); h = mix(h, smoothstep(0.0, 1.0, h), 0.75);
        gl_FragColor = vec4(mix(vec3(0.012, 0.018, 0.028), vec3(0.96, 0.98, 1.0), h) + vec3(0.035, 0.012, -0.03) * smoothstep(0.6, 1.0, h), 1.0); }` }));
  const screen = new THREE.Scene(); screen.add(post);
  return { scene, cam, person, guard, target, post, screen };
}

// Where the camera looks: ahead while it searches, at the person once it sees them.
const aim = [];
function look(i) {
  if (!aim.length) { let a = [18, 6, 1], v = [0, 0, 0]; for (const s of F.track) { const to = s.mode === 'follow' ? [s.person[0], s.person[1], 1.15] : [12, 6, 1.5]; v = v.map((q, k) => q * 0.86 + (to[k] - a[k]) * 0.021); a = a.map((q, k) => q + v[k]); aim.push([...a]); } }
  return aim[Math.max(0, Math.min(aim.length - 1, i))];
}
const heading = (walk, t) => { const a = walk(t - 0.12), b = walk(t + 0.12); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); };
const gone = []; // how far the person has walked, so the feet match the ground
const FACE_GUARD = 31;

// Where the night camera was drawn last, so the guard's phone can show the same picture.
let shown = null;
export const picture = () => shown;
export const setPicture = p => { shown = p; };

/** Everything about one moment, for the picture and the labels. */
export function moment(t) {
  const s = at(F, t), i = Math.round(t / DT);
  return { ...s, t, i, feet: Math.round(s.dist * FT), mph: s.speed * MPH, high: s.p[2] * FT, room: s.free * FT, points: count(t), guard: t >= GUARD[0][0] - 1 };
}
const count = t => { let lo = 0, hi = pts.length / 5; while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m * 5 + 3] <= t) lo = m + 1; else hi = m; } return lo; };

export function drawNight(renderer, t, w, h, now, small) {
  prepare(); night ||= buildNight(small); const { scene, cam, person, guard, target, post, screen } = night, s = at(F, t), i = Math.round(t / DT);
  if (!gone.length) F.track.reduce((d, q) => { d += q.walk * DT; gone.push(d); return d; }, 0);
  const stop = Math.max(0, Math.min(1, (t - FACE_GUARD) / 1.2)), to = guardAt(t); let dir = heading(personAt, t);
  if (stop) { const g = Math.atan2(to[0] - s.person[0], -(to[1] - s.person[1])); dir += Math.atan2(Math.sin(g - dir), Math.cos(g - dir)) * stop; } if (t < 5) dir = Math.PI; if (t >= 4 && t < 6) dir = Math.PI + (heading(personAt, 6) - Math.PI) * (t - 4) / 2;
  stride(person, s.person, dir, s.walk * (1 - stop), gone[Math.min(i, gone.length - 1)], stop);
  guard.g.visible = t > GUARD[0][0]; if (guard.g.visible) { const b = guardAt(t - 0.1), sp = Math.hypot(to[0] - b[0], to[1] - b[1]) / 0.1; stride(guard, to, t < GUARD.at(-1)[0] ? heading(guardAt, t) : Math.atan2(s.person[0] - to[0], -(s.person[1] - to[1])), sp, t * 2.2); }
  const a = look(i), v0 = at(F, t - 0.25).v, v1 = at(F, t + 0.25).v, shake = 0.02;
  cam.aspect = w / h; cam.fov = 42; cam.position.copy(V(...s.p)); cam.position.y += Math.sin(t * 5.1) * 0.015; cam.up.set(0, 1, 0); cam.lookAt(V(...a));
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), side = (v1[0] - v0[0]) * right.x - (v1[1] - v0[1]) * right.z; cam.rotateZ(-side * 0.055 + Math.sin(t * 2.3) * shake * 0.4); cam.rotateX(Math.sin(t * 3.7) * 0.003); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const pw = small ? 420 : 720, ph = Math.round(pw * h / w); if (target.width !== pw || target.height !== ph) { target.setSize(pw, ph); post.material.uniforms.uPx.value.set(1 / pw, 1 / ph); }
  post.material.uniforms.uTime.value = Math.floor(now / 40) % 1000;
  return {
    render() { renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(screen, FULL); },
    // The green box: the corners of the person, on the screen.
    box() {
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9; const p = s.person;
      for (const dx of [-0.42, 0.42]) for (const dy of [-0.42, 0.42]) for (const z of [0, stop ? 2.15 : 1.85]) { const q = V(p[0] + dx, p[1] + dy, z).project(cam); if (q.z > 1) return null; x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      return x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1 ? null : [(x0 + 1) / 2 * w, (1 - y1) / 2 * h, (x1 - x0) / 2 * w, (y1 - y0) / 2 * h];
    },
  };
}

// ---------- the laser's map ----------
function buildLaser() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(48, 1, 0.5, 400), n = pts.length / 5, pos = new Float32Array(n * 3), born = new Float32Array(n), who = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos.set([pts[i * 5], pts[i * 5 + 2], -pts[i * 5 + 1]], i * 3); born[i] = pts[i * 5 + 3]; who[i] = pts[i * 5 + 4]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('born', new THREE.BufferAttribute(born, 1)); g.setAttribute('who', new THREE.BufferAttribute(who, 1));
  const cloud = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute float born, who; uniform float uT, uPx; varying vec3 vC; varying float vA;
      vec3 jet(float x){ x = clamp(x, 0.0, 1.0); return clamp(vec3(1.5 - abs(4.0*x - 3.1), 1.5 - abs(4.0*x - 2.0), 1.5 - abs(4.0*x - 0.9)), 0.0, 1.0); }
      void main(){ float age = uT - born; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
        float z = position.y; vC = z < 0.25 ? vec3(0.15, 0.17, 0.22) : jet(z / 9.5 + 0.02); vC = mix(vC, vec3(1.0), exp(-max(age, 0.0) * 5.0) * 0.75);
        vA = 1.0; gl_PointSize = clamp(uPx * (z < 0.25 ? 0.13 : 0.19) / d, 1.5 * uPx / 500.0, 6.0 * uPx / 500.0);
        if (who > 0.5) { vC = vec3(1.0); if (age > 0.5) gl_Position = vec4(9.0); }
        if (age < 0.0) gl_Position = vec4(9.0); }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0); }' })); cloud.frustumCulled = false; scene.add(cloud);
  const path = (get, color, width = 1) => { const G = new THREE.BufferGeometry().setFromPoints(F.track.map(get)), L = new THREE.Line(G, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, linewidth: width })); L.frustumCulled = false; scene.add(L); return G; };
  const drone = path(s => V(...s.p), 0xff4fd8), walk = path(s => V(s.person[0], s.person[1], 0.4), 0xffb547);
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 72 }, (_, k) => V(Math.cos(k / 36 * Math.PI) * KEEP, Math.sin(k / 36 * Math.PI) * KEEP, 0.3))), new THREE.LineBasicMaterial({ color: 0x4ee08f, transparent: true, opacity: 0.55 })); scene.add(ring);
  const sight = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, 1)]), new THREE.LineBasicMaterial({ color: 0x4ee08f })); sight.frustumCulled = false; scene.add(sight);
  const craft = new THREE.Group(), white = new THREE.MeshBasicMaterial({ color: 0xffffff }); craft.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.7), white));
  for (const a of [0.785, 2.356]) craft.add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 0.12).rotateY(a), white)); const spin = [];
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 20).rotateX(Math.PI / 2).translate(x * 0.92, 0.12, z * 0.92), white); craft.add(r); spin.push(r); } scene.add(craft);
  const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 4, 10).translate(0, 0.9, 0), new THREE.MeshBasicMaterial({ color: 0x4ee08f })); scene.add(man);
  const guard = new THREE.Mesh(man.geometry, new THREE.MeshBasicMaterial({ color: 0x7cc4ff })); scene.add(guard);
  return { scene, cam, cloud, drone, walk, ring, sight, craft, man, guard };
}
const eyes = [];
function chase(i) { // a calm camera behind the drone, a little higher
  if (!eyes.length) {
    let back = Math.PI, mid = [-24, 12, 4];
    for (const s of F.track) { const far = s.mode === 'follow', to = far ? [(s.p[0] + s.person[0]) / 2, (s.p[1] + s.person[1]) / 2, 2] : [s.p[0] + 8, s.p[1] - 3, 3], want = Math.atan2(s.p[1] - s.person[1], s.p[0] - s.person[0]);
      back += Math.atan2(Math.sin(want - back), Math.cos(want - back)) * 0.006; mid = mid.map((q, k) => q + (to[k] - q) * 0.035); eyes.push([...mid, back, s.t]); }
  }
  return eyes[Math.max(0, Math.min(eyes.length - 1, i))];
}
export function drawLaser(renderer, t, w, h, dpr) {
  while (!more(200, 160)); laser ||= buildLaser(); const L = laser, s = at(F, t), i = Math.round(t / DT), [x, y, z, back] = chase(i), n = Math.max(2, i + 1);
  L.cam.aspect = w / h; const R = 30, a = back + 0.35; L.cam.position.copy(V(x + Math.cos(a) * R, y + Math.sin(a) * R, z + 23)); L.cam.lookAt(V(x - Math.cos(a) * 3, y - Math.sin(a) * 3, z)); L.cam.updateProjectionMatrix();
  L.cloud.material.uniforms.uT.value = t; L.cloud.material.uniforms.uPx.value = h * dpr * 1.12; L.drone.setDrawRange(0, n); L.walk.setDrawRange(Math.max(0, 80), Math.max(2, n - 80));
  const on = s.mode === 'follow'; L.ring.visible = L.sight.visible = on; L.ring.position.copy(V(s.person[0], s.person[1], 0)); L.sight.geometry.setFromPoints([V(...s.p), V(s.person[0], s.person[1], 1)]);
  L.craft.position.copy(V(...s.p)); L.craft.rotation.set(s.v[1] * 0.05, 0, -s.v[0] * 0.05); L.man.visible = on; L.man.position.copy(V(s.person[0], s.person[1], 0)); const g = guardAt(t); L.guard.visible = t > GUARD[0][0]; L.guard.position.copy(V(g[0], g[1], 0));
  return { render: () => renderer.render(L.scene, L.cam), place: p => { const q = V(...p).project(L.cam); return q.z > 1 ? null : [(q.x + 1) / 2 * w, (1 - q.y) / 2 * h]; } };
}

// ---------- the charts ----------
export const PHASE = { ready: ['', 'rgba(255,255,255,.0)'], takeoff: ['taking off', 'rgba(255,170,64,.20)'], search: ['flying there', 'rgba(110,150,255,.20)'], follow: ['following and filming', 'rgba(64,200,110,.20)'] };
export function flightChart() {
  prepare(); const T = F.track, bands = []; for (const s of T) { const b = bands.at(-1); if (b?.mode === s.mode) b.to = s.t; else bands.push({ mode: s.mode, from: s.t, to: s.t, name: PHASE[s.mode][0], color: PHASE[s.mode][1] }); }
  const smooth = f => T.map((_, i) => { let q = 0, n = 0; for (let k = -6; k <= 6; k++) if (T[i + k]) { q += f(T[i + k]); n++; } return q / n; });
  return { length: LENGTH, step: DT, bands, unit: 'seconds', rows: [
    { name: 'speed', unit: 'mph', max: 16, lines: [['drone', '#73e2ff', smooth(s => s.speed * MPH)], ['person', '#ffb547', smooth(s => s.walk * MPH)]] },
    { name: 'height', unit: 'ft', max: 36, lines: [['above the ground', '#73e2ff', T.map(s => s.p[2] * FT)]] },
    { name: 'distance', unit: 'ft', max: 100, mark: [KEEP * FT, 'never closer than 25 ft'], lines: [['to the person', '#ff7a5c', T.map(s => (s.dist * FT < 100 ? s.dist * FT : NaN))]] },
  ] };
}
