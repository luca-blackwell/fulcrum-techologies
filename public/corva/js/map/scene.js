// Draws the city: streets, water, parks, downtown, routes and vans, with
// three.js. One unit is 100 metres, north is away from the viewer. It knows
// nothing about jobs or people; p-map.js tells it what to show.

import * as THREE from '../../../sentinel/js/vendor/three.module.min.js';
import { OrbitControls } from '../../../sentinel/js/vendor/OrbitControls.js';
import { xy } from './net.js';

THREE.ColorManagement.enabled = false; // colors go to the screen exactly as written
const U = 100, ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------- the city file ----------
export function parseCity(buf) {
  const v = new DataView(buf); let o = 4; const u16 = () => { const n = v.getUint16(o, true); o += 2; return n; };
  const ring = () => Array.from({ length: u16() }, () => { const x = v.getInt16(o, true) / 2, y = v.getInt16(o + 2, true) / 2; o += 4; return new THREE.Vector2(x / U, y / U); });
  const areas = () => Array.from({ length: u16() }, () => Array.from({ length: u16() }, ring));
  return { water: areas(), parks: areas(), blocks: Array.from({ length: u16() }, () => ({ h: u16() / U, p: ring() })) };
}

// ---------- ribbons ----------
// Streets and routes are flat ribbons whose width is set on the graphics card,
// so they stay readable at every zoom without building them again.
function ribbon(lines) {
  let n = 0, m = 0; for (const l of lines) { n += l.p.length * 2; m += (l.p.length - 1) * 6; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 2), ex = new Float32Array(n * 2), idx = new Uint32Array(m); let i = 0, k = 0;
  for (const l of lines) {
    const p = l.p; let run = 0;
    for (let a = 0; a < p.length; a++) {
      const q = p[Math.max(0, a - 1)], r = p[Math.min(p.length - 1, a + 1)]; if (a) run += Math.hypot(p[a][0] - q[0], p[a][1] - q[1]);
      let d1 = [p[a][0] - q[0], p[a][1] - q[1]], d2 = [r[0] - p[a][0], r[1] - p[a][1]]; const L1 = Math.hypot(...d1), L2 = Math.hypot(...d2); if (!L1) d1 = d2; if (!L2) d2 = d1;
      const u1 = [d1[0] / (L1 || L2 || 1), d1[1] / (L1 || L2 || 1)], u2 = [d2[0] / (L2 || L1 || 1), d2[1] / (L2 || L1 || 1)]; let x = -(u1[1] + u2[1]), y = u1[0] + u2[0]; const s = Math.hypot(x, y) || 1; x /= s; y /= s;
      const miter = Math.min(1.8, 1 / Math.max(0.3, -u1[1] * x + u1[0] * y)); x *= miter; y *= miter;
      for (const side of [1, -1]) { pos[i * 3] = p[a][0] / U; pos[i * 3 + 1] = l.lift || 0; pos[i * 3 + 2] = -p[a][1] / U; nor[i * 2] = x * side; nor[i * 2 + 1] = -y * side; ex[i * 2] = l.v ? l.v[a] : run / U; ex[i * 2 + 1] = side; i++; }
      if (a) { idx[k++] = i - 4; idx[k++] = i - 3; idx[k++] = i - 2; idx[k++] = i - 3; idx[k++] = i - 1; idx[k++] = i - 2; }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('nor', new THREE.BufferAttribute(nor, 2)); g.setAttribute('ex', new THREE.BufferAttribute(ex, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
  return g;
}
const VERT = `attribute vec2 nor; attribute vec2 ex; uniform float w; uniform float px; uniform float low; varying vec2 vE; varying float vF;
void main(){ vec4 m = viewMatrix * vec4(position,1.); float half_ = max(w, low * px * -m.z); vec3 p = position + vec3(nor.x,0.,nor.y) * half_; vE = ex; vec4 q = viewMatrix * vec4(p,1.); vF = -q.z; gl_Position = projectionMatrix * q; }`;
const FOG = 'uniform vec3 fogC; uniform vec2 fog; varying float vF; float fogged(){ return smoothstep(fog.x, fog.y, vF); }';
const STREET = `precision highp float; ${FOG} uniform vec3 c; uniform float a; uniform float reach; uniform float glow; varying vec2 vE;
vec3 heat(float t){ vec3 g=vec3(.05,.62,.52), y=vec3(.98,.74,.22), r=vec3(.93,.33,.27); return t<.5?mix(g,y,t*2.):mix(y,r,t*2.-1.); }
void main(){ vec3 k=c; float al=a; if(reach>0.){ float t=vE.x; if(t<reach){ k=heat(clamp(t/20.,0.,1.)); al=max(al,.95); if(reach-t<.8&&reach<20.) k=mix(k,vec3(1.),.6); } else al*=.5; } gl_FragColor=vec4(mix(k,fogC,fogged()),al*(1.-fogged()*.9)); }`;
const ROUTE = `precision highp float; ${FOG} uniform vec3 c; uniform float a; uniform float from; uniform float to; uniform float time; uniform float flow; uniform float dash; varying vec2 vE;
void main(){ if(vE.x<from||vE.x>to) discard; float k=1.; if(dash>0.) k=step(.45,fract(vE.x/dash)); float s=flow>0.?smoothstep(.0,.35,fract(vE.x/flow-time))*smoothstep(1.,.35,fract(vE.x/flow-time)):0.; float edge=1.-smoothstep(.72,1.,abs(vE.y)); gl_FragColor=vec4(mix(mix(c,vec3(1.),s*.55),fogC,fogged()*.6),a*k*edge); if(gl_FragColor.a<.01) discard; }`;

export function makeScene(box, g, city) {
  const gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.outputColorSpace = THREE.LinearSRGBColorSpace; box.append(gl.domElement);
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.5, 900), BG = new THREE.Color('#e7eaee'); S.background = BG;
  const shared = { fogC: { value: new THREE.Color('#e7eaee') }, fog: { value: new THREE.Vector2(200, 420) }, px: { value: 0.001 }, time: { value: 0 } };
  const ctl = new OrbitControls(cam, gl.domElement); Object.assign(ctl, { enableDamping: true, dampingFactor: 0.09, minDistance: 6, maxDistance: 330, maxPolarAngle: 1.22, zoomToCursor: true, screenSpacePanning: false }); ctl.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }; ctl.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

  // ground, water, parks
  const flat = (areas, color, y) => {
    const shapes = areas.map((rs) => { const s = new THREE.Shape(rs[0]); s.holes = rs.slice(1).map((h) => new THREE.Path(h)); return s; }), geo = new THREE.ShapeGeometry(shapes, 1); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, c: { value: new THREE.Color(color) } }, vertexShader: 'varying float vF; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); vF=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: `${FOG} uniform vec3 c; void main(){ gl_FragColor=vec4(mix(c,fogC,fogged()),1.); }`, depthWrite: false })); m.position.y = y; m.renderOrder = -10 + y * 10; S.add(m); return m;
  };
  flat(city.parks, '#d3e2ce', 0); flat(city.water, '#a9cbe2', 0.01);

  // streets
  const groups = [[[0, 1], false, '#f3cf82', '#cfae63', 0.14, 1.9, 6], [[0, 1], true, '#f6dda4', '#d4bb80', 0.075, 1.0, 5], [[2, 3], null, '#ffffff', '#c5cad3', 0.1, 1.25, 4], [[4], null, '#ffffff', '#ccd1d9', 0.075, 0.75, 3], [[5, 6, 7], null, '#fbfcfd', '#d3d7de', 0.045, 0.32, 2]];
  const lines = groups.map(() => []), edgeOf = groups.map(() => []);
  for (let e = 0; e < g.M; e++) { const k = groups.findIndex(([cs, link]) => cs.includes(g.cls(e)) && (link === null || link === g.link(e))); lines[k].push({ p: g.shape(e) }); edgeOf[k].push(e); }
  const streets = groups.map(([, , fill, edge, w, low, order], k) => {
    const geo = ribbon(lines[k]), mk = (c, wide, l, ro) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, c: { value: new THREE.Color(c) }, w: { value: wide }, low: { value: l }, a: { value: 1 }, reach: { value: 0 }, glow: { value: 0 } }, vertexShader: VERT, fragmentShader: STREET, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); m.renderOrder = ro; m.frustumCulled = false; S.add(m); return m; };
    return { geo, k, casing: mk(edge, w * 1.32, low + 0.55, order - 6.5), fill: mk(fill, w, low, order - 6) };
  });

  // downtown
  {
    const pos = [], col = [], idx = []; let n = 0; const sun = new THREE.Vector2(-0.55, 0.84);
    for (const { h, p } of city.blocks) {
      const ccw = THREE.ShapeUtils.area(p) > 0 ? p : p.slice().reverse(), hi = h > 0.6, base = hi ? [0.83, 0.87, 0.92] : [0.93, 0.94, 0.96];
      for (let i = 0; i < ccw.length; i++) {
        const a = ccw[i], b = ccw[(i + 1) % ccw.length], nx = b.y - a.y, ny = -(b.x - a.x), L = Math.hypot(nx, ny) || 1, s = 0.8 + 0.2 * ((nx / L) * sun.x + (ny / L) * sun.y);
        pos.push(a.x, 0, -a.y, b.x, 0, -b.y, b.x, h, -b.y, a.x, h, -a.y); for (const f of [0.86, 0.86, 1, 1]) col.push(base[0] * s * f, base[1] * s * f, base[2] * s * f); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
      }
      const top = THREE.ShapeUtils.triangulateShape(ccw, []); ccw.forEach((q) => { pos.push(q.x, h, -q.y); col.push(...(hi ? [0.95, 0.97, 0.99] : [0.985, 0.988, 0.992])); }); for (const t of top) idx.push(n + t[0], n + t[1], n + t[2]); n += ccw.length;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...shared, rise: { value: 1 } }, vertexColors: true, vertexShader: 'varying vec3 vC; varying float vF; uniform float rise; void main(){ vC=color; vec4 q=modelViewMatrix*vec4(position.x,position.y*rise,position.z,1.); vF=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: `${FOG} varying vec3 vC; void main(){ gl_FragColor=vec4(mix(vC,fogC,fogged()),1.); }`, side: THREE.DoubleSide })); m.renderOrder = 1; S.add(m); streets.rise = m.material.uniforms.rise;
  }

  // vans: one little body, drawn as many times as there are vans
  const van = (() => {
    const pos = [], col = [], idx = []; let n = 0;
    const slab = (x0, x1, y0, y1, z0, z1, c, slope = 0) => { const P = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1 - slope, y1, z0], [x1 - slope, y1, z1], [x0, y1, z1]]; for (const [f, s] of [[[4, 5, 6, 7], 1], [[0, 1, 5, 4], 0.8], [[3, 7, 6, 2], 0.86], [[1, 2, 6, 5], 0.92], [[0, 4, 7, 3], 0.72]]) { f.forEach((i) => { pos.push(...P[i]); col.push(c[0] * s, c[1] * s, c[2] * s); }); idx.push(n, n + 2, n + 1, n, n + 3, n + 2); n += 4; } };
    slab(-1.15, 0.55, 0.18, 1.12, -0.5, 0.5, [1, 1, 1]); slab(0.55, 1.2, 0.18, 1.0, -0.5, 0.5, [1, 1, 1], 0.42); slab(0.66, 1.02, 0.62, 1.015, -0.46, 0.46, [0.16, 0.19, 0.25], 0.33); slab(-1.16, 0.6, 0.42, 0.62, -0.515, 0.515, [0.72, 0.75, 0.8]);
    for (const x of [-0.72, 0.72]) slab(x - 0.2, x + 0.2, 0, 0.36, -0.53, 0.53, [0.13, 0.14, 0.16]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide }), 40); m.frustumCulled = false; m.renderOrder = 9; S.add(m);
    const sh = new THREE.InstancedMesh(new THREE.CircleGeometry(1.7, 28).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, vertexShader: 'varying vec2 v; void main(){ v=uv-.5; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; void main(){ gl_FragColor=vec4(.1,.13,.2,.34*smoothstep(.5,.12,length(v))); }' }), 40); sh.frustumCulled = false; sh.renderOrder = 8; S.add(sh);
    return { m, sh };
  })();
  // visits: flat dots
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 30).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: shared, vertexShader: 'varying vec2 v; varying vec3 vC; void main(){ v=uv-.5; vC=instanceColor; gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; varying vec3 vC; void main(){ float d=length(v)*2.; float a=1.-smoothstep(.92,1.,d); vec3 c=d<.62?vC:vec3(1.); gl_FragColor=vec4(c,a); }' }), 120); dots.frustumCulled = false; dots.renderOrder = 7; dots.setColorAt(0, new THREE.Color('#fff')); S.add(dots);

  // routes and marked streets
  const routes = new Map();
  function route(id, o) {
    let r = routes.get(id); if (!o) { if (r) { S.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); routes.delete(id); } return; }
    if (!r || r.key !== o.key) {
      route(id, null); const m = new THREE.Mesh(ribbon(o.lines), new THREE.ShaderMaterial({ uniforms: { ...shared, c: { value: new THREE.Color() }, w: { value: 0.1 }, low: { value: 2 }, a: { value: 0 }, from: { value: 0 }, to: { value: 1e9 }, flow: { value: 0 }, dash: { value: 0 } }, vertexShader: VERT, fragmentShader: ROUTE, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); m.frustumCulled = false; S.add(m); r = { m, key: o.key, a: 0, grow: o.grow ? 0 : 1, L: Math.max(...o.lines.map((l) => { let s = 0; for (let i = 1; i < l.p.length; i++) s += Math.hypot(l.p[i][0] - l.p[i - 1][0], l.p[i][1] - l.p[i - 1][1]); return s; })) / U }; routes.set(id, r);
    }
    r.o = o; const u = r.m.material.uniforms; u.c.value.set(o.color); u.low.value = o.width || 2; u.w.value = (o.width || 2) * 0.045; u.dash.value = o.dash || 0; u.flow.value = o.flow || 0; u.from.value = (o.from || 0) / U; r.m.renderOrder = o.order || 6;
  }

  // weather
  const cloud = new THREE.Mesh(new THREE.PlaneGeometry(130, 130).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ...shared, a: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; uniform float a; uniform float time; varying vec2 v; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ float d=length(v)*2.; float k=n(v*9.+time*.06)*.6+n(v*21.-time*.1)*.4; float s=smoothstep(1.,.15,d+k*.45); vec3 c=mix(vec3(.45,.72,.95),mix(vec3(.2,.62,.4),vec3(.98,.78,.2),smoothstep(.7,.95,s)),smoothstep(.35,.7,s)); gl_FragColor=vec4(c,s*.5*a); }` })); cloud.position.y = 0.4; cloud.renderOrder = 10; S.add(cloud);

  // ---------- camera ----------
  let fly = null, touched = false, drift = !calm(), last = performance.now(), size = [0, 0], onFrame = null, raf = 0;
  const place = (v) => { cam.position.set(v.x + Math.sin(v.turn) * Math.sin(v.tilt) * v.d, Math.cos(v.tilt) * v.d, v.z + Math.cos(v.turn) * Math.sin(v.tilt) * v.d); ctl.target.set(v.x, 0, v.z); cam.lookAt(ctl.target); };
  const view = () => { const o = cam.position.clone().sub(ctl.target), d = o.length(); return { x: ctl.target.x, z: ctl.target.z, d, tilt: Math.acos(Math.min(1, o.y / d)), turn: Math.atan2(o.x, o.z) }; };
  function go(to, ms = 1600) { const a = view(), b = { ...a, ...to }; if (to.at) { b.x = to.at[0] / U; b.z = -to.at[1] / U; } if (calm() || !ms) { fly = null; place(b); return; } fly = { a, b, t: performance.now(), ms }; }
  ctl.addEventListener('start', () => { fly = null; touched = true; drift = false; api.onTouch?.(); });
  function resize() { const w = box.clientWidth, h = box.clientHeight; if (!w || !h || (w === size[0] && h === size[1])) return; size = [w, h]; gl.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  const V = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), SC = new THREE.Vector3(), C = new THREE.Color();
  function frame() {
    raf = 0; if (!box.isConnected) return; if (document.hidden) { raf = requestAnimationFrame(frame); return; } resize();
    const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now; if (!calm()) shared.time.value += dt;
    if (fly) { const k = Math.min(1, (now - fly.t) / fly.ms), e = ease(k), m = {}; for (const f of ['x', 'z', 'd', 'tilt', 'turn']) m[f] = f === 'd' ? fly.a.d * (fly.b.d / fly.a.d) ** e : fly.a[f] + (fly.b[f] - fly.a[f]) * e; place(m); if (k >= 1) fly = null; }
    else { if (drift && !touched) { const v = view(); v.turn += dt * 0.012; place(v); } ctl.update(); }
    const d = view().d; shared.fog.value.set(d * 1.5 + 60, d * 2.6 + 150); shared.px.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / size[1];
    const small = Math.max(0, Math.min(1, (230 - d) / 90)); streets[4].fill.material.uniforms.a.value = small; streets[4].casing.material.uniforms.a.value = Math.max(0, Math.min(1, (70 - d) / 30));
    for (const s of streets) if (s.k < 4) s.casing.material.uniforms.a.value = s.k < 2 ? 1 : Math.max(0.15, Math.min(1, (190 - d) / 90));
    for (const r of routes.values()) { r.a += ((r.o.alpha ?? 1) - r.a) * Math.min(1, dt * 6); r.grow = Math.min(1, r.grow + dt / 0.9); const u = r.m.material.uniforms; u.a.value = r.a * (r.o.pulse ? 0.7 + 0.3 * Math.sin(shared.time.value * 4) : 1); u.to.value = r.grow < 1 ? u.from.value + (r.L - u.from.value) * ease(r.grow) : 1e9; }
    onFrame?.(dt); gl.render(S, cam); raf = requestAnimationFrame(frame);
  }

  const api = {
    THREE, canvas: gl.domElement, go, view, place, lost: () => gl.getContext().isContextLost(),
    /** The camera that shows these points inside the free part of the screen. */
    frame(points, { tilt = 0.72, turn = 0, min = 14 }, [l, t, r, b]) {
      resize(); const [w, h] = size, c = cam.clone(); let x = 0, y = 0; for (const p of points) { x += p[0] / points.length; y += p[1] / points.length; } x /= U; y /= U; let d = 90; const k = 2 * Math.tan((cam.fov * Math.PI) / 360);
      for (let i = 0; i < 24; i++) {
        c.position.set(x + Math.sin(turn) * Math.sin(tilt) * d, Math.cos(tilt) * d, -y + Math.cos(turn) * Math.sin(tilt) * d); c.lookAt(x, 0, -y); c.updateMatrixWorld();
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of points) { V.set(p[0] / U, 0, -p[1] / U).project(c); const f = V.z < 1 ? 1 : 9, a = ((V.x + 1) / 2) * w * f, q = ((1 - V.y) / 2) * h * f; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, q); y1 = Math.max(y1, q); }
        const over = Math.max((x1 - x0) / (w - l - r), (y1 - y0) / (h - t - b)), px = (d * k) / h, dx = ((x0 + x1) / 2 - (l + w - r) / 2) * px, dy = (((y0 + y1) / 2 - (t + h - b) / 2) * px) / Math.cos(tilt) * 0.8;
        x += dx * Math.cos(turn) + dy * Math.sin(turn); y += dx * Math.sin(turn) - dy * Math.cos(turn); d = Math.max(min, Math.min(300, d * Math.max(0.6, Math.min(1.6, 1 + (over - 1) * 0.8))));
      }
      return { at: [x * U, y * U], d, tilt, turn };
    },
    start(fn) { onFrame = fn; last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); },
    get touched() { return touched; }, free() { touched = false; },
    /** Screen position of a place, in pixels, and whether it is in view. */
    screen(x, y, up = 0) { V.set(x / U, up, -y / U).project(cam); return [(V.x + 1) / 2 * size[0], (1 - V.y) / 2 * size[1], V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05]; },
    scale: () => Math.min(2.1, view().d * 0.0125),
    vans(list) { const s = Math.min(2.1, view().d * 0.0125 + 0.02); list.forEach((v, i) => { const k = s * (v.big ? 1.45 : 1); M4.compose(V.set(v.x / U, 0.02, -v.y / U), Q.setFromAxisAngle(UP, v.turn), SC.set(k, k, k)); van.m.setMatrixAt(i, M4); van.m.setColorAt(i, C.set(v.c || '#fff')); van.sh.setMatrixAt(i, M4); }); van.m.count = van.sh.count = list.length; van.m.instanceColor.needsUpdate = van.m.instanceMatrix.needsUpdate = van.sh.instanceMatrix.needsUpdate = true; },
    dots(list) { const s = Math.min(1.1, view().d * 0.0066 + 0.01); list.forEach((v, i) => { const k = s * (v.k || 1); M4.compose(V.set(v.x / U, 0.02, -v.y / U), Q.identity(), SC.set(k, k, k)); dots.setMatrixAt(i, M4); dots.setColorAt(i, C.set(v.c)); }); dots.count = list.length; dots.instanceMatrix.needsUpdate = true; dots.instanceColor.needsUpdate = true; },
    route, routes, storm(at, a) { cloud.visible = a > 0.01; if (at) cloud.position.set(at[0] / U, 0.4, -at[1] / U); cloud.material.uniforms.a.value = a; },
    /** Paint every street by the minutes a van needs to get there. */
    minutes(T) { for (const s of streets) { const ex = s.geo.attributes.ex; let i = 0; edgeOf[s.k].forEach((e, q) => { const n = lines[s.k][q].p.length, a = T[g.a[e]] / 60, b = T[g.b[e]] / 60; for (let j = 0; j < n; j++) { const v = a + ((b - a) * j) / (n - 1); ex.array[i * 2] = v; ex.array[(i + 1) * 2] = v; i += 2; } }); ex.needsUpdate = true; } },
    reach(k) { for (const s of streets) { s.fill.material.uniforms.reach.value = k; s.casing.material.uniforms.a.value *= k ? 0.4 : 1; } }, rise: (k) => (streets.rise.value = k), xy,
  };
  resize(); return api;
}
