// The land, the sea and the sky of the 3D map: real aerial photos on real hills,
// seen by moonlight. The shadows of the moon and how much sky every place sees are
// worked out beforehand (tools/sentinel-ground), so a weak laptop only looks them up.

import * as THREE from './vendor/three.module.min.js';
import { SIZE } from './terrain.js';

export const MOON = new THREE.Vector3(-0.694, 0.545, -0.470);
const file = n => new URL(`../data/ground/${n}`, import.meta.url).href;
// The sharper photo of the coast: west and north edge, and width (km)
const NEAR = new THREE.Vector4(-6.7958, -0.4854, 3.8833, 0);

export async function loadGround(small) {
  const L = new THREE.TextureLoader(), s = small ? '-s' : '';
  const pic = async (n, color) => { const t = await L.loadAsync(file(n)); t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = small ? 2 : 8; if (color) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const [far, near, moon, sky, glow, lamps] = await Promise.all([pic(`far${s}.webp`, true), pic(`near${s}.webp`, true), pic('moon.webp'), pic('sky.webp'), pic('glow.webp'), fetch(file('lamps.bin')).then(r => r.arrayBuffer())]);
  return { far, near, moon, sky, glow, lamps: new Uint16Array(lamps) };
}

// Random numbers from a small picture: one look instead of a lot of arithmetic for every pixel.
const RND = new Uint8Array(256 * 256); for (let i = 0, k = 7; i < RND.length; i++) { k = Math.imul(k ^ (k >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; RND[i] = (k ^ (k >>> 13)) >>> 11 & 255; }
export const noise = { value: new THREE.DataTexture(RND, 256, 256, THREE.RedFormat) };
Object.assign(noise.value, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
export const NOISE = `uniform sampler2D tNoise;
  float hsh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return texture2D(tNoise, (i + f + 0.5) / 256.0).r; }
  float fbm(vec2 p){ mat2 m = mat2(0.8, 0.6, -0.6, 0.8); float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = m * p * 2.1 + 7.1; a *= 0.5; } return s; }`;
// The sky in one place, because the sea mirrors it and the haze has its color.
export const SKY = `
  const vec3 MOON = vec3(-0.694, 0.545, -0.470);
  vec3 skyAt(vec3 d){
    float y = max(d.y, 0.0), m = max(dot(d, MOON), 0.0);
    vec3 c = mix(vec3(0.026, 0.050, 0.098), vec3(0.0035, 0.0085, 0.026), pow(y, 0.38));
    c += vec3(0.16, 0.22, 0.34) * (pow(m, 5.0) * 0.16 + pow(m, 40.0) * 0.45);
    float east = smoothstep(-0.2, 0.9, dot(normalize(d.xz + 1e-4), normalize(vec2(0.75, -0.66))));
    c += vec3(0.30, 0.145, 0.055) * exp(-y * 26.0) * east * 0.24;
    return c;
  }`;
const SEA = `
  #ifdef HIGH
  #define WAVES 7
  #else
  #define WAVES 5
  #endif
  // Swell that comes in from the west, with smaller waves across it. What is too far
  // away to see as a wave turns into a rougher mirror instead, or it would flicker.
  vec3 waves(vec2 p, float t, float far, out float rough){
    vec2 g = vec2(0.0), d = normalize(vec2(1.0, 0.28)); float k = 60.0, a = 0.085; rough = 0.0; mat2 r = mat2(0.76, 0.65, -0.65, 0.76);
    vec2 q = p + (vec2(vn(p * 7.0 + t * 0.05), vn(p * 7.0 + 31.0 - t * 0.04)) - 0.5) * 0.05;
    for (int i = 0; i < WAVES; i++) { float keep = exp(-pow(far * k * 0.0042, 1.5)), ph = dot(q, d) * k - t * sqrt(k) * 0.32, s = sin(ph); g += d * a * keep * cos(ph) * (1.0 + 0.6 * s); rough += a * a * (1.0 - keep * keep); d = r * d; k *= 1.72; a *= 0.90; q += d * s * 0.10 / k; }
    #ifdef HIGH
      float keep = exp(-far * 0.9); vec2 o = p * 420.0 + t * vec2(0.9, 0.5); float n = vn(o); g += 0.11 * keep * vec2(vn(o + vec2(0.4, 0.0)) - n, vn(o + vec2(0.0, 0.4)) - n) / 0.4;
    #endif
    rough = sqrt(rough); return normalize(vec3(-g.x, 1.0, -g.y));
  }
  vec3 seaAt(vec3 P, vec3 V, float t, float far){
    float rough, gust = smoothstep(0.25, 0.75, vn(P.xz * 0.9 + vec2(t * 0.010, 0.0)) * 0.65 + vn(P.xz * 2.3 + 5.0) * 0.35); vec3 n = waves(P.xz, t, far, rough), R = reflect(-V, n); n = normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.55 + 0.6 * gust)); R.y = abs(R.y) + rough * 0.45; R = normalize(R);
    float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0) / (1.0 + rough * 7.0);
    vec3 c = vec3(0.0028, 0.0085, 0.0140) + skyAt(R) * f * 0.95;
    vec3 H = normalize(V + MOON); float m = 0.0025 + 0.030 * rough + 0.0025 * gust, c2 = max(dot(n, H), 0.0); c2 *= c2; float spec = exp(-(1.0 - c2) / (c2 * m * 2.0)) / (m * 30.0);
    c += vec3(0.80, 0.90, 1.0) * min(spec * 0.10, 5.0);
    #ifdef HIGH
      float cap = smoothstep(0.86, 0.97, vn(vec2(P.x * 95.0 - t * 0.5, P.z * 26.0))) * smoothstep(0.45, 0.8, vn(P.xz * 9.0 + t * 0.05)); c += vec3(0.10, 0.14, 0.19) * cap * gust * exp(-far * 0.45);
    #endif
    return c;
  }`;
export const HAZE = `
  vec3 haze(vec3 c, vec3 P, vec3 eye, float t){
    vec3 v = P - eye; float d = length(v); vec3 r = v / d;
    vec3 air = skyAt(normalize(vec3(r.x, max(r.y, 0.0) + 0.02, r.z))) * 0.92;
    float k = 1.0 - exp(-pow(d * 0.030, 1.35));
    // sea fog: thin, low, and moving
    float low = exp(-max(P.y, 0.0) * 16.0) * (1.0 - exp(-d * 0.10)), veil = low < 0.03 ? 0.0 : smoothstep(0.42, 0.78, fbm(P.xz * 0.42 + vec2(t * 0.012, t * 0.006))) * low;
    c = mix(c, vec3(0.048, 0.070, 0.112), veil * 0.55);
    return mix(c, air, clamp(k, 0.0, 0.97));
  }`;

export function groundMaterial(T, { ov, pr, light, site, high }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tNoise: noise, tFar: { value: T.far }, tNear: { value: T.near }, tMoon: { value: T.moon }, tSky: { value: T.sky }, tGlow: { value: T.glow }, uNear: { value: NEAR },
      tSite: { value: site.ground }, tSiteLight: { value: site.light }, uSite: { value: site.box }, tFire: { value: light },
      uOv: { value: ov }, uPr: { value: pr }, uEns: { value: 0 }, uSize: { value: SIZE }, uFire: { value: -1 }, uTime: { value: 0 },
      uCov: { value: 0 }, uWhat: { value: 0 }, uContours: { value: 0 }, uPred: { value: 1 },
    },
    vertexShader: 'attribute float aH; varying float vH; varying vec3 vP; void main(){ vH = aH; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; varying float vH; varying vec3 vP;
      uniform sampler2D tFar, tNear, tMoon, tSky, tGlow, tSite, tSiteLight, tFire, uOv, uPr; uniform vec4 uNear, uSite; uniform float uEns, uSize, uFire, uTime, uCov, uWhat, uContours, uPred;
      ${NOISE}${SKY}${SEA}${HAZE}
      float iso(float v, float step){ float f = v / step; return 1.0 - min(abs(fract(f - 0.5) - 0.5) / max(fwidth(f), 1e-4), 1.0); }
      float inside(vec2 u, float s){ vec2 e = smoothstep(vec2(0.0), vec2(s), u) * smoothstep(vec2(0.0), vec2(s), 1.0 - u); return e.x * e.y; }
      void main(){
        vec2 uv = vP.xz / uSize + 0.5; vec3 V = cameraPosition - vP; float far = length(V); V /= far;
        vec3 photo = texture2D(tFar, uv).rgb; vec2 nu = (vP.xz - uNear.xy) / uNear.z; float nk = inside(nu, 0.03); photo = mix(photo, texture2D(tNear, nu).rgb, nk); photo = photo / (1.0 + 0.9 * dot(photo, vec3(0.33)));
        vec4 g = texture2D(tGlow, uv); vec4 built = vec4(0.0); vec3 lamp = vec3(0.0); vec2 su = (vP.xz - uSite.xy) / uSite.zw;
        if (su.x > 0.0 && su.y > 0.0 && su.x < 1.0 && su.y < 1.0) { built = texture2D(tSite, su); lamp = texture2D(tSiteLight, su).rgb; photo = mix(photo, built.rgb, built.a); }
        float moon = texture2D(tMoon, uv).r, sky = texture2D(tSky, uv).r; if (built.a > 0.5) moon = 0.53;
        #ifdef HIGH
          float grain = (vn(vP.xz * 420.0) - 0.5) * exp(-far * 0.55); photo *= 1.0 + grain * 0.55;
        #endif
        // By moonlight the eye sees little color, and mostly blue.
        float l = dot(photo, vec3(0.25, 0.60, 0.15)); vec3 alb = mix(vec3(l), photo, 0.46);
        vec3 c = alb * (vec3(0.62, 0.77, 1.0) * moon * 0.70 + vec3(0.17, 0.28, 0.52) * (0.045 + 0.26 * sky * sky));
        c += alb * vec3(1.0, 0.60, 0.27) * g.r * g.r * 0.42;                              // the light of the towns
        c += (alb * 0.9 + 0.02) * lamp * lamp * vec3(2.0, 1.42, 0.82);                      // and of the power plant
        // the sea
        float sea = smoothstep(0.55, 0.93, g.g) ;
        if (g.g > 0.02) {
          vec3 w = seaAt(vP, V, uTime, far); float surf = smoothstep(0.30, 0.62, l) ; float beat = 0.72 + 0.28 * sin(uTime * 0.9 + g.g * 30.0 + vn(vP.xz * 7.0) * 5.0);
          vec3 shore = mix(w, vec3(0.24, 0.31, 0.42) * (0.30 + 0.70 * l), surf * beat); float in_ = smoothstep(0.10, 0.45, g.g); c = mix(c, mix(shore, w, sea), in_);
        }
        // fire: what has burned, what burns, and its light on the hills
        vec2 wob = vec2(0.0); if (uFire >= 0.0 && texture2D(uOv, uv).r < 0.992) wob = vec2(fbm(vP.xz * 9.0), fbm(vP.zx * 9.0 + 4.0)) - 0.47; vec4 ov = texture2D(uOv, uv + wob * 0.010); float arr = ov.r * 255.0;
        vec3 fl = texture2D(tFire, uv).rgb; float puls = 0.88 + 0.12 * sin(uTime * 7.0) * sin(uTime * 3.1 + 1.0);
        c += alb * vec3(1.0, 0.36, 0.09) * fl.r * fl.r * 3.2 * puls * (0.35 + 0.65 * sky);
        if (uFire >= 0.0 && arr < 253.0) {
          if (arr <= uFire) {
            float age = uFire - arr, front = exp(-age * 0.55), bits = vn(vP.xz * 150.0 + vec2(0.0, uTime * 0.25)) * vn(vP.xz * 61.0 - uTime * 0.12), hot = smoothstep(0.33, 0.62, bits);
            c = mix(c, c * 0.16 + vec3(0.004, 0.003, 0.003), 0.93);
            c += vec3(1.0, 0.24, 0.045) * hot * (0.55 + 2.2 * exp(-age * 0.10)) * (0.7 + 0.3 * sin(uTime * 4.0 + bits * 40.0));
            c += mix(vec3(1.0, 0.20, 0.03), vec3(1.0, 0.62, 0.20), front) * front * (1.0 + 1.6 * vn(vP.xz * 90.0 + vec2(uTime * 1.7, -uTime)));
          } else if (uPred > 0.5 && uEns < 0.5 && arr < uFire + 120.0) {
            float fade = 1.0 - (arr - uFire) / 120.0; vec4 o2 = texture2D(uOv, uv); float a2 = o2.r * 255.0;
            c = mix(c, vec3(1.0, 0.36, 0.07), iso(a2, 15.0) * 0.34 * fade * fade); c += vec3(0.009, 0.003, 0.001) * fade;
          }
        }
        if (uEns > 0.5) {
          float p = texture2D(uPr, uv).r;
          if (p > 0.01 && !(uFire >= 0.0 && arr <= uFire)) {
            vec3 pc = mix(vec3(1.0, 0.62, 0.10), vec3(0.95, 0.055, 0.045), smoothstep(0.1, 0.9, p)); c = mix(c, pc * (0.10 + 1.3 * l + 0.20 * moon), 0.12 + 0.30 * p);
            float fw = max(fwidth(p), 1e-4), e = 0.0; e = max(e, 1.0 - min(abs(p - 0.1) / fw / 1.2, 1.0)); e = max(e, 1.0 - min(abs(p - 0.5) / fw / 1.2, 1.0)); e = max(e, 1.0 - min(abs(p - 0.9) / fw / 1.2, 1.0)); c = mix(c, vec3(1.0, 0.80, 0.52), e * 0.60);
          }
        }
        c = haze(c, vP, cameraPosition, uTime);
        float rim = smoothstep(7.6, 11.5, max(abs(vP.x), abs(vP.z))); vec3 r = -V; c = mix(c, skyAt(normalize(vec3(r.x, max(r.y, 0.0) + 0.02, r.z))) * 0.80, rim * smoothstep(0.7, 0.3, g.g));
        gl_FragColor = vec4(c, 1.0);
      }`,
    defines: high ? { HIGH: 1 } : {},
  });
}

// Beyond the map: open sea in the west, land lost in the haze in the east.
export function outerMesh() {
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, tNoise: noise }, vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `precision highp float; varying vec3 vP; uniform float uTime; ${NOISE}${SKY}${SEA}${HAZE}
      void main(){ vec3 V = cameraPosition - vP; float far = length(V); V /= far; float coast = -9.0 + (vP.z > 0.0 ? vP.z * 0.62 : vP.z * 0.10), land = smoothstep(-0.4, 0.4, vP.x - coast);
        vec3 c = haze(seaAt(vP, V, uTime, far), vP, cameraPosition, uTime), r = -V; c = mix(c, skyAt(normalize(vec3(r.x, max(r.y, 0.0) + 0.02, r.z))) * 0.80, land); gl_FragColor = vec4(c, 1.0); }` });
  const s = new THREE.Shape([[-90, -90], [90, -90], [90, 90], [-90, 90]].map(p => new THREE.Vector2(...p))), h = SIZE / 2 - 0.004; s.holes.push(new THREE.Path([[-h, -h], [-h, h], [h, h], [h, -h]].map(p => new THREE.Vector2(...p))));
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, -0.0032, 0), m); mesh.frustumCulled = false; return mesh;
}

export function skyMesh() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uTime: { value: 0 }, tNoise: noise },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; varying vec3 vD; uniform float uTime; ${NOISE}${SKY}
      void main(){ vec3 d = normalize(vD), c = skyAt(vec3(d.x, max(d.y, 0.0), d.z)); float y = max(d.y, 0.0), m = dot(d, MOON);
        vec2 q = d.xz / (y + 0.10); float cl = smoothstep(0.46, 0.80, fbm(q * vec2(0.9, 1.7) + uTime * 0.004)) * smoothstep(0.03, 0.22, y);
        vec3 k = floor(d * 700.0); float s = hsh(k.xy + k.z * 17.13); c += vec3(0.8, 0.9, 1.0) * step(0.9988, s) * (0.25 + 0.75 * hsh(k.yz)) * smoothstep(0.02, 0.2, y) * (1.0 - cl) * 0.55;
        c += vec3(0.10, 0.135, 0.20) * cl * (0.35 + 1.6 * pow(max(m, 0.0), 10.0));
        c += vec3(1.0, 0.97, 0.90) * smoothstep(0.99972, 0.99980, m) * (5.0 - 2.0 * vn(d.xy * 190.0)) * (1.0 - cl * 0.6);
        gl_FragColor = vec4(c, 1.0); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(110, 32, 20), m); mesh.renderOrder = 1; mesh.frustumCulled = false; return mesh;
}

/** Every street lamp the photo shows a street for: about thirty thousand points of light. */
export function lampPoints(T, height, small) {
  const L = T.lamps, step = small ? 2 : 1, n = Math.floor(L.length / 3 / step), pos = new Float32Array(n * 3), kind = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = i * step * 3, x = (L[k] / 65536 - 0.5) * SIZE, z = (L[k + 1] / 65536 - 0.5) * SIZE; pos.set([x, height(x, -z, 8), z], i * 3); kind[i] = L[k + 2] / 65535; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
  const p = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute float kind; varying vec3 vC; uniform float uTime, uPx; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z, s = uPx * 11.0 / d, k = fract(kind * 57.31);
      vec3 c = kind < 0.58 ? vec3(1.0, 0.50, 0.16) : kind < 0.88 ? vec3(1.0, 0.76, 0.46) : vec3(0.72, 0.86, 1.0); float tw = 0.86 + 0.14 * sin(uTime * (1.5 + k * 4.0) + k * 60.0);
      gl_PointSize = clamp(s, 1.6, 16.0); vC = c * tw * (0.7 + 2.6 * k * k) * clamp(s * 0.55, 0.22, 1.7) * exp(-d * 0.065) * (1.0 - smoothstep(8.0, 11.4, max(abs(position.x), abs(position.z)))); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (exp(-r * r * 5.5) - 0.004) * 2.0, 1.0); }' }));
  p.frustumCulled = false; p.renderOrder = 3; return p;
}
