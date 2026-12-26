// The Earth, drawn on one flat sheet: for every point of the screen the shader
// works out where its line of sight meets the globe, and which picture lies
// there. So it stays round and sharp from 10,000 miles up down to the coast.
// Distances are in Earth radii.

import * as THREE from './vendor/three.module.min.js';
import { kind, orbit } from './live.js';
import { SITES, COAST } from './sites.js';

const D = Math.PI / 180, KM = 6371, FOV = 42;
const file = n => new URL(`../data/earth/${n}.webp`, import.meta.url).href;
export const spot = (lat, lon, r = 1) => new THREE.Vector3(Math.cos(lat * D) * Math.cos(lon * D) * r, Math.sin(lat * D) * r, -Math.cos(lat * D) * Math.sin(lon * D) * r);

// picture, west, south, east, north
const SHEETS = { us: [-135, 20, -60, 55], usl: [-135, 20, -60, 55], west: [-125, 35, -120, 40], coast: [-122.9, 36.95, -121.9, 37.95], site: [-122.55, 37.3, -122.25, 37.6], cloud: [-140, 10, -55, 60] };
let E = null;

export async function build(W) {
  const load = new THREE.TextureLoader(), pic = async (u, wrap) => { const t = await load.loadAsync(u); t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; if (wrap) t.wrapS = THREE.RepeatWrapping; return t; };
  const [world, lights, us, usl, west, coast, site] = await Promise.all([pic(file('world'), true), pic(file('lights'), true), pic(file('us')), pic(file('us-lights')), pic(file('west')), pic(file('coast')), pic(file('site'))]);
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  const U = { uFade: { value: 1 }, uCam: { value: new THREE.Vector3() }, uInv: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3() }, uTime: { value: 0 }, uAlt: { value: 1 }, uClear: { value: 1 }, uCloudOn: { value: 0 }, tWorld: { value: world }, tLights: { value: lights } };
  for (const [k, t] of Object.entries({ us, usl, west, coast, site, cloud: blank })) { const [a, b, c, d] = SHEETS[k]; U[`t_${k}`] = { value: t }; U[`b_${k}`] = { value: new THREE.Vector4(a, b, c - a, d - b) }; }
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vRay; uniform mat4 uInv; uniform vec3 uCam; void main(){ vec4 p = uInv * vec4(position.xy, 1.0, 1.0); vRay = p.xyz / p.w - uCam; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; varying vec3 vRay; uniform vec3 uCam, uSun; uniform float uFade, uTime, uAlt, uClear, uCloudOn; uniform sampler2D tWorld, tLights;
      ${Object.keys(SHEETS).map(k => `uniform sampler2D t_${k}; uniform vec4 b_${k};`).join('\n')}
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      vec2 on(vec4 b, vec2 ll){ return (ll - b.xy) / b.zw; }
      float edge(vec2 u, float s){ vec2 e = smoothstep(vec2(0.0), vec2(s), u) * smoothstep(vec2(0.0), vec2(s), 1.0 - u); return e.x * e.y; }
      vec3 dusk(vec3 c){ float l = dot(c, vec3(0.3, 0.55, 0.15)); return mix(c * vec3(0.8, 0.9, 1.05), l * vec3(0.78, 0.92, 1.12), 0.62) * 0.92; }
      void main(){
        vec3 d = normalize(vRay); float b = dot(uCam, d), c = dot(uCam, uCam) - 1.0, q = b * b - c, near = sqrt(max(dot(uCam, uCam) - b * b, 0.0));
        vec3 col = vec3(0.012, 0.016, 0.024);
        if (q < 0.0 || b > 0.0) {
          vec3 s = floor(d * 380.0); float h = hash(s); col += vec3(0.75, 0.85, 1.0) * step(0.9972, h) * (0.35 + 0.65 * hash(s + 3.0));
          float a = exp(-(near - 1.0) * 26.0), sun = 0.35 + 0.65 * smoothstep(-0.35, 0.5, dot(normalize(uCam + d * -b), uSun)); if (b < 0.0) col += vec3(0.20, 0.46, 0.95) * a * 0.75 * sun + vec3(0.5, 0.75, 1.0) * exp(-(near - 1.0) * 130.0) * 0.5 * sun;
        } else {
          vec3 p = uCam + d * (-b - sqrt(q)), n = normalize(p); vec2 ll = vec2(atan(-n.z, n.x), asin(clamp(n.y, -1.0, 1.0))) * 57.29577951, w = vec2(ll.x / 360.0 + 0.5, ll.y / 180.0 + 0.5);
          float day = smoothstep(-0.12, 0.25, dot(n, uSun)), low = 1.0 - smoothstep(0.02, 0.10, uAlt);
          vec3 land = textureLod(tWorld, w, 0.0).rgb; float lamp = textureLod(tLights, w, 0.0).r; vec2 u;
          u = on(b_us, ll); float k = edge(u, 0.06); land = mix(land, texture2D(t_us, u).rgb, k); lamp = mix(lamp, texture2D(t_usl, u).r, k);
          u = on(b_west, ll); k = edge(u, 0.12); land = mix(land, texture2D(t_west, u).rgb, k);
          u = on(b_coast, ll); k = edge(u, 0.12) * (1.0 - smoothstep(0.05, 0.12, uAlt)); land = mix(land, texture2D(t_coast, u).rgb * 0.62, k);
          u = on(b_site, ll); k = edge(u, 0.10) * (1.0 - smoothstep(0.02, 0.05, uAlt)); land = mix(land, texture2D(t_site, u).rgb * 0.62, k);
          float sea = smoothstep(0.02, 0.16, land.b - max(land.r, land.g)); col = dusk(land) * mix(0.62, 0.50, sea) * mix(1.0, 1.75, low) + vec3(0.010, 0.018, 0.030);
          col *= mix(0.62, 1.12, day); lamp = max(lamp - 0.12, 0.0) * 1.14; col += vec3(1.0, 0.82, 0.58) * pow(lamp, 1.5) * mix(0.85, 0.16, day) * smoothstep(0.03, 0.22, uAlt);
          u = on(b_cloud, ll); vec3 cl = texture2D(t_cloud, u).rgb; float lum = dot(cl, vec3(0.3, 0.5, 0.2)), cover = edge(u, 0.12) * uCloudOn * uClear;
          col = mix(col, max(col, mix(vec3(lum), cl, 0.45) * vec3(0.72, 0.84, 1.0) * 0.86), cover * smoothstep(0.16, 0.62, lum));
          float rim = 1.0 - max(dot(n, -d), 0.0); col += vec3(0.16, 0.38, 0.85) * pow(rim, 3.2) * (0.35 + 0.65 * day) * 0.95 * (1.0 - low);
          col *= 1.0 - 0.35 * pow(rim, 6.0);
        }
        gl_FragColor = vec4(col, uFade);
      }` }));
  sheet.frustumCulled = false; sheet.renderOrder = -5;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 0.0005, 30); scene.add(sheet);
  // Lines and areas: dark behind the Earth.
  const flat = (color, opacity, extra = '') => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: opacity }, uTime: U.uTime, uEye: U.uCam },
    vertexShader: `uniform vec3 uEye; varying float vS; varying vec3 vP; void main(){ vec3 v = position - uEye; float t = clamp(-dot(uEye, v) / dot(v, v), 0.0, 1.0); vS = t < 0.999 && length(uEye + v * t) < 0.9995 ? 0.0 : 1.0; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uA, uTime; varying float vS; varying vec3 vP; void main(){ float a = uA * vS; ${extra} if (a < 0.004) discard; gl_FragColor = vec4(uColor, a); }` });
  // The warnings: every kind has its color. Areas are drawn once per kind.
  const by = new Map();
  for (const w of W.alerts.list) { const [, color] = kind(w.what); if (!by.has(color)) by.set(color, { tri: [], rim: [], seen: new Set() }); const B = by.get(color); for (const a of w.areas) { if (B.seen.has(a)) continue; B.seen.add(a); for (const ring of W.areas[a]) {
    const p = ring.map(([x, y]) => new THREE.Vector2(x, y)), f = THREE.ShapeUtils.triangulateShape(THREE.ShapeUtils.isClockWise(p) ? p.reverse() : p, []); for (const t of f) for (const i of t) B.tri.push(spot(p[i].y, p[i].x, 1.0006));
    p.forEach((q, i) => B.rim.push(spot(q.y, q.x, 1.0008), spot(p[(i + 1) % p.length].y, p[(i + 1) % p.length].x, 1.0008))); } } }
  const areas = new THREE.Group(); scene.add(areas);
  for (const [color, B] of by) { areas.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(B.tri), flat(color, 0.26, 'a *= 0.82 + 0.18 * sin(uTime * 2.2);')), new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(B.rim), flat(color, 0.7))); }
  // Heat seen from space.
  const hot = new THREE.BufferGeometry().setFromPoints(W.heat.list.map(([a, b]) => spot(a, b, 1.0008))); hot.setAttribute('w', new THREE.Float32BufferAttribute(W.heat.list.map(h => Math.min(1, 0.35 + Math.log10(1 + h[2]) / 3)), 1));
  const heat = new THREE.Points(hot, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uPx: { value: 1 }, uA: { value: 1 }, uEye: U.uCam }, vertexShader: 'attribute float w; uniform float uPx, uTime; uniform vec3 uEye; varying float vW; void main(){ vW = w * step(1.0, dot(normalize(position), uEye)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uPx * (7.0 + 13.0 * w); }', fragmentShader: 'varying float vW; uniform float uA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0, a = exp(-r * r * 26.0) * 1.3 + exp(-r * r * 5.0) * 0.35; gl_FragColor = vec4(vec3(1.0, 0.30, 0.08) * 1.25 * a * vW * uA, 1.0); }' })); scene.add(heat);
  // The satellites and the path they are on.
  const sats = W.satellites.list.map(s => { const g = new THREE.BufferGeometry(), L = new THREE.Line(g, flat('#ffd98a', 0.5)); L.frustumCulled = false; scene.add(L); return { s, L, g }; });
  // From the site closest to a fire, a line to it.
  const n = W.near, reach = n && new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, (_, i) => { const k = i / 39; return spot(n.site.lat + (n.lat - n.site.lat) * k, n.site.lon + (n.lon - n.site.lon) * k, 1.0012 + Math.sin(k * Math.PI) * n.miles * 0.00004); })), flat('#ffb547', 1)); if (reach) { reach.frustumCulled = false; reach.visible = false; scene.add(reach); }
  const el = document.createElement('div'); el.className = 'pins';
  const risk = new Map(W.risk.map(r => [r.site.id, r]));
  const pins = SITES.map(s => { const r = risk.get(s.id), e = document.createElement('div'); e.className = `pin${r ? ' risk' : ''}${s === COAST ? ' coast' : ''}${n?.site === s ? ' near' : ''}`; e.innerHTML = '<i></i><b></b>'; e.style.setProperty('--c', r ? kind(r.warnings[0].what)[1] : '#7cc4ff'); e.style.setProperty('--n', s.id); el.append(e); return { s, r, e, at: spot(s.lat, s.lon, 1.0005), html: '' }; });
  const tags = sats.map(({ s }) => { const e = document.createElement('div'); e.className = 'pin sat'; e.innerHTML = '<i></i><b></b>'; e.lastChild.textContent = s.name; el.append(e); return e; });
  E = { W, U, scene, cam, areas, heat, sats, reach, pins, tags, el, view: { lat: 30, lon: -98, alt: 1.9, lean: 0 }, move: null, opts: {} };
  // The clouds come last: the globe is already there without them.
  pic('/api/world/clouds').catch(() => pic(file('clouds'))).then(t => { U.t_cloud.value = t; E.cloudAt = performance.now(); }).catch(() => {});
  return E;
}

/** Moves the camera: over which place, how high (in miles), how far it leans back (degrees). */
export function fly({ lat, lon, miles, lean = 0 }, seconds = 2.5) { const b = { lat, lon, alt: miles * 1.609 / KM, lean }; if (!seconds) { E.view = b; E.move = null; } else E.move = { a: { ...E.view }, b, t: 0, s: seconds }; }
export const show = o => Object.assign(E.opts, o);
export const ready = () => !!E;
export const pinsEl = () => E.el;

/** The way down: every second the camera halves its height a few times, soft at both ends. */
export function fall(from, to, k) {
  const soft = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2; // slow, fast, slow
  return from * (to / from) ** soft;                             // miles above the ground
}
export function put(v) { E.view = { lat: v.lat, lon: v.lon, alt: v.miles * 1.609 / KM, lean: v.lean || 0 }; E.move = null; }
export const nearest = () => E.W.near;
const ease = k => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2), mix = (a, b, k) => a + (b - a) * k;
const out = new THREE.Vector3();
export function draw(renderer, w, h, now, dt, fade = 1) {
  const { U, cam, opts: O } = E;
  if (E.move) { const m = E.move; m.t = Math.min(1, m.t + dt / m.s); const k = ease(m.t); E.view = { lat: mix(m.a.lat, m.b.lat, k), lon: mix(m.a.lon, m.b.lon, k), alt: Math.exp(mix(Math.log(m.a.alt), Math.log(m.b.alt), k)), lean: mix(m.a.lean, m.b.lean, k) }; if (m.t >= 1) E.move = null; }
  const V = E.view, drift = O.still ? 0 : Math.sin(now / 9000) * Math.min(3, V.alt * 4), at = spot(V.lat, V.lon + drift), up = at.clone(), north = new THREE.Vector3(0, 1, 0).addScaledVector(up, -up.y).normalize();
  cam.aspect = w / h; const narrow = w < h ? 1.9 : 1, eye = at.clone().addScaledVector(up, V.alt * Math.cos(V.lean * D) * narrow).addScaledVector(north, -V.alt * Math.sin(V.lean * D) * narrow);
  const high = Math.min(1, Math.max(0, (V.alt - 0.004) / 0.05)); cam.near = V.alt * 0.05; cam.far = V.alt * 4 + 4;
  cam.position.copy(eye); cam.up.copy(north); cam.lookAt(at); cam.setViewOffset(w, h, 0, (O.lift ?? 0) * high, w, h); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  U.uCam.value.copy(eye); U.uInv.value.copy(cam.projectionMatrix).premultiply(new THREE.Matrix4()).invert().premultiply(cam.matrixWorld); U.uAlt.value = V.alt; U.uTime.value = now / 1000 % 1000; U.uFade.value = fade;
  U.uClear.value = Math.min(1, Math.max(0, (V.alt - 0.05) / 0.25)); U.uCloudOn.value = E.cloudAt ? Math.min(1, (performance.now() - E.cloudAt) / 1500) : 0;
  const t = Date.now(), day = (t / 86400000 + 2440587.5 - 2451545), lonSun = -((t / 86400000) % 1 * 360 - 180), tilt = -23.44 * Math.cos((day + 9.5) / 365.25 * 2 * Math.PI); U.uSun.value.copy(spot(tilt, lonSun));
  const clear = Math.min(1, V.alt / 0.08) * fade; E.areas.children.forEach((m, i) => { m.material.uniforms.uA.value = (i % 2 ? 0.75 : 0.26) * clear * (O.warnings ?? 1); }); E.areas.visible = (O.warnings ?? 1) > 0.01;
  E.heat.material.uniforms.uPx.value = renderer.getPixelRatio() * (w < 600 ? 0.8 : 1.1); E.heat.material.uniforms.uA.value = clear * (O.heat ?? 1);
  E.sats.forEach(({ s, L, g }, i) => {
    L.visible = O.sats !== false && V.alt > 0.5; const q = ms => { const [x, y, z] = orbit(s, ms); return new THREE.Vector3(x, z, -y).multiplyScalar(1 / KM); }; if (!L.visible) { E.tags[i].style.display = 'none'; return; }
    if (!E.satAt || t - E.satAt[i] > 1000) { (E.satAt ||= [])[i] = t; g.setFromPoints(Array.from({ length: 90 }, (_, k) => q(t + (k - 60) * 30000))); }
    place(E.tags[i], q(t), w, h);
  });
  if (E.reach) { E.reach.visible = !!O.reach; E.reach.material.uniforms.uA.value = clear; }
  for (const p of E.pins) { const quiet = O.pins === false || (p.s !== COAST && V.alt < 0.02); p.e.style.opacity = quiet ? 0 : p.s === COAST ? fade : clear; const html = O.names?.(p) || ''; if (html !== p.html) { p.html = html; p.e.lastChild.innerHTML = html; p.e.classList.toggle('named', !!html); } place(p.e, p.at, w, h); }
  E.el.classList.toggle('light', !!O.light);
  renderer.render(E.scene, cam);
}
function place(e, p, w, h) {
  const hidden = p.length() < 1.01 ? p.clone().normalize().dot(E.cam.position) < 1 : (() => { const v = p.clone().sub(E.cam.position), k = Math.max(0, Math.min(1, -E.cam.position.dot(v) / v.lengthSq())); return k < 0.999 && E.cam.position.clone().addScaledVector(v, k).length() < 1; })();
  out.copy(p).project(E.cam); const on = !hidden && out.z < 1 && Math.abs(out.x) < 1.1 && Math.abs(out.y) < 1.1; e.style.display = on ? '' : 'none'; if (on) e.style.transform = `translate(${((out.x + 1) / 2 * w).toFixed(1)}px,${((1 - out.y) / 2 * h).toFixed(1)}px)`;
}
