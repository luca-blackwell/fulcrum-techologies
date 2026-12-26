// The two people of the film: the stranger and the guard.
// How they look: Microsoft Rocketbox (MIT). How they move: recorded from real people
// (CMU Motion Capture Database, and 100STYLE by Ian Mason, CC BY 4.0).
// Built by tools/sentinel-people. A figure is drawn in one go: the graphics card
// bends the skin around 22 bones, and here we only mix the recorded poses.

import * as THREE from './vendor/three.module.min.js';

const url = f => new URL(`../data/${f}`, import.meta.url).href;
let file = null;
/** Loads the bodies and the walks, once. */
export const loadPeople = () => (file ||= fetch(url('walkers.bin')).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('no people')))).then(async buf => {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), out = {};
  await Promise.all(Object.entries(head.people).map(async ([key, p]) => {
    const from = 4 + n, g = new THREE.BufferGeometry(), at = (T, o, k) => new T(buf, from + o, k), clips = {};
    const place = new THREE.InterleavedBuffer(at(Uint16Array, p.place, p.points * 4), 4), side = new THREE.InterleavedBuffer(at(Int8Array, p.normal, p.points * 4), 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(place, 3, 0, true)); g.setAttribute('heat', new THREE.InterleavedBufferAttribute(place, 1, 3, true)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(side, 3, 0, true));
    g.setAttribute('uv', new THREE.BufferAttribute(at(Uint16Array, p.uv, p.points * 2), 2, true)); g.setAttribute('bone', new THREE.BufferAttribute(at(Uint8Array, p.bone, p.points * 4), 4)); g.setAttribute('weight', new THREE.BufferAttribute(at(Uint8Array, p.weight, p.points * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(at(Uint16Array, p.index, p.corners), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
    for (const [k, c] of Object.entries(p.clips)) clips[k] = { ...c, data: at(Int16Array, c.at, c.n * 154) };
    const look = await new THREE.TextureLoader().loadAsync(url(`${key}.webp`)); look.flipY = false; look.colorSpace = THREE.SRGBColorSpace; look.anisotropy = 4;
    out[key] = { ...p, g, clips, look };
  }));
  return out;
}));

// One recorded pose: 22 turns and moves, mixed from the two pictures around it.
function pose(clip, at, out) {
  const f = ((at % clip.n) + clip.n) % clip.n, i = Math.floor(f) % clip.n, j = (i + 1) % clip.n, k = f - Math.floor(f), d = clip.data;
  for (let b = 0; b < 22; b++) {
    const p = (i * 22 + b) * 7, q = (j * 22 + b) * 7, s = d[p] * d[q] + d[p + 1] * d[q + 1] + d[p + 2] * d[q + 2] + d[p + 3] * d[q + 3] < 0 ? -1 : 1;
    for (let c = 0; c < 4; c++) out[b * 8 + c] = (d[p + c] * (1 - k) + d[q + c] * s * k) / 32767;
    for (let c = 4; c < 7; c++) out[b * 8 + c] = (d[p + c] * (1 - k) + d[q + c] * k) / 8000;
  }
}

/** Bends the skin. `place` and `side` are the point and its direction, in meters. */
export const SKIN = `attribute vec4 bone, weight; attribute float heat; uniform vec4 uB[44]; uniform vec3 uLow, uSize;
  vec3 turned(vec4 q, vec3 v){ vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
  void bend(out vec3 place, out vec3 side){ vec3 p = position * uSize + uLow; place = vec3(0.0); side = vec3(0.0);
    for (int i = 0; i < 4; i++) { int b = int(bone[i] + 0.5) * 2; vec4 q = uB[b]; place += weight[i] * (turned(q, p) + uB[b + 1].xyz); side += weight[i] * turned(q, normal); } side = normalize(side); }`;

/** How long one stride is, in meters, at this speed. Following it, no foot slides. */
export const running = speed => { const r = Math.max(0, Math.min(1, (speed - 1.7) / 0.7)); return r * r * (3 - 2 * r); };
export const stride = (body, speed) => { const { walk, run } = body.clips, w = walk.far / walk.steps, r = run ? running(speed) : 0; return w + (run ? (run.far - w) * r : 0); };
/** The recorded moves that belong to a speed. `strides` counts the strides so far, `still` the seconds. */
export function gait(body, speed, strides, still) {
  const go = Math.max(0, Math.min(1, (speed - 0.15) / 0.5)), r = body.clips.run ? running(speed) : 0;
  return [['walk', go * (1 - r), strides], ['run', go * r, strides], ['still', 1 - go, still]];
}

/** Someone who can stand, walk and run. `paint(uniforms)` gives the material. */
export function someone(body, paint) {
  const now = new Float32Array(176), a = new Float32Array(176), uniforms = { uB: { value: now }, uLow: { value: new THREE.Vector3(...body.low) }, uSize: { value: new THREE.Vector3(...body.size) }, uLook: { value: body.look } };
  const mesh = new THREE.Mesh(body.g, paint(uniforms)); mesh.frustumCulled = false;
  return {
    mesh, uniforms, tall: body.tall, clips: body.clips,
    /** moves: [name, share, at]. A walk or a run counts in strides (two steps), the rest in seconds. */
    move(moves) {
      now.fill(0); let first = true; const all = moves.reduce((s, m) => s + m[1], 0) || 1;
      for (const [name, share, at] of moves) {
        if (share <= 0) continue; const c = body.clips[name]; pose(c, c.far ? at / c.steps * c.n : at * c.fps, a);
        for (let b = 0; b < 176; b += 8) { const s = !first && now[b] * a[b] + now[b + 1] * a[b + 1] + now[b + 2] * a[b + 2] + now[b + 3] * a[b + 3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) now[b + k] += a[b + k] * s * share / all; for (let k = 4; k < 7; k++) now[b + k] += a[b + k] * share / all; }
        first = false;
      }
      for (let b = 0; b < 176; b += 8) { const l = Math.hypot(now[b], now[b + 1], now[b + 2], now[b + 3]) || 1; for (let k = 0; k < 4; k++) now[b + k] /= l; }
    },
  };
}
