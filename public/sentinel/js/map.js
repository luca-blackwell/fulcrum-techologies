// The common operating picture: a 3D terrain map in WebGL (three.js), with
// a custom shader for hillshade, contours, fire, coverage and evacuation
// zones, and HTML markers projected on top so labels stay crisp.

import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { SIZE, N, G, H, hAt } from './terrain.js';
import { WIND } from './fire.js';
import { DEVICES, PLACES } from './world.js';

export const EX = 2.2; // vertical exaggeration
const Y = (x, y, agl = 0) => (Math.max(hAt(x, y), 0) + agl) / 1000 * EX;
export const v3 = (x, y, agl = 0) => new THREE.Vector3(x, Y(x, y, agl), -y);

let renderer, scene, camera, controls, mat, ovTex, ovData, prTex, prData, marksEl, wrap, cars = null;
let Q = { tier: 2, dpr: 1, dprMax: 1 }, sky = null, embers = null, beacons = null, bmat = null, busy = true, lastDraw = 0, moving = false;
const perf = { acc: 0, n: 0, since: 0, good: 0, fps: 60 };
const dyn = new Map(); // dynamic lines by key
const statics = {};    // static line groups by layer
let fly = null, pickCb = null;
const marks = new Map();

export function init(el) {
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
  scene.fog = new THREE.Fog(0x070b12, 20, 60);
  camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  camera.position.set(-6.5, 9.5, 11);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(-1.2, 0, 1.2);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = 1.38;
  controls.minDistance = 1.2;
  controls.maxDistance = 38;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;

  buildSky();
  buildTerrain();
  buildEmbers();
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

function buildTerrain() {
  const seg = Q.tier >= 2 && innerWidth >= 700 ? N - 1 : 255;
  const ao = aoField();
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
  const aoA = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) aoA[i] = ao(pos.getX(i), -pos.getZ(i));
  geo.setAttribute('aAO', new THREE.BufferAttribute(aoA, 1));
  geo.computeVertexNormals();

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

  mat = new THREE.ShaderMaterial({
    uniforms: {
      uOv: { value: ovTex }, uPr: { value: prTex }, uEns: { value: 0 }, uSize: { value: SIZE }, uFire: { value: -1 }, uTime: { value: 0 },
      uCov: { value: 0 }, uWhat: { value: 0 }, uEvac: { value: 0 }, uEvacOk: { value: 0 }, uContours: { value: 1 }, uPred: { value: 1 },
      uTowns: { value: towns() }, uFogCol: { value: new THREE.Color(0x070b12) }, uHi: { value: Q.tier >= 2 ? 1 : 0 },
    },
    vertexShader: `
      attribute float aH; attribute float aAO;
      varying float vH; varying vec3 vN; varying vec3 vP; varying float vAO;
      void main(){ vH = aH; vN = normal; vP = position; vAO = aAO; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D uOv, uPr; uniform float uEns; uniform float uSize, uFire, uTime, uCov, uWhat, uEvac, uEvacOk, uContours, uPred, uHi;
      uniform vec3 uTowns[6]; uniform vec3 uFogCol;
      varying float vH; varying vec3 vN; varying vec3 vP; varying float vAO;
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        float a = fract(sin(dot(i, vec2(127.1,311.7)))*43758.5), b = fract(sin(dot(i+vec2(1,0), vec2(127.1,311.7)))*43758.5);
        float c = fract(sin(dot(i+vec2(0,1), vec2(127.1,311.7)))*43758.5), d = fract(sin(dot(i+vec2(1,1), vec2(127.1,311.7)))*43758.5);
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
      float iso(float v, float step){ float f = v/step; return 1.0 - min(abs(fract(f-0.5)-0.5)/max(fwidth(f), 1e-4), 1.0); }
      float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec3 n = normalize(vN);
        vec2 uv = vec2(vP.x/uSize+0.5, vP.z/uSize+0.5);
        vec4 ov = texture2D(uOv, uv);
        vec3 V = normalize(cameraPosition - vP);
        float dist = length(cameraPosition - vP);
        vec3 Lk = normalize(vec3(-0.55,0.75,-0.35));   // moon, key light
        vec3 Lf = normalize(vec3(0.6,0.35,0.5));        // cool fill from the sea
        float sh = clamp(dot(n, Lk), 0.0, 1.0);
        float fill = clamp(dot(n, Lf), 0.0, 1.0);
        vec3 col;
        if (vH < 1.0) {
          float depth = clamp(-vH/60.0, 0.0, 1.0);
          vec3 deep = mix(vec3(0.026,0.046,0.068), vec3(0.010,0.020,0.034), depth);
          // Small animated waves bend the normal for the moon glint and the sky reflection.
          vec2 w = vP.xz * 3.0;
          float t = uTime * 0.35;
          vec3 wn = normalize(vec3((vn(w + vec2(t, t*0.7)) - 0.5) * 0.35 + (vn(w*3.1 - vec2(t*1.3, 0.0)) - 0.5) * 0.18, 1.0,
                                   (vn(w.yx + vec2(-t*0.8, t)) - 0.5) * 0.35 + (vn(w*2.7 + vec2(0.0, t*1.1)) - 0.5) * 0.18));
          float fres = pow(1.0 - max(dot(wn, V), 0.0), 4.0);
          vec3 skyRef = mix(vec3(0.035,0.055,0.085), vec3(0.09,0.13,0.18), fres);
          col = mix(deep, skyRef, 0.35 + 0.5 * fres);
          float half_ = clamp(dot(wn, normalize(Lk + V)), 0.0, 1.0);
          col += vec3(0.05,0.08,0.11) * pow(half_, 6.0) * 0.9;
          col *= 0.9 + 0.2 * vn(vP.xz * 9.0 + vec2(uTime * 0.05, 0.0));
          float spec = pow(max(dot(reflect(-Lk, wn), V), 0.0), 90.0);
          col += vec3(0.75,0.82,1.0) * spec * 0.55 * uHi;
          float g = max(iso(vP.x, 1.0), iso(vP.z, 1.0));
          col += vec3(0.05,0.08,0.11) * g * 0.25;
          float shore = 1.0 - smoothstep(0.0, 1.4, -vH);
          float foam = shore * (0.55 + 0.45 * sin(uTime * 1.4 - (-vH) * 2.2 + vn(vP.xz * 40.0) * 4.0));
          col += vec3(0.16,0.22,0.26) * shore * 0.45 + vec3(0.35,0.42,0.46) * foam * shore * 0.35;
        } else {
          float e = clamp(vH/650.0, 0.0, 1.0);
          float slope = 1.0 - n.y;
          // Low ground dark olive-grey, high ground cool slate, steep faces lighter rock.
          vec3 low = vec3(0.090,0.102,0.096), high = vec3(0.205,0.215,0.225), rock = vec3(0.235,0.240,0.250);
          vec3 base = mix(low, high, smoothstep(0.0, 1.0, e));
          base = mix(base, rock, smoothstep(0.18, 0.55, slope) * 0.6);
          float det = (vn(vP.xz * 38.0) - 0.5) * 0.10 + (vn(vP.xz * 170.0) - 0.5) * 0.06 * uHi;
          base *= 1.0 + det;
          float ao = clamp(vAO, 0.0, 1.0);
          col = base * (0.20 + 1.05 * sh + 0.22 * fill) * mix(0.55, 1.18, ao);
          float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0);
          col += vec3(0.08,0.11,0.16) * rim * 0.55;
          if (uContours > 0.5) {
            col += vec3(0.55,0.60,0.65) * iso(vH, 25.0) * 0.040;
            col += vec3(0.60,0.66,0.72) * iso(vH, 100.0) * 0.10;
          }
          float g = max(iso(vP.x, 1.0), iso(vP.z, 1.0));
          col += vec3(0.4,0.5,0.6) * g * 0.045;
          // Town lights: warm points scattered around each town, gently flickering.
          for (int k = 0; k < 6; k++) {
            vec3 T = uTowns[k];
            if (T.z <= 0.0) continue;
            float r = length(vP.xz - T.xy);
            if (r > T.z) continue;
            vec2 cell = floor(vP.xz / 0.028), lp = fract(vP.xz / 0.028) - 0.5;
            float hsv = hsh(cell + float(k));
            float on = step(0.74 + 0.2 * (r / T.z), hsv);
            float d = length(lp + (vec2(hsh(cell + 3.1), hsh(cell + 7.7)) - 0.5) * 0.5);
            float tw = 0.75 + 0.25 * sin(uTime * (1.0 + hsv * 3.0) + hsv * 40.0);
            col += vec3(1.0,0.72,0.38) * on * smoothstep(0.24, 0.0, d) * tw * (1.0 - 0.7 * r / T.z) * 2.0;
            col += vec3(1.0,0.6,0.3) * 0.035 * (1.0 - r / T.z);
          }
        }
        // Coverage (blue) and blind spots (inside watched areas, red hatch)
        if (uCov > 0.5) {
          float c = ov.b;
          if (c > 0.75) col = mix(col, vec3(0.22,0.55,1.0), 0.16 * (0.6 + 0.4*sh));
          else if (c < 0.35) { float hatch = step(0.5, fract((vP.x + vP.z) * 30.0)); col = mix(col, vec3(1.0,0.32,0.28), 0.35 * hatch + 0.1); }
        }
        // Evacuation zone
        if (uEvac > 0.5) {
          float a = ov.a;
          vec3 ec = uEvacOk > 0.5 ? vec3(1.0,0.28,0.25) : vec3(1.0,0.72,0.2);
          float edge = 1.0 - min(abs(a - 0.5)/max(fwidth(a), 1e-4)/1.5, 1.0);
          if (a > 0.5) col = mix(col, ec, 0.10 + 0.06 * step(0.5, fract((vP.x - vP.z) * 14.0)));
          col = mix(col, ec, edge * 0.9);
        }
        // Fire: burned ground, live front, predicted isochrones
        float arr = ov.r * 255.0;
        if (uFire >= 0.0 && arr < 254.0) {
          if (arr <= uFire) {
            float front = 1.0 - smoothstep(0.0, 3.5, uFire - arr);
            float fl = 0.75 + 0.25 * sin(uTime*9.0 + hsh(floor(vP.xz*60.0))*6.28);
            float em = pow(hsh(floor(vP.xz*110.0)), 6.0);
            col = mix(col, vec3(0.075,0.03,0.025) + vec3(0.9,0.25,0.05)*em*(0.6+0.4*sin(uTime*3.0+em*20.0)), 0.88);
            col += vec3(1.0,0.42,0.10) * front * fl * 1.1;
          } else if (uPred > 0.5 && arr < uFire + 120.0) {
            float fade = 1.0 - (arr - uFire)/120.0;
            col = mix(col, vec3(1.0,0.62,0.2), iso(arr, 15.0) * 0.75 * fade);
            col = mix(col, vec3(1.0,0.5,0.15), 0.05 * fade);
          }
        }
        // Fire odds from the 100-run ensemble: yellow (a few runs) to deep red (nearly all), with 10/50/90 % lines.
        if (uEns > 0.5) {
          float pr = texture2D(uPr, uv).r;
          if (pr > 0.01 && !(uFire >= 0.0 && arr <= uFire)) {
            vec3 pc = mix(vec3(1.0,0.86,0.3), vec3(0.95,0.12,0.18), smoothstep(0.1, 0.9, pr));
            col = mix(col, pc, 0.10 + 0.32 * pr);
            float fw = max(fwidth(pr), 1e-4), l = 0.0;
            l = max(l, 1.0 - min(abs(pr - 0.1)/fw/1.2, 1.0));
            l = max(l, 1.0 - min(abs(pr - 0.5)/fw/1.2, 1.0));
            l = max(l, 1.0 - min(abs(pr - 0.9)/fw/1.2, 1.0));
            col = mix(col, vec3(1.0,0.9,0.75), l * 0.7);
          }
        }
        float wa = ov.g * 255.0;
        if (uWhat > 0.5 && wa < 254.0 && wa < max(uFire,0.0) + 120.0) {
          float dash = step(0.45, fract((vP.x*0.7 + vP.z*0.7) * 9.0));
          col = mix(col, vec3(0.45,0.85,1.0), iso(wa, 15.0) * 0.8 * dash);
        }
        // Atmosphere: distance haze plus mist that settles in low valleys.
        float fogF = 1.0 - exp(-pow(dist * 0.032, 2.0));
        float mist = exp(-max(vH, 0.0) / 90.0) * smoothstep(2.0, 14.0, dist) * 0.22;
        col = mix(col, uFogCol + vec3(0.02,0.03,0.045) * (1.0 - V.y), clamp(fogF + mist, 0.0, 0.85));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  // Plant buildings, extruded with lit edges
  const BL = [[-4.3, -1.55, 0.06, 0.04, 28], [-4.22, -1.6, 0.014, 0.014, 70], [-4.18, -1.6, 0.014, 0.014, 70], [-4.5, -1.7, 0.08, 0.04, 18], [-4.62, -1.52, 0.03, 0.05, 24], [-4.35, -1.78, 0.1, 0.03, 12], [-4.12, -1.45, 0.022, 0.03, 16], [-4.7, -1.82, 0.05, 0.026, 9], [-8.45, 3.55, 0.12, 0.05, 14], [-8.7, 3.6, 0.08, 0.04, 10]];
  const bm = buildingMaterial(), em = new THREE.LineBasicMaterial({ color: 0xa9bed2, transparent: true, opacity: 0.6 });
  for (const [x, y, w, d, h] of BL) {
    const hh = h / 1000 * EX * 1.6;
    const g = new THREE.BoxGeometry(w, hh, d);
    const m = new THREE.Mesh(g, bm); m.position.set(x, Y(x, y) + hh / 2, -y); scene.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), em); e.position.copy(m.position); scene.add(e);
  }
  // Map frame
  const edge = [[-SIZE / 2, -SIZE / 2], [SIZE / 2, -SIZE / 2], [SIZE / 2, SIZE / 2], [-SIZE / 2, SIZE / 2], [-SIZE / 2, -SIZE / 2]];
  scene.add(line(edge.map(([x, y]) => new THREE.Vector3(x, 0, -y)), 0x3a4048, 0.8));
}

// ---------- quality: a first guess from the device, then adapt to real frame times ----------
function tierGuess() {
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  const forced = +new URLSearchParams(location.search).get('q'); // ?q=1..3 forces a tier (testing)
  const tier = forced >= 1 && forced <= 3 ? forced : mobile ? 1 : cores >= 8 && mem >= 8 ? 3 : 2;
  const dprMax = Math.min(devicePixelRatio || 1, tier === 3 ? 2 : tier === 2 ? 1.5 : 1.5);
  return { tier, dprMax, dpr: dprMax, gpu: '', forced: forced >= 1 };
}
function refineTier() {
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    Q.gpu = gpu;
    if (Q.forced) return;
    if (/swiftshader|llvmpipe|software|basic render|mali-4|adreno \(tm\) [34]/i.test(gpu)) { Q.tier = 1; Q.dprMax = Math.min(Q.dprMax, 1); Q.dpr = Q.dprMax; }
    else if (/intel.*(hd|uhd) graphics [0-9]{3}\b/i.test(gpu) && Q.tier > 2) { Q.tier = 2; Q.dprMax = Math.min(Q.dprMax, 1.5); Q.dpr = Q.dprMax; }
  } catch { /* keep the guess */ }
}
function adapt(dt) {
  perf.acc += dt; perf.n++; perf.since += dt;
  if (perf.since < 2) return;
  const avg = perf.acc / perf.n; perf.fps = 1 / avg;
  perf.acc = 0; perf.n = 0; perf.since = 0;
  let next = Q.dpr;
  if (avg > 1 / 38 && Q.dpr > 0.75) { next = Math.max(0.75, Q.dpr - 0.25); perf.good = 0; }
  else if (avg < 1 / 56) { if (++perf.good >= 3 && Q.dpr < Q.dprMax) { next = Math.min(Q.dprMax, Q.dpr + 0.25); perf.good = 0; } }
  else perf.good = 0;
  if (next !== Q.dpr) { Q.dpr = next; renderer.setPixelRatio(next); resize(); }
}
export const quality = () => ({ tier: Q.tier, dpr: Q.dpr, dprMax: Q.dprMax, fps: Math.round(perf.fps), gpu: Q.gpu });
// While nothing moves, the map redraws at about 20 fps instead of 60.
export function setBusy(b) { busy = b; }

// Ambient occlusion from the height field: ground lower than its surroundings
// (valleys, creek beds) gets darker, ridges lighter. Two scales, summed-area table.
function aoField() {
  const S = new Float64Array((N + 1) * (N + 1));
  for (let j = 0; j < N; j++) { let row = 0; for (let i = 0; i < N; i++) { row += Math.max(0, H[j * N + i]); S[(j + 1) * (N + 1) + i + 1] = S[j * (N + 1) + i + 1] + row; } }
  const mean = (i, j, r) => {
    const a = Math.max(0, i - r), b = Math.max(0, j - r), c = Math.min(N, i + r + 1), d = Math.min(N, j + r + 1);
    return (S[d * (N + 1) + c] - S[b * (N + 1) + c] - S[d * (N + 1) + a] + S[b * (N + 1) + a]) / ((c - a) * (d - b));
  };
  return (x, y) => {
    const i = Math.max(0, Math.min(N - 1, Math.round((x / SIZE + 0.5) * (N - 1)))), j = Math.max(0, Math.min(N - 1, Math.round((0.5 - y / SIZE) * (N - 1))));
    const h = Math.max(0, H[j * N + i]);
    const v = 0.55 + (h - mean(i, j, 3)) / 28 + (h - mean(i, j, 14)) / 110;
    return Math.max(0, Math.min(1, v));
  };
}
function towns() {
  const R = { town: 0.75, hospital: 0.3, plant: 0.45, port: 0.5 };
  const list = PLACES.filter(p => R[p.kind] && p.kind !== 'plant').slice(0, 6).map(p => new THREE.Vector3(p.p[0], -p.p[1], R[p.kind] * (p.pop ? Math.min(1.4, 0.6 + p.pop / 9000) : 1)));
  while (list.length < 6) list.push(new THREE.Vector3(0, 0, 0));
  return list;
}

// Night sky: a gradient dome with stars and a soft moon glow.
function buildSky() {
  const geo = new THREE.SphereGeometry(120, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 vD; uniform float uTime;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){
        float y = max(vD.y, 0.0);
        vec3 col = mix(vec3(0.045,0.070,0.105), vec3(0.008,0.011,0.020), pow(y, 0.45));
        vec3 L = normalize(vec3(-0.55,0.75,-0.35));
        col += vec3(0.25,0.30,0.40) * pow(max(dot(vD, L), 0.0), 40.0) * 0.5 + vec3(0.6,0.65,0.75) * pow(max(dot(vD, L), 0.0), 900.0);
        vec3 q = floor(vD * 420.0); float s = h(q);
        float star = step(0.9965, s) * smoothstep(0.02, 0.25, y) * (0.6 + 0.4 * sin(uTime * (1.0 + s * 4.0) + s * 60.0));
        col += vec3(0.85,0.9,1.0) * star * 0.8;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  sky = new THREE.Mesh(geo, m);
  sky.renderOrder = -10;
  scene.add(sky);
}

// Buildings: dark glass and concrete, faint window light that fades with height.
function buildingMaterial() {
  bmat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vP; varying vec3 vN; void main(){ vP = (modelMatrix * vec4(position,1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.0); }',
    fragmentShader: `varying vec3 vP; varying vec3 vN; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec3 L = normalize(vec3(-0.55,0.75,-0.35));
        float d = 0.35 + 0.65 * max(dot(vN, L), 0.0);
        vec3 col = vec3(0.075,0.088,0.105) * d;
        if (abs(vN.y) < 0.5) {
          vec2 g = vec2((vP.x + vP.z) * 900.0, vP.y * 1400.0);
          vec2 c = floor(g), f = fract(g);
          float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.7) * step(0.55, h(c));
          col += vec3(1.0,0.78,0.45) * win * 0.55 * (0.85 + 0.15 * sin(uTime + h(c) * 30.0));
        } else col += vec3(0.04,0.05,0.06);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return bmat;
}

// Soft glowing points (a cheap bloom): red aviation beacons on towers, relays
// and the plant stacks, blinking out of phase.
const spriteVS = 'attribute float aS; attribute float aPh; attribute vec3 aC; varying float vPh; varying vec3 vC; uniform float uPx; void main(){ vPh = aPh; vC = aC; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aS * uPx / -mv.z; gl_Position = projectionMatrix * mv; }';
function buildBeacons() {
  const pts = [];
  for (const d of DEVICES) if (d.kind === 'tower' || d.kind === 'relay' || d.kind === 'radar') pts.push([d.p[0], d.p[1], (d.agl || 20) + 8, d.kind === 'tower' ? 1 : 0.6]);
  pts.push([-4.22, -1.6, 70 * 1.6 + 6, 1], [-4.18, -1.6, 70 * 1.6 + 6, 1]);
  const n = pts.length, pos = new Float32Array(n * 3), aS = new Float32Array(n), aPh = new Float32Array(n), aC = new Float32Array(n * 3);
  pts.forEach(([x, y, agl, s], i) => { pos.set([x, Y(x, y, agl), -y], i * 3); aS[i] = 90 * s; aPh[i] = (i * 0.37) % 1; aC.set([1, 0.16, 0.12], i * 3); });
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

// Embers and heat glow over the live fire front, sampled from the arrival map.
const EMB = 360;
let front = [], frontAt = -99, emb = [];
function buildEmbers() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(EMB * 3), 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(EMB), 1));
  geo.setAttribute('aPh', new THREE.BufferAttribute(new Float32Array(EMB), 1));
  geo.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(EMB * 3), 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPx: { value: 1 } },
    vertexShader: spriteVS,
    fragmentShader: 'varying float vPh; varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 5.0) * vPh; gl_FragColor = vec4(vC * a, a); }',
  });
  embers = new THREE.Points(geo, m); embers.frustumCulled = false; embers.renderOrder = 7; embers.visible = false;
  scene.add(embers);
  for (let i = 0; i < EMB; i++) emb.push({ life: 0, max: 1, x: 0, y: 0, h: 0, glow: i < 40 });
}
function stepEmbers(dt) {
  const fm = mat.uniforms.uFire.value;
  if (!embers) return;
  if (fm < 0) { embers.visible = false; return; }
  embers.visible = true;
  if (Math.abs(fm - frontAt) > 0.5) {
    frontAt = fm; front = [];
    const step = Q.tier >= 2 ? 1 : 2;
    for (let j = 1; j < G - 1; j += step) for (let i = 1; i < G - 1; i += step) {
      const a = ovData[(j * G + i) * 4];
      if (a < 255 && a <= fm && a > fm - 4) front.push(i, j);
    }
  }
  const g = embers.geometry, P = g.attributes.position.array, S = g.attributes.aS.array, A = g.attributes.aPh.array, C = g.attributes.aC.array;
  const to = (WIND.from + 180) * Math.PI / 180, wx = Math.sin(to) * 0.05, wy = Math.cos(to) * 0.05;
  const cell = SIZE / G, nF = front.length / 2;
  for (let k = 0; k < EMB; k++) {
    const e = emb[k];
    e.life += dt;
    if (e.life >= e.max) {
      if (!nF) { A[k] = 0; continue; }
      const q = Math.floor(Math.random() * nF);
      e.x = (front[q * 2] + Math.random()) * cell - SIZE / 2; e.y = SIZE / 2 - (front[q * 2 + 1] + Math.random()) * cell;
      e.life = 0; e.max = e.glow ? 0.9 + Math.random() * 0.8 : 1.2 + Math.random() * 2.2; e.h = 0;
    }
    const u = e.life / e.max;
    if (!e.glow) { e.h += dt * (45 + 25 * Math.sin(k)); e.x += wx * dt; e.y += wy * dt; }
    P[k * 3] = e.x; P[k * 3 + 1] = Y(e.x, e.y, e.glow ? 25 : e.h); P[k * 3 + 2] = -e.y;
    S[k] = e.glow ? 520 : 26 + 20 * (1 - u);
    A[k] = e.glow ? Math.sin(u * Math.PI) * 0.22 : Math.sin(u * Math.PI) * 0.9;
    if (e.glow) C.set([1, 0.38, 0.08], k * 3); else C.set([1, 0.55 + 0.35 * (1 - u), 0.18 * (1 - u)], k * 3);
  }
  g.attributes.position.needsUpdate = true; g.attributes.aS.needsUpdate = true; g.attributes.aPh.needsUpdate = true; g.attributes.aC.needsUpdate = true;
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
    : new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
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
  if (rec) { scene.remove(rec.obj); rec.obj.geometry.dispose(); rec.obj.material.dispose(); }
  if (pts3.length < 2) { dyn.delete(key); return; }
  const obj = line(pts3, color, opacity, dashed);
  obj.renderOrder = 2;
  scene.add(obj);
  dyn.set(key, { obj, sig: s, used: true });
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
export function put(x, y, distKm, tilt, az) { flyTo(x, y, distKm, tilt, az); camera.position.copy(fly.b.p); controls.target.copy(fly.b.t); fly = null; camera.lookAt(controls.target); }
/** Something else to draw instead of the map: the globe, or the drone's screen. Null brings the map back. */
let stage = null;
export function setStage(f) { stage = f; }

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
  const ddt = Math.min(0.25, (time - lastDraw) / 1000); lastDraw = time;
  adapt(ddt);
  const ts = time / 1000;
  marksEl.style.visibility = stage && !stage.marks ? 'hidden' : '';
  if (stage && !stage.map) { stage.draw({ renderer, w: wrap.clientWidth, h: wrap.clientHeight, now: time, dt: ddt, small: Q.tier < 2, dpr: Q.dpr }); return; }
  mat.uniforms.uTime.value = ts;
  if (sky) { sky.material.uniforms.uTime.value = ts; sky.position.copy(camera.position); }
  if (bmat) bmat.uniforms.uTime.value = ts;
  const px = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)) / 1000;
  if (beacons) { beacons.material.uniforms.uTime.value = ts; beacons.material.uniforms.uPx.value = px; }
  if (embers) { embers.material.uniforms.uPx.value = px; stepEmbers(ddt); }
  if (wind) wind.camd = camera.position.distanceTo(controls.target);
  stepWind(ddt);
  renderer.render(scene, camera);
  layoutMarks();
  if (stage) stage.draw({ renderer, w: wrap.clientWidth, h: wrap.clientHeight, now: time, dt: ddt, small: Q.tier < 2, dpr: Q.dpr });
}
export const THREE_ = THREE;
export const add = o => scene.add(o);
export const canvas = () => renderer.domElement;
export const cameraDistance = () => camera.position.distanceTo(controls.target);
