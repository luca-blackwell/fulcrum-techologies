// Draws the city and moves the camera. Nothing here affects the numbers.
import * as THREE from '/sentinel/js/vendor/three.module.min.js';
import { Cars, Heat, Marks, Rails, Shift, Stadium, Streams } from './layers.js';

const U = 0.25; // metres per stored unit
const NIGHT = new THREE.Color(0x070a12);
const uniforms = { uTime: { value: 0 }, uDim: { value: 0 }, uFog: { value: NIGHT }, uFar: { value: 9000 }, uPx: { value: 1 }, uFlat: { value: 0 }, uRun: { value: 1 } };

const FOG = `uniform vec3 uFog; uniform float uFar;
vec3 fogged(vec3 c, float d){ return mix(c, uFog, smoothstep(.28, 1., d / uFar)); }`;
// The data covers a rectangle; fade to night before its edges show.
const EDGE = `float edge(vec2 p){ vec2 a = smoothstep(vec2(-950., -6700.), vec2(-500., -6250.), p) * smoothstep(vec2(5150., 2300.), vec2(4650., 1500.), p); return a.x * a.y; }`;

export async function loadCity(url, integrity) {
  const r = await fetch(url, { integrity });
  if (!r.ok) throw new Error(`city: ${r.status}`);
  const raw = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new DataView(raw);
}

export const sideways = () => (innerWidth > innerHeight * 1.2 ? -Math.PI / 2 : 0);

/** Whether an outline and an oval overlap. */
function touches(xy, [px, py], [a, b]) {
  let inside = false;
  for (let i = 0, j = xy.length - 2; i < xy.length; j = i, i += 2) {
    // Squash the map so the oval becomes a circle of size 1 around 0,0.
    const x0 = (xy[j] * U - px) / a, y0 = (xy[j + 1] * U - py) / b, x1 = (xy[i] * U - px) / a, y1 = (xy[i + 1] * U - py) / b;
    const dx = x1 - x0, dy = y1 - y0, t = Math.min(1, Math.max(0, -(x0 * dx + y0 * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x0 + t * dx, y0 + t * dy) < 1) return true;
    if ((y0 > 0) !== (y1 > 0) && x0 - y0 * dx / dy > 0) inside = !inside;
  }
  return inside;
}

export class City {
  layers = [];

  constructor(canvas, data, roads, transit) {
    this.canvas = canvas;
    const forced = +new URLSearchParams(location.search).get('q');
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const gl = this.r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const weak = /swiftshader|llvmpipe|software|basic render|mali-4|adreno \(tm\) [34]/i.test(gpu);
    const phone = matchMedia('(pointer:coarse)').matches;
    this.tier = forced >= 1 && forced <= 3 ? forced : weak ? 1 : phone ? 2 : 3;
    this.dprMax = Math.min(devicePixelRatio || 1, [1, 1.5, 2][this.tier - 1]);
    this.dpr = this.dprMax;
    this.scene = new THREE.Scene();
    this.scene.background = NIGHT;
    this.cam = new THREE.PerspectiveCamera(38, 1, 20, 45000);
    this.cam.up.set(0, 0, 1);
    this.frames = [];
    const streets = this.buildings(data, [9000, 16000, 1e9][this.tier - 1]);
    this.water(data, this.roads(data, streets));
    this.ground();
    const add = (Layer, ...args) => {
      const l = new Layer(uniforms, ...args);
      this.scene.add(l.object);
      this.layers.push(l);
      return l;
    };
    this.shift = add(Shift, roads);
    this.heat = add(Heat);
    this.rails = add(Rails, transit);
    this.streams = add(Streams);
    this.marks = add(Marks);
    this.cars = add(Cars);
    this.stadium = add(Stadium);
    this.ghost = add(Stadium, true);
    this.resize();
  }

  buildings(v, limit) {
    let o = 4;
    const count = v.getUint32(0, true);
    const pos = [], nor = [], wall = [], idx = [], ring = [];
    this.centres = new Float32Array(count * 2); // metres
    this.rings = []; // the outline of each, in stored units, and where it starts in the mesh
    for (let b = 0; b < count; b++) {
      const n = v.getUint8(o), h = v.getUint8(o + 1) * 5; // 1.25 m steps in quarter metres
      o += 2;
      ring.length = 0;
      let x = 0, y = 0;
      for (let i = 0; i < n; i++, o += 4) { x += v.getInt16(o, true); y += v.getInt16(o + 2, true); ring.push(new THREE.Vector2(x, y)); }
      const cx = Math.round(ring.reduce((s, p) => s + p.x, 0) / n), cy = Math.round(ring.reduce((s, p) => s + p.y, 0) / n);
      this.centres.set([cx * U, cy * U], 2 * b);
      this.rings.push({ xy: Int16Array.from(ring.flatMap((p) => [p.x, p.y])), from: pos.length / 3, size: b < limit ? 5 * n : 0 });
      if (b >= limit) continue;
      const seed = (b * 73) % 127;
      for (let i = 0; i < n; i++) {
        const p = ring[i], q = ring[(i + 1) % n], len = Math.hypot(q.x - p.x, q.y - p.y) || 1, at = pos.length / 3;
        const nx = (q.y - p.y) / len * 127, ny = -(q.x - p.x) / len * 127;
        pos.push(p.x, p.y, 0, q.x, q.y, 0, q.x, q.y, h, p.x, p.y, h);
        for (let k = 0; k < 4; k++) nor.push(nx, ny, 0, seed);
        wall.push(0, h, len, h, len, h, 0, h);
        idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
      }
      const at = pos.length / 3;
      for (const p of ring) { pos.push(p.x, p.y, h); nor.push(0, 0, 127, seed); wall.push(0, h); }
      for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) idx.push(at + t[0], at + t[1], at + t[2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(pos), 3));
    g.setAttribute('aN', new THREE.BufferAttribute(new Int8Array(nor), 4));
    g.setAttribute('aW', new THREE.BufferAttribute(new Int16Array(wall), 2));
    this.gone = new THREE.BufferAttribute(new Uint8Array(pos.length / 3), 1);
    g.setAttribute('aGone', this.gone);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const m = new THREE.ShaderMaterial({
      uniforms, defines: this.tier > 1 ? { WINDOWS: 1 } : {},
      vertexShader: `attribute vec4 aN; attribute vec2 aW; attribute float aGone; uniform float uFlat; varying vec3 vN; varying vec3 vW; varying float vZ, vD, vE; ${EDGE}
        void main(){ vE = edge(position.xy * ${U}); vN = aN.xyz / 127.; vW = vec3(aW * ${U}, aN.w); 
          vec3 at = position; // buildings under the stadium come down
          at.z = mix(at.z, -20., uFlat * aGone);
          vZ = at.z * ${U};
          vec4 p = modelViewMatrix * vec4(at, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float uDim; varying vec3 vN; varying vec3 vW; varying float vZ, vD, vE; ${FOG}
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        void main(){
          float sun = max(dot(vN, normalize(vec3(-.62, -.45, .55))), 0.);
          float up = max(vN.z, 0.);
          vec3 c = vec3(.030, .038, .066) * (.6 + .4 * up) + vec3(.21, .19, .23) * sun * mix(1., .42, up);
          c *= mix(.42, 1., smoothstep(0., 26., vZ));            // streets stay in shadow
          c += vec3(.13, .075, .03) * exp(-vZ / 7.) * (1. - up);  // glow from the street
          #ifdef WINDOWS
          if (up < .5 && vW.y > 16.) {
            vec2 cell = vec2(vW.x / 3.4, vZ / 3.8), f = fract(cell), id = floor(cell);
            float lit = step(.70, hash(id + vW.z * 7.));
            vec2 w = fwidth(vec2(vW.x / 3.4, vZ / 3.8)) + .02;
            float pane = smoothstep(.2 - w.x, .2 + w.x, f.x) * smoothstep(.8 + w.x, .8 - w.x, f.x) * smoothstep(.28 - w.y, .28 + w.y, f.y) * smoothstep(.78 + w.y, .78 - w.y, f.y);
            float near = 1. - smoothstep(.25, .9, max(w.x, w.y));       // average out before it shimmers
            c += vec3(1., .78, .48) * mix(.095, lit * pane, near) * .55;
          }
          #endif
          c = mix(c, vec3(dot(c, vec3(.33))) * vec3(.42, .5, .78), uDim * .8) * (1. - .55 * uDim);
          gl_FragColor = vec4(mix(uFog, fogged(c, vD), vE), 1.);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.scale.setScalar(U);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return o;
  }

  roads(v, o) {
    const count = v.getUint32(o, true);
    o += 4;
    const width = [15, 10, 8, 6, 4.5], glow = [1, 0.75, 0.6, 0.42, 0.24];
    const pos = [], dat = [], idx = [];
    for (let r = 0; r < count; r++) {
      const cls = v.getUint8(o), n = v.getUint8(o + 1), pts = [];
      o += 2;
      let x = 0, y = 0;
      for (let i = 0; i < n; i++, o += 4) { x += v.getInt16(o, true); y += v.getInt16(o + 2, true); pts.push([x * U, y * U]); }
      let along = (r * 137) % 900;
      for (let i = 0; i + 1 < n; i++) {
        const [a, b] = [pts[i], pts[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const w = width[cls], ox = -(b[1] - a[1]) / len * w, oy = (b[0] - a[0]) / len * w, at = pos.length / 3;
        pos.push(a[0] - ox, a[1] - oy, 0.5, a[0] + ox, a[1] + oy, 0.5, b[0] + ox, b[1] + oy, 0.5, b[0] - ox, b[1] - oy, 0.5);
        dat.push(along, -1, glow[cls], along, 1, glow[cls], along + len, 1, glow[cls], along + len, -1, glow[cls]);
        idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
        along += len;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aD', new THREE.Float32BufferAttribute(dat, 3));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aD; varying vec3 vD3; varying float vD, vE; ${EDGE}
        void main(){ vE = edge(position.xy); vD3 = aD; vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float uTime, uDim, uFar, uRun; varying vec3 vD3; varying float vD, vE;
        void main(){
          float side = sign(vD3.y), e = 1. - abs(vD3.y);
          vec3 c = vec3(1., .66, .34) * vD3.z * (.10 + .34 * e * e);
          float run = fract((vD3.x * -side + uTime * (9. + 10. * vD3.z)) / mix(210., 80., vD3.z));
          float car = smoothstep(.0, .02, run) * smoothstep(.09, .02, run) * smoothstep(.0, .3, e) * smoothstep(.95, .5, e);
          c += (side > 0. ? vec3(1., .9, .72) : vec3(1., .2, .13)) * car * step(.4, vD3.z) * 1.15 * uRun;
          c = mix(c, vec3(.25, .42, 1.) * dot(c, vec3(.4)), uDim * .85) * (1. - .55 * uDim);
          gl_FragColor = vec4(c * (1. - smoothstep(.2, .9, vD / uFar)) * vE, 1.);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return o;
  }

  /** Lakes and rivers. */
  water(v, o) {
    const pos = [], idx = [], count = v.getUint32(o, true);
    o += 4;
    for (let w = 0; w < count; w++) {
      const n = v.getUint16(o, true), ring = [], at = pos.length / 3;
      o += 2;
      for (let i = 0; i < n; i++, o += 4) ring.push(new THREE.Vector2(v.getInt16(o, true), v.getInt16(o + 2, true)));
      for (const p of ring) pos.push(p.x, p.y, -0.5);
      for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) idx.push(at + t[0], at + t[1], at + t[2]);
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide,
      vertexShader: 'varying float vD; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying float vD; uniform float uDim; ${FOG} void main(){ gl_FragColor = vec4(fogged(vec3(.006, .017, .038) * (1. - .4 * uDim), vD), 1.);
        #include <colorspace_fragment>
      }`,
    }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  ground() {
    const m = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying float vD; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying float vD; ${FOG} void main(){ gl_FragColor = vec4(fogged(vec3(.0022, .0030, .0056), vD), 1.);
        #include <colorspace_fragment>
      }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), m);
    mesh.position.z = -2;
    this.scene.add(mesh);
  }

  turn(az, pitch) {
    this.view.az += az;
    this.view.pitch = Math.min(1.35, Math.max(0.3, this.view.pitch + pitch));
  }

  zoom(by) { this.view.dist = Math.min(6500, Math.max(300, this.view.dist * by)); }

  now = 0;
  dimTo = 0;
  runTo = 1; // the glints that stand for traffic, off when single cars are shown
  view = { x: 2150, y: -3500, dist: 3700, pitch: 0.46, az: -0.3 };
  flight = null;

  fly(to, ms) {
    this.flight = { from: { ...this.view }, to: { ...this.view, ...to }, t0: this.now, ms: Math.max(1, ms) };
  }

  place() {
    const v = this.view;
    // Narrow screens step back so the same stretch of city fits.
    const d = v.dist * Math.max(1, Math.min(1.7, 1.15 / this.cam.aspect));
    const flat = Math.cos(v.pitch) * d;
    this.cam.position.set(v.x + Math.sin(v.az) * flat, v.y - Math.cos(v.az) * flat, Math.sin(v.pitch) * d);
    this.cam.lookAt(v.x, v.y, 0);
    this.cam.updateMatrixWorld();
    uniforms.uFar.value = Math.max(5200, d * 2.3);
  }

  draw(dt) {
    this.now += dt;
    const f = this.flight;
    if (f) {
      const t = Math.min(1, (this.now - f.t0) / f.ms), s = t * t * t * (t * (t * 6 - 15) + 10);
      for (const k in f.to) this.view[k] = f.from[k] + (f.to[k] - f.from[k]) * s;
      if (t === 1) this.flight = null;
    } else if (this.drift) this.view.az += dt * 0.000018;
    uniforms.uTime.value = this.now / 1000;
    uniforms.uDim.value += (this.dimTo - uniforms.uDim.value) * Math.min(1, dt / 420);
    uniforms.uRun.value += (this.runTo - uniforms.uRun.value) * Math.min(1, dt / 420);
    for (const l of this.layers) l.tick(dt, this.now);
    uniforms.uFlat.value = this.stadium.up;
    this.place();
    this.r.render(this.scene, this.cam);
  }

  /** Stand the stadium at p, or take it away. `seats` scales it, 1 for the
   * usual 40,000. Returns how many buildings make room for it. */
  build(p, size, seats = 1) {
    this.stadium.show(p, seats);
    if (!p) return 0;
    let n = 0;
    this.gone.array.fill(0);
    for (const { xy, from, size: corners } of this.rings) {
      if (!touches(xy, p, [size[0] * seats + 12, size[1] * seats + 12])) continue;
      this.gone.array.fill(1, from, from + corners);
      n++;
    }
    this.gone.needsUpdate = true;
    return n;
  }

  /** Lower the resolution when frames are slow, raise it again when there is room. */
  adapt(ms) {
    this.frames.push(ms);
    if (this.frames.length < 45) return;
    const mid = this.frames.sort((a, b) => a - b)[22];
    this.frames = [];
    const next = mid > 26 ? Math.max(0.6, this.dpr * 0.82) : mid < 14 ? Math.min(this.dprMax, this.dpr * 1.12) : this.dpr;
    if (Math.abs(next - this.dpr) > 0.01) { this.dpr = next; this.resize(); }
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.r.setPixelRatio(this.dpr);
    this.r.setSize(w, h, false);
    uniforms.uPx.value = this.dpr;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  /** City point -> screen pixels. */
  screen(p, z = 14) {
    const v = new THREE.Vector3(p[0], p[1], z).project(this.cam);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z < 1];
  }

  /** The view from almost straight above that fits every point inside a box of the screen, in pixels.
   * The map is taller than it is wide, so a wide screen gets it turned on its side. */
  frame(points, { left, top, right, bottom }, nearest = 1600) {
    const now = this.view, az = sideways(), cos = Math.cos(az), sin = Math.sin(az);
    const v = { x: points[0][0], y: points[0][1], az, pitch: 1.15, dist: 5000 };
    this.view = v;
    for (let i = 0; i < 12; i++) {
      this.place();
      const at = points.map((p) => this.screen(p));
      const [xs, ys] = [0, 1].map((k) => at.map((q) => q[k]));
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const scale = (this.screen([v.x + 500 * cos, v.y + 500 * sin])[0] - this.screen([v.x - 500 * cos, v.y - 500 * sin])[0]) / 1000; // pixels a metre
      const over = ((x0 + x1) - (left + right)) / 2 / scale, down = ((y0 + y1) - (top + bottom)) / 2 / scale;
      v.x += over * cos + down * sin;
      v.y += over * sin - down * cos;
      v.dist = Math.min(15000, Math.max(nearest, v.dist * Math.max((x1 - x0) / (right - left), (y1 - y0) / (bottom - top), 0.4)));
    }
    this.view = now;
    this.place();
    return v;
  }

  /** Screen pixels -> point on the ground, or null above the horizon. */
  pick(px, py) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.cam);
    const { origin: o, direction: d } = ray.ray;
    return d.z < -0.01 ? [o.x - d.x * o.z / d.z, o.y - d.y * o.z / d.z] : null;
  }
}
