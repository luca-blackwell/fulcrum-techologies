// The fire as it looks from the air: flames along its edge, the light it throws on
// the hills, and smoke that leans with the wind. Where it burns comes from the
// simulated fire (fire.js); every flame and puff is a function of time, so a scene
// can start anywhere and the smoke is already there.

import * as THREE from './vendor/three.module.min.js';
import { SIZE, G } from './terrain.js';
import { WIND } from './fire.js';
import { NOISE, noise } from './ground.js';

const LG = 128, light = new Uint8Array(LG * LG * 4), F = 256; // F: places the flames can stand on
export const lightTex = new THREE.DataTexture(light, LG, LG, THREE.RGBAFormat); lightTex.magFilter = lightTex.minFilter = THREE.LinearFilter; lightTex.needsUpdate = true;
let flames, smoke, at = -99, spots = 0;
const hash = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

function sprites(n, from, uniforms, vs, fs, blending) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const id = new Float32Array(n); for (let i = 0; i < n; i++) id[i] = i; g.setAttribute('id', new THREE.InstancedBufferAttribute(id, 1)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { uTime: { value: 0 }, uFrom: { value: from }, uCount: { value: 0 }, tNoise: noise, ...uniforms }, vertexShader: vs, fragmentShader: fs });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; return mesh;
}

export function build(tier) {
  const data = new Float32Array(F * 4), from = new THREE.DataTexture(data, F, 1, THREE.RGBAFormat, THREE.FloatType); from.needsUpdate = true;
  const wind = (WIND.from + 180) * Math.PI / 180, w = new THREE.Vector3(Math.sin(wind), 0, -Math.cos(wind));
  const COMMON = `attribute float id; uniform float uTime, uCount; uniform sampler2D uFrom; uniform vec3 uWind; varying vec2 vQ; varying float vA, vS;
    float h1(float x){ return fract(sin(x * 127.1 + 11.7) * 43758.5453); } vec3 place(float k){ return texelFetch(uFrom, ivec2(int(floor(k * uCount * 0.9999)), 0), 0).xyz; }`;
  flames = sprites(tier > 1 ? 420 : 200, from, { uWind: { value: w } }, `${COMMON}
    void main(){ vQ = position.xy; float life = 1.6 + h1(id) * 1.4, q = uTime / life + h1(id + 7.0), n = floor(q), u = fract(q); vS = h1(id + n * 3.1); vA = sin(u * 3.14159) * step(id, uCount * 5.0);
      vec3 p = place(h1(id * 1.7 + n * 13.0)); p.x += (h1(id + n) - 0.5) * 0.07; p.z += (h1(id * 2.0 + n) - 0.5) * 0.07; float s = 0.035 + 0.055 * vS;
      vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])); float up = position.y * 0.5 + 0.5; p += right * position.x * s * 0.62 + vec3(0.0, up * s * 1.9 - 0.008, 0.0) + uWind * up * up * s * 0.9; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
  `precision highp float; varying vec2 vQ; varying float vA, vS; uniform float uTime; ${NOISE}
    void main(){ float y = vQ.y * 0.5 + 0.5, t = uTime * 1.5 + vS * 40.0; float n = fbm(vec2(vQ.x * 1.6 + vS * 9.0, y * 1.9 - t)), x = vQ.x + (n - 0.47) * 1.5 * y;
      float body = 1.0 - smoothstep(0.12, 0.80 * (1.0 - y * 0.72), abs(x)); body *= smoothstep(0.0, 0.10, y) * (1.0 - smoothstep(0.35 + n * 0.75, 0.62 + n * 0.7, y));
      vec3 c = mix(vec3(1.0, 0.10, 0.012), vec3(1.0, 0.42, 0.09), smoothstep(0.25, 1.0, body)); c = mix(c, vec3(1.0, 0.85, 0.50), smoothstep(0.75, 1.0, body) * (1.0 - y)); gl_FragColor = vec4(c * body * vA * 0.52, 1.0); }`, THREE.AdditiveBlending);
  smoke = sprites(tier > 2 ? 230 : tier === 2 ? 170 : 90, from, { uWind: { value: w }, uBig: { value: 1 } }, `${COMMON} uniform float uBig; varying float vAge; varying vec3 vP;
    void main(){ vQ = position.xy; float life = 34.0, q = uTime / life + h1(id + 3.0), n = floor(q), u = fract(q); vS = h1(id * 3.0 + n); vAge = u; vA = smoothstep(0.0, 0.05, u) * pow(1.0 - u, 1.25);
      vec3 p = place(h1(id * 1.3 + n * 5.0)); float s = mix(0.045, 0.62, pow(u, 0.75)) * (0.6 + 0.8 * vS) * uBig, a = vS * 6.28 + u * 1.2 * (vS - 0.5);
      p += uWind * (pow(u, 1.15) * 3.6) * (0.75 + 0.5 * h1(id + 21.0)) + vec3((h1(id + 31.0) - 0.5) * u * 0.9, (1.0 - exp(-u * 3.2)) * (0.75 + 0.55 * vS) * uBig + 0.02, (h1(id + 41.0) - 0.5) * u * 0.9);
      vec2 o = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * s; vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += o; vP = p; gl_Position = projectionMatrix * mv; }`,
  `precision highp float; varying vec2 vQ; varying float vA, vS, vAge; varying vec3 vP; uniform float uTime; ${NOISE}
    void main(){ float r = length(vQ); if (r > 1.0) discard; float n = fbm(vQ * 1.9 + vS * 30.0 + vec2(0.0, -uTime * 0.05)), a = smoothstep(1.0, 0.15, r + (n - 0.47) * 1.3) * vA; float top = 0.55 + 0.45 * clamp(dot(vQ, vec2(-0.55, 0.75)) + (n - 0.47) * 2.2, -1.0, 1.0);
      vec3 c = mix(vec3(0.012, 0.015, 0.022), vec3(0.078, 0.100, 0.145), top); c += vec3(1.0, 0.30, 0.07) * exp(-vAge * 9.0) * (1.25 - top * 0.6) * 0.55; gl_FragColor = vec4(c, clamp(a * 0.80, 0.0, 1.0)); }`, THREE.NormalBlending);
  flames.renderOrder = 7; smoke.renderOrder = 8; return [flames, smoke];
}

/** `fm` is the minute of the fire (below 0: nobody sees it yet), `arr` when it reaches every cell. */
export function step(fm, time, ov, height) {
  flames.material.uniforms.uTime.value = smoke.material.uniforms.uTime.value = time;
  if (fm < 0) { flames.visible = smoke.visible = false; if (at !== -99) { at = -99; light.fill(0); lightTex.needsUpdate = true; } return; }
  if (Math.abs(fm - at) > 0.4) {
    at = fm; const list = []; for (let j = 1; j < G - 1; j++) for (let i = 1; i < G - 1; i++) { const a = ov[(j * G + i) * 4]; if (a < 254 && a <= fm && a > fm - 7) list.push(i, j, a); }
    const n = list.length / 3; spots = Math.min(F, n); const from = flames.material.uniforms.uFrom.value, D = from.image.data, L = new Float32Array(LG * LG);
    for (let k = 0; k < spots; k++) { const q = Math.floor((k + hash(k)) / spots * n) * 3, x = (list[q] + 0.2 + 0.6 * hash(k + 9)) / G * SIZE - SIZE / 2, z = (list[q + 1] + 0.2 + 0.6 * hash(k + 5)) / G * SIZE - SIZE / 2; D.set([x, height(x, -z, 0), z, 1], k * 4); }
    for (let q = 0; q < n; q++) { const ci = (list[q * 3] + 0.5) / G * LG - 0.5, cj = (list[q * 3 + 1] + 0.5) / G * LG - 0.5; for (let j = Math.max(0, Math.floor(cj) - 6); j <= Math.min(LG - 1, cj + 7); j++) for (let i = Math.max(0, Math.floor(ci) - 6); i <= Math.min(LG - 1, ci + 7); i++) { const d2 = (i - ci) ** 2 + (j - cj) ** 2; L[j * LG + i] += 0.30 * Math.exp(-d2 * 0.9) + 0.055 * Math.exp(-d2 * 0.11); } }
    for (let i = 0; i < L.length; i++) light[i * 4] = Math.min(255, 255 * Math.sqrt(1 - Math.exp(-L[i])));
    from.needsUpdate = true; lightTex.needsUpdate = true;
  }
  flames.visible = smoke.visible = spots > 0; flames.material.uniforms.uCount.value = smoke.material.uniforms.uCount.value = spots; smoke.material.uniforms.uBig.value = 0.45 + 0.55 * Math.min(1, spots / 60);
}
