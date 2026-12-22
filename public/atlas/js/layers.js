// Things drawn on top of the city. Each has an object to add to the scene and a tick(ms, now).
import * as THREE from '/sentinel/js/vendor/three.module.min.js';

const ease = (from, to, dt, ms) => from + (to - from) * Math.min(1, dt / ms);
const glow = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };
const FLAT = 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);';

function mesh(Kind, g, m) {
  const o = new Kind(g, m);
  o.frustumCulled = false;
  o.visible = false;
  return o;
}

/** Main roads turn red where the stadium brings more traffic. */
export class Shift {
  #to = 0;
  #from = 0;
  constructor(uniforms, roads) {
    const pos = [], own = [], idx = [];
    for (const [r, { cls, line: pts }] of roads.entries()) {
      const w = [17, 13, 11, 9, 8][cls], k = pts.length;
      for (let i = 0; i + 1 < k; i++) {
        const [a, b] = [pts[i], pts[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, at = pos.length / 3;
        const x = -(b[1] - a[1]) / len * w, y = (b[0] - a[0]) / len * w;
        pos.push(a[0] - x, a[1] - y, 2, a[0] + x, a[1] + y, 2, b[0] + x, b[1] + y, 2, b[0] - x, b[1] - y, 2);
        own.push(r, r, r, r);
        idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
      }
    }
    this.own = own;
    const g = new THREE.BufferGeometry();
    this.val = new THREE.BufferAttribute(new Float32Array(own.length * 2), 2); // before, after
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aV', this.val);
    g.setIndex(idx);
    this.u = { uOn: { value: 0 }, uMix: { value: 1 } };
    this.object = mesh(THREE.Mesh, g, new THREE.ShaderMaterial({
      uniforms: this.u, ...glow, depthTest: true, side: THREE.DoubleSide,
      vertexShader: `attribute vec2 aV; uniform float uMix; varying float vV; void main(){ vV = mix(aV.x, aV.y, uMix); ${FLAT} }`,
      fragmentShader: `uniform float uOn; varying float vV; void main(){ float a = smoothstep(.05, .8, abs(vV));
        gl_FragColor = vec4((vV > 0. ? mix(vec3(1., .42, .08), vec3(1., .10, .05), a) : vec3(.08, .3, .75)) * a * uOn, 1.); }`,
    }));
  }

  /** change = vehicles an hour on each road, or null to fade out. */
  show(change, now = 0) {
    this.#to = change ? 1 : 0;
    if (!change) return;
    const a = this.val.array, k = this.u.uMix.value;
    for (let i = 0; i < this.own.length; i++) {
      a[2 * i] += (a[2 * i + 1] - a[2 * i]) * k;
      a[2 * i + 1] = Math.max(-1, Math.min(1, change[this.own[i]] / 900));
    }
    this.val.needsUpdate = true;
    this.u.uMix.value = 0;
    this.#from = now;
  }

  tick(dt, now) {
    this.u.uOn.value = ease(this.u.uOn.value, this.#to, dt, 500);
    this.u.uMix.value = Math.min(1, (now - this.#from) / 900);
    this.object.visible = this.u.uOn.value > 0.01;
  }
}

/** The stadium. A ghost is see-through and follows the pointer. */
export class Stadium {
  up = 0;
  #to = 0;
  #goal = null;
  constructor(uniforms, ghost = false) {
    this.ghost = ghost;
    const profile = [[0, 4], [86, 4], [90, 9], [138, 42], [142, 47], [150, 47], [156, 34], [150, 0]].map(([r, z]) => new THREE.Vector2(r, z));
    const g = new THREE.LatheGeometry(profile, 96);
    g.rotateX(Math.PI / 2);
    this.u = { uTime: uniforms.uTime, uDim: uniforms.uDim, uA: { value: ghost ? 0.4 : 1 } };
    const body = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, transparent: ghost, depthWrite: !ghost,
      vertexShader: `varying vec3 vP; void main(){ vP = position; ${FLAT} }`,
      fragmentShader: `uniform float uTime, uDim, uA; varying vec3 vP;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        void main(){
          float r = length(vP.xy), a = atan(vP.y, vP.x);
          vec3 c;
          if (r < 87.) {
            vec2 q = vP.xy / vec2(62., 44.);
            c = vec3(.05, .34, .13) * (.82 + .18 * step(.5, fract(vP.x / 18.)));
            vec2 e = abs(q);
            float box = max(e.x, e.y);
            c += vec3(.75) * smoothstep(.035, .0, abs(box - .97));
            c += vec3(.6) * (smoothstep(.02, .0, e.x) * step(e.y, .97) + smoothstep(1.2, .0, abs(r - 14.)));
            if (box > 1.) c = vec3(.03, .10, .06);
          } else if (r < 139. && vP.z > 5.) {
            float row = floor((r - 87.) / 3.4), seat = floor(a * r / 3.);
            float h = hash(vec2(row, seat));
            c = mix(vec3(.10, .13, .24), vec3(.62, .66, .82), step(.45, h) * .55) * (.55 + .45 * (r - 87.) / 52.);
            c += vec3(1.) * step(.997, hash(vec2(seat, row + floor(uTime * 5.))));   // camera flashes
            c *= .55 + .45 * smoothstep(.0, .04, abs(fract(a * 24. / 6.2832) - .5));
          } else {
            float rib = smoothstep(.18, .5, abs(fract(a * 72. / 6.2832) - .5));
            c = mix(vec3(.50, .60, .95), vec3(.95, .97, 1.), smoothstep(8., 46., vP.z)) * mix(.38, .95, rib);
            if (vP.z > 45.) c = vec3(1.05);
          }
          gl_FragColor = vec4(c * (1. - .35 * uDim), uA);
          #include <colorspace_fragment>
        }`,
    }));
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShaderMaterial({
      ...glow, depthTest: true,
      uniforms: this.u, vertexShader: `varying vec2 vP; void main(){ vP = uv * 2. - 1.; ${FLAT} }`,
      fragmentShader: 'uniform float uA; varying vec2 vP; void main(){ float d = length(vP); gl_FragColor = vec4(vec3(.42, .52, .9) * exp(-d * d * 7.) * smoothstep(1., .7, d) * .55 * uA, 1.); }',
    }));
    halo.position.z = 1.5;
    this.object = new THREE.Group();
    this.object.add(body, halo);
    this.object.scale.set(1, 0.8, 0.01);
    this.object.visible = false;
  }

  /** size is 1 for 40,000 seats. */
  show(p, size = 1) {
    this.#to = p ? 1 : 0;
    if (!p) return;
    this.object.scale.set(size, 0.8 * size, this.object.scale.z);
    this.#goal = p;
    if (!this.ghost || this.up < 0.05) { this.object.position.set(p[0], p[1], 1); if (!this.ghost) this.up = 0; }
  }

  tick(dt) {
    this.up = ease(this.up, this.#to, dt, this.ghost ? 120 : 380);
    if (this.up > 0.995) this.up = 1;
    this.object.visible = this.up > 0.01;
    this.object.scale.z = Math.max(0.01, this.up);
    if (this.ghost && this.#goal) {
      const q = this.object.position;
      q.set(ease(q.x, this.#goal[0], dt, 90), ease(q.y, this.#goal[1], dt, 90), 1);
    }
  }
}

/** Real train lines and stations. */
export class Rails {
  #to = 0;
  constructor(uniforms, { lines }) {
    const pos = lines.flatMap((l) => l.slice(1).flatMap((p, i) => [...l[i], 8, ...p, 8]));
    this.m = new THREE.LineBasicMaterial({ ...glow, color: 0x6ea0ff, opacity: 0 });
    this.object = mesh(THREE.LineSegments, new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), this.m);
  }

  show(on) { this.#to = on ? 0.9 : 0; }

  tick(dt) {
    this.m.opacity = ease(this.m.opacity, this.#to, dt, 400);
    this.object.visible = this.m.opacity > 0.01;
  }
}

const points = (uniforms, extra, vertexShader, fragmentShader, sizes, n) => {
  const g = new THREE.BufferGeometry();
  for (const [name, k] of Object.entries(sizes)) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k), k));
  g.setDrawRange(0, 0);
  return mesh(THREE.Points, g, new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...extra }, ...glow, vertexShader, fragmentShader }));
};

/** Fans walking from the station (blue) and the car parks (amber) to the gate. */
export class Streams {
  #to = 0;
  constructor(uniforms) {
    this.u = { uOn: { value: 0 } };
    this.object = points(uniforms, this.u, `attribute vec4 aS; uniform float uTime, uPx, uOn; varying vec4 vC;
      void main(){ float t = fract(uTime * aS.z + aS.w); float side = (fract(aS.w * 37.) - .5) * 46.;
        vec2 d = position.xy - aS.xy, n = normalize(vec2(-d.y, d.x) + 1e-4);
        vec2 q = aS.xy + d * t + n * side * sin(t * 3.14159);
        vC = vec4(position.z > .5 ? vec3(.42, .64, 1.) : vec3(1., .72, .34), smoothstep(0., .1, t) * smoothstep(1., .9, t) * uOn);
        vec4 p = modelViewMatrix * vec4(q, 12., 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp(15000. / -p.z, 3., 12.) * uPx; }`,
    'varying vec4 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC.rgb * smoothstep(1., .1, d) * vC.a, 1.); }', { position: 3, aS: 4 }, 1400);
  }

  /** from = list of [point, people, by train]. */
  show(from, to) {
    this.#to = from ? 1 : 0;
    if (!from) return;
    const { position: a, aS: b } = this.object.geometry.attributes, all = from.reduce((s, f) => s + f[1], 0);
    let i = 0;
    for (const [p, n, train] of from) {
      const speed = 90 / Math.max(120, Math.hypot(p[0] - to[0], p[1] - to[1])); // quicker than life, or nobody would see it
      for (let k = Math.min(260, Math.ceil(n / all * 1200)); k > 0 && i < 1400; k--, i++) {
        a.setXYZ(i, to[0], to[1], train ? 1 : 0);
        b.setXYZW(i, p[0], p[1], speed, (i * 0.618034) % 1);
      }
    }
    a.needsUpdate = b.needsUpdate = true;
    this.object.geometry.setDrawRange(0, i);
  }

  tick(dt) {
    this.u.uOn.value = ease(this.u.uOn.value, this.#to, dt, 400);
    this.object.visible = this.u.uOn.value > 0.01;
  }
}

/** Glowing dots, each with a strength from 0 to 1. */
export class Marks {
  #to = 0;
  constructor(uniforms) {
    this.u = { uOn: { value: 0 }, uColor: { value: new THREE.Color() } };
    this.object = points(uniforms, this.u, `attribute float aS; uniform float uPx; varying float vS; void main(){ vS = aS;
      vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp((45. + 130. * aS) * 1000. / -p.z, 7. + 9. * aS, 70.) * uPx; }`,
    'uniform float uOn; uniform vec3 uColor; varying float vS; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uColor * (exp(-d * d * 5.) * .7 + smoothstep(.4, .25, d)) * (.6 + .4 * vS) * uOn, 1.); }', { position: 3, aS: 1 }, 2000);
  }

  show(list, color = 0xffb547) {
    this.#to = list ? 1 : 0;
    if (!list) return;
    const { position: a, aS: s } = this.object.geometry.attributes, n = Math.min(2000, list.length);
    for (let i = 0; i < n; i++) { a.setXYZ(i, ...list[i][0], 10); s.setX(i, list[i][1]); }
    a.needsUpdate = s.needsUpdate = true;
    this.u.uColor.value.set(color);
    this.object.geometry.setDrawRange(0, n);
  }

  tick(dt) {
    this.u.uOn.value = ease(this.u.uOn.value, this.#to, dt, 350);
    this.object.visible = this.u.uOn.value > 0.01;
  }
}

/** One tile per place tried: green is good, red is bad. */
export class Heat {
  #to = 0;
  #n = 0;
  constructor() {
    const max = 200, g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 12), 3));
    g.setAttribute('aQ', new THREE.BufferAttribute(new Float32Array(max * 8), 2));
    g.setAttribute('aV', new THREE.BufferAttribute(new Float32Array(max * 4), 1));
    for (let i = 0; i < max; i++) idx.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.u = { uOn: { value: 0 } };
    this.object = mesh(THREE.Mesh, g, new THREE.ShaderMaterial({
      ...glow, uniforms: this.u,
      vertexShader: `attribute vec2 aQ; attribute float aV; varying vec2 vQ; varying float vV; void main(){ vQ = aQ; vV = aV; ${FLAT} }`,
      fragmentShader: `uniform float uOn; varying vec2 vQ; varying float vV; void main(){
        vec2 e = smoothstep(1., .55, abs(vQ));
        vec3 c = vV < .5 ? mix(vec3(.10, .95, .50), vec3(1., .72, .18), vV * 2.) : mix(vec3(1., .72, .18), vec3(1., .12, .08), vV * 2. - 1.);
        gl_FragColor = vec4(c * e.x * e.y * mix(.62, .36, vV) * uOn, 1.); }`,
    }));
  }

  /** list = [point, badness from 0 to 1]. Called again as more places come in. */
  show(list, half = 265) {
    this.#to = list ? 1 : 0;
    if (!list) return;
    const { position: p, aQ: q, aV: v } = this.object.geometry.attributes;
    list.slice(0, 200).forEach(([at, bad], i) => {
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => {
        p.setXYZ(4 * i + k, at[0] + x * half, at[1] + y * half, 6);
        q.setXY(4 * i + k, x, y);
        v.setX(4 * i + k, bad);
      });
    });
    this.#n = Math.min(200, list.length);
    p.needsUpdate = q.needsUpdate = v.needsUpdate = true;
    this.object.geometry.setDrawRange(0, 6 * this.#n);
  }

  tick(dt) {
    this.u.uOn.value = ease(this.u.uOn.value, this.#to, dt, 400);
    this.object.visible = this.u.uOn.value > 0.01;
  }
}

/** Single cars and the lights they stop at. New positions arrive a second of traffic at a time and the cars glide between them. */
export class Cars {
  #to = 0;
  #from = 0;
  #ms = 1;
  constructor(uniforms) {
    const MOST = 4000, box = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry();
    g.index = box.index;
    g.setAttribute('position', box.attributes.position);
    this.was = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    this.is = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    g.setAttribute('aWas', this.was);
    g.setAttribute('aIs', this.is);
    g.instanceCount = 0;
    this.u = { uOn: { value: 0 }, uMix: { value: 1 } };
    const cars = mesh(THREE.Mesh, g, new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: `attribute vec4 aWas, aIs; uniform float uMix, uOn; varying vec3 vP; varying float vV;
        void main(){
          vec4 a = aWas.w < 0. || distance(aWas.xy, aIs.xy) > 60. ? aIs : aWas; // a car that just came in
          float turn = mod(aIs.z - a.z + 9.42478, 6.28319) - 3.14159, h = a.z + turn * uMix;
          vec2 at = mix(a.xy, aIs.xy, uMix), f = vec2(cos(h), sin(h));
          vP = position; vV = mix(a.w, aIs.w, uMix);
          vec3 p = position * vec3(5.4, 2.5, 1.7) * (aIs.w < 0. ? 0. : uOn); // a little bigger than life
          gl_Position = projectionMatrix * modelViewMatrix * vec4(at + f * (p.x - 2.3) + vec2(-f.y, f.x) * p.y, p.z + 2.6, 1.); }`,
      fragmentShader: `varying vec3 vP; varying float vV; void main(){
        float front = smoothstep(.1, .42, vP.x), back = smoothstep(-.18, -.44, vP.x), stop = 1. - smoothstep(.5, 4., vV);
        vec3 c = vec3(.16, .18, .24) + vec3(1., .93, .78) * front + mix(vec3(.5, .05, .04), vec3(1.5, .1, .07), stop) * back;
        gl_FragColor = vec4(c, 1.); }`,
    }));
    this.lights = points(uniforms, this.u, `attribute float aC; uniform float uPx; varying float vC; void main(){ vC = aC;
      vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp(9000. / -p.z, 6., 22.) * uPx; }`,
    `uniform float uOn; varying float vC; void main(){ float d = length(gl_PointCoord - .5) * 2.;
      vec3 c = vC < .5 ? vec3(1., .10, .08) : vC < 1.5 ? vec3(1., .66, .1) : vec3(.12, 1., .45);
      gl_FragColor = vec4(c * (exp(-d * d * 5.) + smoothstep(.45, .3, d)) * uOn, 1.); }`, { position: 3, aC: 1 }, 1500);
    this.lights.material.depthTest = true; // hidden behind buildings
    cars.visible = this.lights.visible = true;
    this.g = g;
    this.object = new THREE.Group();
    this.object.add(cars, this.lights);
    this.object.visible = false;
  }

  /** cars = x, y, heading, speed for each, and lights = x, y, colour. They take `ms` to get there. */
  show(next, now = 0, ms = 1000) {
    this.#to = next ? 1 : 0;
    if (!next) return;
    this.was.array.set(this.is.array);
    this.is.array.set(next.cars);
    this.is.array.fill(-1, next.cars.length);
    this.was.needsUpdate = this.is.needsUpdate = true;
    this.g.instanceCount = next.cars.length / 4;
    const { position: p, aC: c } = this.lights.geometry.attributes, n = Math.min(1500, next.lights.length / 3);
    for (let i = 0; i < n; i++) { p.setXYZ(i, next.lights[3 * i], next.lights[3 * i + 1], 6); c.setX(i, next.lights[3 * i + 2]); }
    p.needsUpdate = c.needsUpdate = true;
    this.lights.geometry.setDrawRange(0, n);
    this.#from = now;
    this.#ms = ms;
  }

  /** Forget where the cars were, before showing other ones. */
  clear() { this.is.array.fill(-1); }

  tick(dt, now) {
    this.u.uOn.value = ease(this.u.uOn.value, this.#to, dt, 300);
    this.u.uMix.value = Math.min(1, (now - this.#from) / this.#ms);
    this.object.visible = this.u.uOn.value > 0.01;
  }
}
