// What a camera does to the light: bright things glow, the picture is developed like
// film, and the edges fall off a little. Used for the 3D map.

import * as THREE from './vendor/three.module.min.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.Scene(); quad.frustumCulled = false; flat.add(quad);
const pass = (uniforms, body) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: VS, fragmentShader: `precision highp float; varying vec2 vUv; ${body}` });
let R = null;

function setup(tier) {
  const rt = samples => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: samples >= 0 });
  const down = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 g(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(12.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.55, 1.5, l); } return c; }
    void main(){ gl_FragColor = vec4((g(vec2(0.0)) * 4.0 + g(vec2(1.0)) + g(vec2(-1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0, 1.0)) + 0.0) / 8.0, 1.0); }`);
  const up = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 px; vec3 g(float x, float y){ return texture2D(t, vUv + vec2(x, y) * px).rgb; }
    void main(){ gl_FragColor = vec4((g(-1.0, -1.0) + g(1.0, -1.0) + g(-1.0, 1.0) + g(1.0, 1.0) + 2.0 * (g(0.0, 1.4) + g(0.0, -1.4) + g(1.4, 0.0) + g(-1.4, 0.0))) / 12.0, 1.0); }`);
  up.blending = THREE.AdditiveBlending; up.transparent = true;
  const last = pass({ t: { value: null }, b: { value: null }, uTime: { value: 0 }, uAspect: { value: 1 }, uGain: { value: 1 } }, `uniform sampler2D t, b; uniform float uTime, uAspect, uGain;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec3 film(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main(){ vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * 0.16; vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.6) / 1.6, 1.0); c *= 1.0 - dot(q, q) * 0.75;
      c = film(c * uGain); c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (h(vUv * 917.0 + fract(uTime * 7.13)) - 0.5) * 0.016; gl_FragColor = vec4(c, 1.0); }`);
  R = { main: rt(tier >= 3 ? 4 : tier === 2 ? 4 : 0), chain: Array.from({ length: tier > 1 ? 5 : 4 }, () => rt(-1)), down, up, last, w: 0, h: 0 };
  for (const c of R.chain) c.samples = 0;
}
const draw = (renderer, m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(flat, cam); };

export function simple() { if (R) { R.main.dispose(); R.main.samples = 0; } }

export function render(renderer, scene, camera, time, tier, gain = 1) {
  if (!R) setup(tier); const s = renderer.getDrawingBufferSize(new THREE.Vector2()); if (s.x < 2 || s.y < 2) return;
  if (s.x !== R.w || s.y !== R.h) { R.w = s.x; R.h = s.y; R.main.setSize(s.x, s.y); R.chain.forEach((c, i) => c.setSize(Math.max(2, s.x >> (i + 1)), Math.max(2, s.y >> (i + 1)))); }
  const auto = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(R.main); renderer.render(scene, camera);
  let from = R.main; renderer.autoClear = false;
  R.chain.forEach((c, i) => { R.down.uniforms.t.value = from.texture; R.down.uniforms.px.value.set(0.75 / from.width, 0.75 / from.height); R.down.uniforms.first.value = i ? 0 : 1; draw(renderer, R.down, c); from = c; });
  for (let i = R.chain.length - 1; i > 0; i--) { R.up.uniforms.t.value = R.chain[i].texture; R.up.uniforms.px.value.set(1 / R.chain[i].width, 1 / R.chain[i].height); draw(renderer, R.up, R.chain[i - 1]); }
  R.last.uniforms.t.value = R.main.texture; R.last.uniforms.b.value = R.chain[0].texture; R.last.uniforms.uTime.value = time % 100; R.last.uniforms.uAspect.value = s.x / s.y; R.last.uniforms.uGain.value = gain;
  draw(renderer, R.last, null); renderer.autoClear = auto;
}
