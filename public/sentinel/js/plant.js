// The made-up power plant, its power lines and the drones, built from simple shapes.
// Positions are in km from the middle of the map (x east, y north), heights in metres.

import * as THREE from './vendor/three.module.min.js';
import { FENCE, GRID } from './world.js';
import { someone, SKIN } from './people.js';
import { MOON, NOISE, SKY, HAZE, noise } from './ground.js';

const BOX = { x: -4.96, y: -1.20, w: 1.04, h: 0.82 }, PX = 1024, PY = 808;
const rnd = (() => { let s = 9; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const px = (x, y) => [(x - BOX.x) / BOX.w * PX, (BOX.y - y) / BOX.h * PY];
//        x      y      wide   deep   high  look
const HALLS = [
  [-4.545, -1.545, 0.090, 0.036, 21, 'hall'], [-4.545, -1.635, 0.090, 0.036, 21, 'hall'], [-4.482, -1.545, 0.030, 0.026, 27, 'duct'], [-4.482, -1.635, 0.030, 0.026, 27, 'duct'],
  [-4.425, -1.545, 0.062, 0.028, 32, 'boiler'], [-4.425, -1.635, 0.062, 0.028, 32, 'boiler'], [-4.615, -1.545, 0.026, 0.030, 30, 'duct'], [-4.615, -1.635, 0.026, 0.030, 30, 'duct'], [-4.300, -1.590, 0.052, 0.118, 27, 'hall'],
  [-4.360, -1.765, 0.076, 0.040, 11, 'office'], [-4.660, -1.800, 0.100, 0.048, 13, 'shed'], [-4.530, -1.800, 0.070, 0.036, 10, 'shed'], [-4.150, -1.790, 0.086, 0.030, 13, 'office'], [-4.215, -1.700, 0.026, 0.026, 9, 'shed'], [-4.780, -1.500, 0.040, 0.026, 9, 'shed'],
];
const STACKS = [[-4.372, -1.545, 0.0052, 62], [-4.372, -1.635, 0.0052, 62]];
const TANKS = [[-4.785, -1.590, 0.026, 17], [-4.785, -1.660, 0.026, 17], [-4.718, -1.665, 0.015, 13], [-4.718, -1.625, 0.015, 13]];
const CELLS = Array.from({ length: 11 }, (_, i) => [-4.700 + i * 0.021, -1.405]);
const LAMPS = []; for (let i = 0; i <= 12; i++) { LAMPS.push([-4.84 + i * 0.0683, -1.325], [-4.84 + i * 0.0683, -1.900]); } for (let i = 1; i < 8; i++) LAMPS.push([-4.842, -1.30 - i * 0.0745], [-4.018, -1.30 - i * 0.0745]);
for (const y of [-1.485, -1.590, -1.700]) for (let i = 0; i < 9; i++) LAMPS.push([-4.66 + i * 0.056, y]); for (let i = 0; i < 6; i++) LAMPS.push([-4.19 + i * 0.03, -1.835], [-4.19 + i * 0.032, -1.37], [-4.19 + i * 0.032, -1.56]);
export const STEAM = CELLS;

/** The ground of the plant, painted: concrete, roads, the shadows of the buildings, and the light of its lamps. */
export function siteTextures() {
  const mk = () => { const c = document.createElement('canvas'); c.width = PX; c.height = PY; return c; }, a = mk(), b = mk(), g = a.getContext('2d'), l = b.getContext('2d'), K = PX / BOX.w;
  const poly = (P, c) => { g.fillStyle = c; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(...px(...p)) : g.moveTo(...px(...p)))); g.fill(); }, rect = (x, y, w, d, c) => { const [u, v] = px(x - w / 2, y + d / 2); g.fillStyle = c; g.fillRect(u, v, w * K, d * K); };
  g.shadowColor = '#77756a'; g.shadowBlur = 14; poly(FENCE, '#7d7b70'); g.shadowBlur = 0;
  for (let i = 0; i < 5200; i++) { const x = -4.86 + rnd() * 0.86, y = -1.3 - rnd() * 0.62, r = 1 + rnd() * 9, [u, v] = px(x, y); g.fillStyle = `rgba(${rnd() < 0.5 ? '40,40,36' : '170,166,150'},${0.03 + rnd() * 0.05})`; g.beginPath(); g.arc(u, v, r, 0, 7); g.fill(); }
  rect(-4.45, -1.590, 0.44, 0.200, '#94928a'); rect(-4.10, -1.455, 0.19, 0.21, '#6b6a60'); rect(-4.785, -1.625, 0.075, 0.150, '#8d8a80'); rect(-4.59, -1.405, 0.26, 0.036, '#8f8e88');
  const road = (P, w) => { g.lineJoin = g.lineCap = 'round'; for (const [c, k] of [['#8b897f', w + 3], ['#45474a', w]]) { g.strokeStyle = c; g.lineWidth = k; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(...px(...p)) : g.moveTo(...px(...p)))); g.stroke(); } };
  road([[-4.84, -1.35], [-4.02, -1.35], [-4.02, -1.885], [-4.84, -1.885], [-4.84, -1.35]], 7); road([[-4.02, -1.6], [-3.94, -1.6]], 9); road([[-4.84, -1.705], [-4.02, -1.705]], 8); road([[-4.665, -1.47], [-4.23, -1.47], [-4.23, -1.885]], 7); road([[-4.665, -1.35], [-4.665, -1.705]], 7); road([[-4.665, -1.59], [-4.33, -1.59]], 6); road([[-4.43, -1.3], [-4.43, -1.26]], 7);
  rect(-4.13, -1.848, 0.17, 0.036, '#4a4c4f'); g.fillStyle = 'rgba(235,235,225,.55)'; for (let i = 0; i < 27; i++) { const [u, v] = px(-4.21 + i * 0.0062, -1.832); g.fillRect(u, v, 1, 7); g.fillRect(u, v + 24, 1, 7); }
  for (let i = 0; i < 27; i++) for (const s of [0, 1]) if (rnd() < 0.55) { const [u, v] = px(-4.2085 + i * 0.0062, s ? -1.8565 : -1.8335); g.fillStyle = ['#d8dadb', '#22262b', '#7a2a24', '#35506f', '#9aa0a4'][Math.floor(rnd() * 5)]; g.fillRect(u, v, 2.6, 5.4); }
  // shadows by the moon
  const s = 1.6 / 1000 * Math.hypot(MOON.x, MOON.z) / MOON.y, dir = [-MOON.x / Math.hypot(MOON.x, MOON.z), MOON.z / Math.hypot(MOON.x, MOON.z)];
  const cast = (x, y, w, d, h) => { const o = [dir[0] * h * s, dir[1] * h * s], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w / 2, y + j * d / 2]); g.beginPath(); for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4]; [p, q, [q[0] + o[0], q[1] + o[1]], [p[0] + o[0], p[1] + o[1]]].forEach((v, k) => (k ? g.lineTo(...px(...v)) : g.moveTo(...px(...v)))); g.closePath(); } C.forEach((p, k) => (k ? g.lineTo(...px(p[0] + o[0], p[1] + o[1])) : g.moveTo(...px(p[0] + o[0], p[1] + o[1])))); };
  g.fillStyle = 'rgb(18,20,24)'; g.globalAlpha = 0.62; for (const [x, y, w, d, h] of HALLS) { cast(x, y, w, d, h); g.fill('nonzero'); } for (const [x, y, r, h] of [...STACKS, ...TANKS]) { cast(x, y, r * 1.6, r * 1.6, h); g.fill('nonzero'); } g.globalAlpha = 1;
  // light
  l.fillStyle = '#000'; l.fillRect(0, 0, PX, PY); l.globalCompositeOperation = 'lighter';
  for (const [x, y] of LAMPS) { const [u, v] = px(x, y), q = l.createRadialGradient(u, v, 0, u, v, 46); q.addColorStop(0, 'rgba(255,255,255,.72)'); q.addColorStop(0.25, 'rgba(255,255,255,.34)'); q.addColorStop(0.6, 'rgba(255,255,255,.09)'); q.addColorStop(1, 'rgba(255,255,255,0)'); l.fillStyle = q; l.fillRect(u - 46, v - 46, 92, 92); }
  const tex = (c, color) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { ground: tex(a, true), light: tex(b), box: new THREE.Vector4(BOX.x, -BOX.y, BOX.w, BOX.h) };
}

function builder(Y, EX) {
  const pos = [], nor = [], col = [], look = [];
  const add = (geo, c, k = 0) => { const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, q = new THREE.Color(c); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(q.r, q.g, q.b); look.push(k); } };
  const m = v => v / 1000 * EX;
  return {
    box: (x, y, z, w, d, h, c, k) => add(new THREE.BoxGeometry(w, m(h), d).translate(x, Y(x, y, z) + m(h) / 2, -y), c, k),
    post: (x, y, z, r, h, c, k, top = r, n = 14) => add(new THREE.CylinderGeometry(top, r, m(h), n).translate(x, Y(x, y, z) + m(h) / 2, -y), c, k),
    rod: (a, b, r, c, k) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A); add(new THREE.CylinderGeometry(r, r, d.length(), 4).applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))), c, k); }, add,
    done: () => { const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', pos, 3], ['normal', nor, 3], ['col', col, 3], ['look', look, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); return g; },
  };
}

// 0 metal and concrete, 1 a wall with windows, 2 a light, 3 a wall of steel sheets
const material = (site, rim = 0) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { tNoise: noise, uTime: { value: 0 }, uRim: { value: rim }, tLight: { value: site.light }, uSite: { value: site.box } },
  vertexShader: 'attribute vec3 col; attribute float look; varying vec3 vC, vN, vP; varying float vK; void main(){ vC = col; vK = look; vN = normalize(mat3(modelMatrix) * normal); vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
  fragmentShader: `precision highp float; varying vec3 vC, vN, vP; varying float vK; uniform float uTime, uRim; uniform sampler2D tLight; uniform vec4 uSite; ${NOISE}${SKY}${HAZE}
    void main(){ vec3 n = normalize(vN), alb = vC; if (dot(n, cameraPosition - vP) < 0.0) n = -n; float along = (abs(n.x) > abs(n.z) ? vP.z : vP.x) * 1000.0, y = vP.y * 625.0; vec3 glow = vec3(0.0);
      if (vK > 1.5 && vK < 2.5) { gl_FragColor = vec4(vC * (5.0 + uRim * 9.0), 1.0); return; }
      if (abs(n.y) < 0.5) {
        if (vK > 2.5) alb *= 0.86 + 0.14 * smoothstep(0.3, 0.5, abs(fract(along * 0.25) - 0.5) * 2.0) + (vn(vec2(along * 0.12, y * 0.4)) - 0.5) * 0.16;
        if (vK > 0.5 && vK < 1.5) { vec2 g = vec2(along * 0.28, y * 0.30), f = fract(g); float w = step(0.18, f.x) * step(f.x, 0.82) * step(0.30, f.y) * step(f.y, 0.80), on = step(0.40, hsh(floor(g))); alb *= mix(1.0, 0.22, w); glow = vec3(1.0, 0.70, 0.36) * w * on * (0.5 + 0.9 * hsh(floor(g) + 3.0)); }
      }
      float moon = max(dot(n, MOON), 0.0); vec3 c = alb * (vec3(0.62, 0.77, 1.0) * moon * 0.70 + vec3(0.17, 0.28, 0.52) * (0.15 + 0.14 * n.y));
      vec2 su = (vP.xz + n.xz * 0.010 - uSite.xy) / uSite.zw; float base = su.x > 0.0 && su.x < 1.0 && su.y > 0.0 && su.y < 1.0 ? texture2D(tLight, su).r : 0.0; c += alb * vec3(2.2, 1.5, 0.85) * base * exp(-max(y - 14.0, 0.0) * 0.045) * (abs(n.y) < 0.5 ? 0.85 : 0.18) + glow; c += uRim * (alb * 0.5 + vec3(0.10, 0.14, 0.20) * pow(1.0 - abs(dot(n, normalize(cameraPosition - vP))), 2.0));
      gl_FragColor = vec4(haze(c, vP, cameraPosition, uTime), 1.0); }` });

export function buildPlant(Y, EX, site) {
  const B = builder(Y, EX), C = { hall: ['#a9b3bb', 3], duct: ['#7f8a92', 3], boiler: ['#8b949b', 3], office: ['#b9b6aa', 1], shed: ['#9aa39c', 3] };
  for (const [x, y, w, d, h, k] of HALLS) {
    const [c, look] = C[k]; B.box(x, y, 0, w, d, h, c, look); B.box(x, y, h, w + 0.002, d + 0.002, 1.2, '#59626a');
    if (k === 'hall') { B.box(x, y, h + 1, w * 0.86, d * 0.16, 3, '#6c767e'); const n = Math.round(Math.max(w, d) / 0.013); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n - 0.5; w > d ? B.box(x + u * w, y - d * 0.3, h + 1, 0.004, 0.004, 3.5, '#59626a') : B.box(x + w * 0.3, y + u * d, h + 1, 0.004, 0.004, 3.5, '#59626a'); } B.box(x, y - d / 2 - 0.0002, h * 0.72, w * 0.92, 0.001, 1.6, w > d ? '#ffc27a' : '#59626a', w > d ? 2 : 0); }
    if (k === 'boiler') { for (let i = -2; i <= 2; i++) { B.box(x + i * w * 0.21, y, 0, 0.0016, d + 0.007, h + 2, '#4d565d'); } for (const z of [9, 18, 27]) B.box(x, y, z, w + 0.006, d + 0.008, 0.6, '#4d565d'); for (let i = -2; i <= 2; i++) B.box(x + i * w * 0.21, y - d / 2 - 0.004, 10.2, 0.0012, 0.0012, 1.1, '#ffd9a0', 2); B.post(x - w * 0.2, y, h, 0.0035, 5, '#8f989e'); }
    if (k === 'office') for (let i = 0; i < 4; i++) B.box(x + (i - 1.5) * w * 0.2, y, h + 1, 0.006, 0.006, 2, '#7d868c');
    if (k === 'shed') B.box(x, y - d / 2, 0, 0.010, 0.0012, 6, '#454c52');
  }
  for (const [x, y, r, h] of STACKS) { B.post(x, y, 0, r * 1.15, h, '#b6bcc0', 0, r, 20); for (const z of [22, 42, h - 3]) B.post(x, y, z, r * 1.7, 0.9, '#6b747b', 0, r * 1.7, 20); for (const z of [42.6, h - 2]) for (const a of [0, 2.1, 4.2]) B.box(x + Math.cos(a) * r * 1.75, y + Math.sin(a) * r * 1.75, z, 0.0012, 0.0012, 1.3, '#ff2a18', 2); }
  for (const [x, y, r, h] of TANKS) { B.post(x, y, 0, r, h, '#c3c7c6', 0, r, 30); B.post(x, y, h, r * 1.01, 2.2, '#aeb4b6', 0, r * 0.12, 30); B.post(x, y, h * 0.62, r * 1.02, 0.5, '#7d868c', 0, r * 1.02, 30); }
  for (const [x, y] of CELLS) { B.box(x, y, 0, 0.0195, 0.026, 12, '#88928f', 3); B.post(x, y, 12, 0.0088, 3.6, '#a7afae', 0, 0.0078, 18); }
  // pipes between the units and the tanks
  for (const y of [-1.578, -1.602]) for (const z of [6, 7.6]) B.rod([-4.76, Y(-4.76, y, z), -y], [-4.33, Y(-4.33, y, z), -y], 0.0009, '#a5adb2'); for (let i = 0; i < 16; i++) B.box(-4.75 + i * 0.028, -1.590, 0, 0.0012, 0.026, 7, '#5d666d');
  // the switchyard: steel gates, bars, transformers
  for (let i = 0; i < 5; i++) { const x = -4.180 + i * 0.040; for (const y of [-1.375, -1.435, -1.495, -1.545]) { B.box(x, y, 0, 0.0014, 0.0014, 14, '#8d969c'); if (i < 4) B.box(x + 0.020, y, 13, 0.040, 0.0012, 1, '#8d969c'); } for (const y of [-1.405, -1.465, -1.520]) { B.box(x + 0.010, y, 0, 0.007, 0.010, 5, '#79847f'); for (const s of [-0.002, 0, 0.002]) B.post(x + 0.010 + s, y, 5, 0.0007, 3.5, '#b98d6a', 0, 0.0004, 6); } }
  for (const y of [-1.420, -1.500]) B.box(-4.225, y, 0, 0.012, 0.018, 8, '#6f7a76', 3);
  for (const [x, y] of LAMPS) { B.box(x, y, 0, 0.0007, 0.0007, 11, '#59626a'); B.box(x, y, 11, 0.0026, 0.0018, 0.7, '#ffd6a0', 2); }
  // the fence
  FENCE.forEach((p, i) => { const q = FENCE[(i + 1) % 4], n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.012); for (let k = 0; k < n; k++) { const u = (k + 0.5) / n, x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u, h = p[1] === q[1]; if (Math.hypot(x + 4.0, y + 1.6) < 0.014 || Math.hypot(x + 4.43, y + 1.3) < 0.014) continue; B.box(x, y, 0, h ? 0.0125 : 0.0006, h ? 0.0006 : 0.0125, 0.7, '#8d969c'); B.box(x, y, 2.6, h ? 0.0125 : 0.0008, h ? 0.0008 : 0.0125, 0.5, '#a9b2b8'); B.box(x, y, 0, 0.0008, 0.0008, 3.2, '#9aa3a9'); } });
  // steel towers and wires of the main lines
  const wires = [];
  for (const l of GRID.lines) {
    const big = l.kv > 50, H = big ? 44 : 15, gap = big ? 0.33 : 0.13, P = [];
    for (let i = 1; i < l.pts.length; i++) { const [a, b] = [l.pts[i - 1], l.pts[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap)); for (let k = i === 1 ? 1 : 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, Math.atan2(b[1] - a[1], b[0] - a[0])]); }
    P.push([...l.pts.at(-1), P.at(-1)?.[2] || 0]); let last = null;
    for (const [x, y, a] of P) {
      const s = [-Math.sin(a), Math.cos(a)], at = (o, z) => [x + s[0] * o, Y(x, y, z), -(y + s[1] * o)], arms = big ? [[0.0095, H - 13], [0.0125, H - 8], [0.0085, H - 3]] : [[0.0022, H - 1]];
      if (big) { const w = 0.0042, c = k => [[-1, -1], [1, -1], [1, 1], [-1, 1]][k % 4], leg = (k, z) => { const [i, j] = c(k), q = w * (1 - z / H * 0.82); return [x + i * q, Y(x, y, z), -(y + j * q)]; }; for (let k = 0; k < 4; k++) { B.rod(leg(k, 0), leg(k, H), 0.00055, '#9fa8ae'); for (let z = 0; z < H - 6; z += 8) B.rod(leg(k, z), leg(k + 1, z + 8), 0.00035, '#8d969c'); } for (const [o, z] of arms) B.rod(at(-o, z), at(o, z), 0.0006, '#9fa8ae'); }
      else B.rod(at(0, 0), at(0, H), 0.0006, '#7a6a58');
      const now = arms.flatMap(([o, z]) => [at(-o, z), at(o, z)]); if (last) now.forEach((q, k) => { const p = last[k], sag = big ? 0.010 : 0.003; for (let i = 0; i < 8; i++) for (const u of [i / 8, (i + 1) / 8]) wires.push(p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - sag * 4 * u * (1 - u), p[2] + (q[2] - p[2]) * u); }); last = now;
    }
  }
  const mesh = new THREE.Mesh(B.done(), material(site)), W = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), new THREE.LineBasicMaterial({ color: 0x8fa6c4, transparent: true, opacity: 0.13, depthWrite: false })); mesh.frustumCulled = W.frustumCulled = false;
  return { mesh, wires: W };
}

/** White steam from the cooling row, blown by the wind. */
export function buildSteam(Y, wind, tier) {
  const n = tier > 1 ? 90 : 44, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const from = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const stack = i % 9 === 0, c = stack ? STACKS[(i / 9) % 2] : CELLS[i % CELLS.length]; from.set([c[0], Y(c[0], c[1], stack ? 62 : 15), -c[1], rnd()], i * 4); } g.setAttribute('from', new THREE.InstancedBufferAttribute(from, 4)); g.instanceCount = n;
  const a = (wind + 180) * Math.PI / 180, mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tNoise: noise, uTime: { value: 0 }, uWind: { value: new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)) } },
    vertexShader: 'attribute vec4 from; uniform float uTime; uniform vec3 uWind; varying vec2 vQ; varying float vU, vS; void main(){ vQ = position.xy; vS = from.w; vU = fract(uTime / 9.0 + from.w); vec3 p = from.xyz + uWind * vU * vU * 0.13 + vec3(0.0, 0.055 * (1.0 - exp(-vU * 2.6)), 0.0); vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * (0.007 + 0.030 * vU) * (0.7 + 0.6 * vS); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `precision highp float; varying vec2 vQ; varying float vU, vS; uniform float uTime; ${NOISE} void main(){ float r = length(vQ); if (r > 1.0) discard; float n = fbm(vQ * 1.8 + vS * 30.0 - vec2(0.0, uTime * 0.2)); float a = smoothstep(1.0, 0.1, r + (n - 0.47) * 1.4) * smoothstep(0.0, 0.08, vU) * (1.0 - vU); vec3 c = mix(vec3(0.42, 0.31, 0.19), vec3(0.10, 0.135, 0.20), smoothstep(0.0, 0.35, vU)); gl_FragColor = vec4(c, a * 0.40); }` })); mesh.frustumCulled = false; mesh.renderOrder = 6; return mesh;
}

/** A drone with four rotors, one unit wide. `lamp` is the color of its lights. */
export function droneModel(lamp, body = '#59636d') {
  const B = builder(() => 0, 1000), T = new THREE.Group(); B.add(new THREE.BoxGeometry(0.30, 0.09, 0.17), body); B.add(new THREE.BoxGeometry(0.17, 0.06, 0.11).translate(0.02, 0.07, 0), '#40474f'); B.add(new THREE.SphereGeometry(0.055, 12, 8).translate(0.15, -0.055, 0), '#0d0f12'); B.add(new THREE.BoxGeometry(0.10, 0.07, 0.10).translate(-0.02, -0.085, 0), '#1c2025');
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const e = [i * 0.33, 0.045, j * 0.33]; B.rod([i * 0.08, 0.01, j * 0.05], e, 0.016, '#3a4149'); B.add(new THREE.CylinderGeometry(0.03, 0.034, 0.075, 10).translate(...e), '#555e67'); B.rod([i * 0.10, -0.04, j * 0.07], [i * 0.15, -0.17, j * 0.13], 0.008, '#3a4149'); B.add(new THREE.SphereGeometry(0.026, 8, 6).translate(e[0], e[1] - 0.05, e[2]), i > 0 ? '#ffffff' : lamp, 2); }
  const site = { light: new THREE.DataTexture(new Uint8Array(4), 1, 1), box: new THREE.Vector4(99, 99, 1, 1) }; site.light.needsUpdate = true; T.add(new THREE.Mesh(B.done(), material(site, 1)));
  const disc = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } }, vertexShader: 'varying vec2 vQ; void main(){ vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vQ; uniform float uTime; void main(){ float r = length(vQ), a = atan(vQ.y, vQ.x); float b = pow(abs(cos(a - uTime * 31.0)), 14.0); gl_FragColor = vec4(vec3(0.42, 0.52, 0.66), (0.05 + 0.22 * b) * (1.0 - smoothstep(0.93, 1.0, r)) * smoothstep(0.04, 0.12, r)); }' });
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) T.add(new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46).rotateX(-Math.PI / 2).translate(i * 0.33, 0.092, j * 0.33), disc)); T.userData.disc = disc; return T;
}

/** Someone in the moonlight, one meter to a meter, with the shadow the moon throws. */
export function personModel(body) {
  const T = new THREE.Group(), moon = new THREE.Vector3(...MOON.toArray()).normalize();
  const who = someone(body, u => new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide,
    vertexShader: `${SKIN} varying vec2 vQ; varying vec3 vN, vV; varying float vUp; void main(){ vec3 p, s; bend(p, s); vQ = uv; vUp = p.y; vec4 w = modelMatrix * vec4(p, 1.0); vN = mat3(modelMatrix) * s; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; varying vec2 vQ; varying vec3 vN, vV; varying float vUp; uniform sampler2D uLook; const vec3 MOON = vec3(${moon.toArray().map(v => v.toFixed(4))});
      void main(){ vec4 a = texture2D(uLook, vQ); if (a.a < 0.5) discard; vec3 n = normalize(vN), v = normalize(vV); if (dot(n, v) < 0.0) n = -n;
        float m = max((dot(n, MOON) + 0.12) / 1.12, 0.0), low = 0.45 + 0.55 * smoothstep(0.0, 0.5, vUp), lamp = max(dot(n, normalize(vec3(0.55, 0.45, -0.70))), 0.0);
        vec3 light = vec3(0.62, 0.77, 1.0) * m * 1.9 + vec3(0.24, 0.34, 0.55) * (0.55 + 0.35 * n.y) * low + vec3(1.0, 0.66, 0.36) * lamp * 0.85;
        float edge = pow(1.0 - max(dot(n, v), 0.0), 4.0); gl_FragColor = vec4(a.rgb * light + vec3(0.30, 0.38, 0.52) * edge * 0.22 * (0.3 + m), 1.0); }` }));
  // The same body pressed flat along the moonlight.
  const shade = new THREE.Mesh(body.g, new THREE.ShaderMaterial({ uniforms: who.uniforms, transparent: true, side: THREE.DoubleSide, depthFunc: THREE.LessDepth,
    vertexShader: `${SKIN} varying float vUp; void main(){ vec3 p, s; bend(p, s); vUp = p.y; vec4 w = modelMatrix * vec4(p, 1.0), o = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); float up = w.y - o.y; w.xyz -= vec3(${moon.toArray().map(v => (v / moon.y).toFixed(4))}) * up; w.y = o.y + 0.012 * length(modelMatrix[1].xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: 'varying float vUp; void main(){ gl_FragColor = vec4(0.004, 0.008, 0.018, 0.62 - 0.16 * vUp); }' })); shade.frustumCulled = false; shade.renderOrder = 2; who.mesh.renderOrder = 3;
  const foot = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.9).rotateX(-Math.PI / 2).translate(0, 0.008, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 q; void main(){ q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 q; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, 0.42 * smoothstep(1.0, 0.1, length(q))); }' })); foot.renderOrder = 1;
  T.add(foot, shade, who.mesh); T.userData.who = who; return T;
}
