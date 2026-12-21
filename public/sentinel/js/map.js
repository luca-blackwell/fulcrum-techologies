// The common operating picture: a 3D terrain map in WebGL (three.js), with
// a custom shader for hillshade, contours, fire, coverage and evacuation
// zones, and HTML markers projected on top so labels stay crisp.

import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { SIZE, N, G, H, hAt } from './terrain.js';

export const EX = 2.2; // vertical exaggeration
const Y = (x, y, agl = 0) => (Math.max(hAt(x, y), 0) + agl) / 1000 * EX;
export const v3 = (x, y, agl = 0) => new THREE.Vector3(x, Y(x, y, agl), -y);

let renderer, scene, camera, controls, mat, ovTex, ovData, prTex, prData, marksEl, wrap, cars = null;
const dyn = new Map(); // dynamic lines by key
const statics = {};    // static line groups by layer
let fly = null, pickCb = null;
const marks = new Map();

export function init(el) {
  wrap = el;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setClearColor(0x05070a);
  el.appendChild(renderer.domElement);
  marksEl = document.createElement('div');
  marksEl.className = 'marks';
  el.appendChild(marksEl);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x05070a, 22, 55);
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

  buildTerrain();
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
  const seg = innerWidth < 700 ? 255 : N - 1;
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
    },
    vertexShader: `
      attribute float aH;
      varying float vH; varying vec3 vN; varying vec3 vP;
      void main(){ vH = aH; vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D uOv, uPr; uniform float uEns; uniform float uSize, uFire, uTime, uCov, uWhat, uEvac, uEvacOk, uContours, uPred;
      varying float vH; varying vec3 vN; varying vec3 vP;
      float iso(float v, float step){ float f = v/step; return 1.0 - min(abs(fract(f-0.5)-0.5)/max(fwidth(f), 1e-4), 1.0); }
      float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec3 n = normalize(vN);
        vec2 uv = vec2(vP.x/uSize+0.5, vP.z/uSize+0.5);
        vec4 ov = texture2D(uOv, uv);
        float sh = clamp(dot(n, normalize(vec3(-0.55,0.75,-0.35))), 0.0, 1.0);
        vec3 col;
        if (vH < 1.0) {
          float depth = clamp(-vH/60.0, 0.0, 1.0);
          col = mix(vec3(0.030,0.050,0.072), vec3(0.012,0.022,0.036), depth);
          float g = max(iso(vP.x, 1.0), iso(vP.z, 1.0));
          col += vec3(0.05,0.08,0.11) * g * 0.35;
          float shore = 1.0 - smoothstep(0.0, 1.0, -vH);
          col += vec3(0.10,0.16,0.20) * shore * 0.5;
        } else {
          float e = clamp(vH/650.0, 0.0, 1.0);
          vec3 base = mix(vec3(0.085,0.095,0.100), vec3(0.20,0.21,0.215), e);
          col = base * (0.28 + 1.05*sh);
          if (uContours > 0.5) {
            col += vec3(0.55,0.60,0.65) * iso(vH, 25.0) * 0.045;
            col += vec3(0.55,0.60,0.65) * iso(vH, 100.0) * 0.11;
          }
          float g = max(iso(vP.x, 1.0), iso(vP.z, 1.0));
          col += vec3(0.4,0.5,0.6) * g * 0.05;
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
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  // Plant buildings, extruded with lit edges
  const BL = [[-4.3, -1.55, 0.06, 0.04, 28], [-4.22, -1.6, 0.014, 0.014, 70], [-4.18, -1.6, 0.014, 0.014, 70], [-4.5, -1.7, 0.08, 0.04, 18], [-4.62, -1.52, 0.03, 0.05, 24], [-4.35, -1.78, 0.1, 0.03, 12], [-4.12, -1.45, 0.022, 0.03, 16], [-4.7, -1.82, 0.05, 0.026, 9], [-8.45, 3.55, 0.12, 0.05, 14], [-8.7, 3.6, 0.08, 0.04, 10]];
  const bm = new THREE.MeshBasicMaterial({ color: 0x15191e }), em = new THREE.LineBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.55 });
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
  if (m.cls !== cls) { m.el.className = 'mk ' + cls; m.cls = cls; }
  m.used = true;
  return m;
}
export function placeMark(id, x, y, agl = 0) { const m = marks.get(id); if (m) m.pos = [x, y, agl]; }
export function beginMarks() { for (const m of marks.values()) m.used = false; }
export function endMarks() { for (const [id, m] of marks) if (!m.used) { m.el.remove(); marks.delete(id); } }
const tmp = new THREE.Vector3();
function layoutMarks() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  for (const m of marks.values()) {
    if (!m.pos) continue;
    tmp.copy(v3(m.pos[0], m.pos[1], m.pos[2]));
    const d = tmp.distanceTo(camera.position);
    tmp.project(camera);
    const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2;
    m.el.style.display = vis ? '' : 'none';
    if (vis) {
      m.el.style.transform = `translate3d(${((tmp.x + 1) / 2 * w).toFixed(1)}px, ${((1 - tmp.y) / 2 * h).toFixed(1)}px, 0)`;
      m.el.style.zIndex = String(1000 - Math.round(d * 10));
      m.el.classList.toggle('far', d > 16);
    }
  }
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
  controls.update();
  mat.uniforms.uTime.value = time / 1000;
  if (wind) wind.camd = camera.position.distanceTo(controls.target);
  stepWind(dt);
  renderer.render(scene, camera);
  layoutMarks();
}
export const THREE_ = THREE;
export const add = o => scene.add(o);
export const cameraDistance = () => camera.position.distanceTo(controls.target);
