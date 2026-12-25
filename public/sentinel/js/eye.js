// The networks that see. For the sky and the towers: a picture goes in, and out
// comes where things are, what they are, how big, and where they were a moment
// ago. For faces: a picture goes in, and 256 numbers come out. The heavy
// multiplication runs in a small WebAssembly file (tools/sentinel-models/engine).
import { load } from './nn.js';

// Every network gets its own memory, so none can write over another's numbers.
let compiled;
async function engine() {
  compiled ||= fetch(new URL('../data/eye.wasm', import.meta.url)).then(r => r.arrayBuffer()).then(b => WebAssembly.compile(b));
  const memory = new WebAssembly.Memory({ initial: 768 }); // 48 MB
  const instance = await WebAssembly.instantiate(await compiled, { env: { memory } });
  return { x: instance.exports, memory, next: (instance.exports.heap() + 15) & ~15 };
}

// A trained network in memory, and the layers it is made of.
async function open(name) {
  const c = await engine(), raw = await load(name), at = {}, size = {}, x = c.x;
  const room = n => { const p = c.next; c.next = (p + n * 4 + 15) & ~15; if (c.next > c.memory.buffer.byteLength) throw new Error('out of memory'); return p; };
  const f32 = (p, n) => new Float32Array(c.memory.buffer, p, n);
  for (const [k, v] of Object.entries(raw)) if (k !== 'size') { at[k] = room(v.length); size[k] = v.length; f32(at[k], v.length).set(v); }
  const from = c.next;

  // A convolution: lay out each pixel's window as one row, then multiply once.
  const conv = (p, w, h, C, k, wide = 3, step = 1, relu = 1) => {
    const D = size[k + '.b'], n = (w / step) * (h / step), out = room(n * D), keep = c.next;
    let rows = p;
    if (wide > 1) { rows = room(n * wide * wide * C); x.windows(p, rows, w, h, C, wide, step); }
    x.mul(rows, at[k + '.w'], at[k + '.b'], out, n, wide * wide * C, D, relu);
    c.next = keep;
    return out;
  };
  // Look around in each channel, mix the channels, and add that to what was there.
  const block = (p, w, h, C, k) => {
    const seen = room(w * h * C);
    x.depth(p, at[k + '.see.w'], at[k + '.see.b'], seen, w, h, C);
    const out = conv(conv(seen, w, h, C, k + '.mix', 1), w, h, 3 * C, k + '.out', 1, 1, 0);
    x.add(out, p, w * h * C);
    return out;
  };
  const twice = (p, w, h, C) => { // each pixel becomes four
    const out = room(4 * w * h * C), a = f32(p, w * h * C), b = f32(out, 4 * w * h * C);
    for (let r = 0; r < 2 * h; r++) for (let q = 0; q < 2 * w; q++) { const s = ((r >> 1) * w + (q >> 1)) * C; b.set(a.subarray(s, s + C), (r * 2 * w + q) * C); }
    return out;
  };
  const put = picture => { c.next = from; const p = room(picture.length); f32(p, picture.length).set(picture); return p; };
  return { x, at, size, room, f32, conv, block, twice, put, learned: raw.size, attend: (p, k, N, C) => attend(x, f32, room, at, p, k, N, C) };
}

// Finds things in a picture of 320 x 256.
export async function finder(name) {
  const n = await open(name), { x, at, f32, conv, block, twice, attend } = n, kinds = n.size['where2.b'];
  function look(picture) {
    const a = conv(n.put(picture), 320, 256, 3, 'a', 3, 2);
    let b = conv(a, 160, 128, 16, 'b', 3, 2); b = block(b, 80, 64, 32, 'b1'); b = block(b, 80, 64, 32, 'b2');
    let c = conv(b, 80, 64, 32, 'c', 3, 2); c = block(c, 40, 32, 64, 'c1'); c = block(c, 40, 32, 64, 'c2');
    let d = conv(c, 40, 32, 64, 'd', 3, 2); d = block(d, 20, 16, 128, 'd1');
    // The transformer: every one of the 320 patches looks at all the others.
    x.add(d, at.pos, 320 * 128);
    let seen;
    for (const k of ['att0', 'att1', 'att2']) seen = attend(d, k, 320, 128);
    // Back up to full detail, adding what was seen on the way down.
    const u = twice(conv(d, 20, 16, 128, 'up1', 1, 1, 0), 20, 16, 64); x.add(u, c, 1280 * 64);
    const v = twice(conv(block(u, 40, 32, 64, 'm1'), 40, 32, 64, 'up2', 1, 1, 0), 40, 32, 32); x.add(v, b, 5120 * 32);
    const m = block(v, 80, 64, 32, 'm2');
    const where = conv(conv(m, 80, 64, 32, 'where1'), 80, 64, 48, 'where2', 1, 1, 0);
    const shape = conv(conv(m, 80, 64, 32, 'shape1'), 80, 64, 48, 'shape2', 1, 1, 0);
    return { where: f32(where, 5120 * kinds).slice(), shape: f32(shape, 5120 * 6).slice(), edges: f32(a, 160 * 128 * 16).slice(), seen };
  }
  return { look, kinds, size: n.learned };
}

// Turns a face of 112 x 112 into a direction in 256 dimensions.
export async function namer(name) {
  const n = await open(name), { x, at, f32, conv, block, attend } = n;
  function look(picture) {
    const a = conv(n.put(picture), 112, 112, 3, 'a', 3, 2);
    let b = conv(a, 56, 56, 32, 'b', 3, 2); b = block(b, 28, 28, 64, 'b1'); b = block(b, 28, 28, 64, 'b2');
    let c = conv(b, 28, 28, 64, 'c', 3, 2); c = block(c, 14, 14, 128, 'c1'); c = block(c, 14, 14, 128, 'c2'); c = block(c, 14, 14, 128, 'c3');
    let d = conv(c, 14, 14, 128, 'd', 3, 2); d = block(d, 7, 7, 192, 'd1'); d = block(d, 7, 7, 192, 'd2');
    x.add(d, at.pos, 49 * 192);
    let seen;
    for (const k of ['att0', 'att1']) seen = attend(d, k, 49, 192);
    const s = conv(d, 7, 7, 192, 'squeeze', 1, 1, 0), out = n.room(256);
    x.mul(s, at['out.w'], at['out.b'], out, 1, 49 * 32, 256, 0);
    return { list: f32(out, 256).slice(), edges: f32(a, 56 * 56 * 32).slice(), seen };
  }
  return { look, size: n.learned };
}

// Attention: every patch of the picture asks all the others a question,
// and take most from the ones whose answer fits.
export function attend(x, f32, room, at, p, k, N, C, heads = 4) {
  const norm = (from, w, b) => {
    const out = room(N * C), i = f32(from, N * C), o = f32(out, N * C), g = f32(w, C), s = f32(b, C);
    for (let n = 0; n < N; n++) {
      let m = 0, v = 0; const r = n * C;
      for (let c = 0; c < C; c++) m += i[r + c]; m /= C;
      for (let c = 0; c < C; c++) v += (i[r + c] - m) ** 2; v = 1 / Math.sqrt(v / C + 1e-5);
      for (let c = 0; c < C; c++) o[r + c] = (i[r + c] - m) * v * g[c] + s[c];
    }
    return out;
  };
  const D = C / heads, qkv = room(N * 3 * C), all = room(N * C), mean = new Float32Array(N * N);
  x.mul(norm(p, at[k + '.n1.w'], at[k + '.n1.b']), at[k + '.qkv.w'], at[k + '.qkv.b'], qkv, N, C, 3 * C, 0);
  const q = room(N * D), key = room(D * N), v = room(N * D), w = room(N * N), o = room(N * D);
  for (let h = 0; h < heads; h++) {
    const s = f32(qkv, N * 3 * C), Q = f32(q, N * D), K = f32(key, N * D), V = f32(v, N * D), S = f32(w, N * N), O = f32(o, N * D), A = f32(all, N * C);
    for (let n = 0; n < N; n++) for (let d = 0; d < D; d++) {
      const r = n * 3 * C + h * D + d;
      Q[n * D + d] = s[r] / Math.sqrt(D); K[d * N + n] = s[r + C]; V[n * D + d] = s[r + 2 * C];
    }
    x.mul(q, key, 0, w, N, D, N, 0); // how well each question fits each key
    for (let n = 0; n < N; n++) {
      let top = -1e9, sum = 0; const r = n * N;
      for (let j = 0; j < N; j++) if (S[r + j] > top) top = S[r + j];
      for (let j = 0; j < N; j++) sum += S[r + j] = Math.exp(S[r + j] - top);
      for (let j = 0; j < N; j++) mean[r + j] += (S[r + j] /= sum) / heads;
    }
    x.mul(w, v, 0, o, N, N, D, 0);
    for (let n = 0; n < N; n++) for (let d = 0; d < D; d++) A[n * C + h * D + d] = O[n * D + d];
  }
  const out = room(N * C); x.mul(all, at[k + '.out.w'], at[k + '.out.b'], out, N, C, C, 0); x.add(p, out, N * C);
  const up = room(N * 2 * C); x.mul(norm(p, at[k + '.n2.w'], at[k + '.n2.b']), at[k + '.up.w'], at[k + '.up.b'], up, N, C, 2 * C, 1);
  x.mul(up, at[k + '.down.w'], at[k + '.down.b'], out, N, 2 * C, C, 0); x.add(p, out, N * C);
  return mean;
}

// The heads' numbers to a list of things. A thing sits where its score beats all neighbors.
export function things({ where, shape }, sure = 0.3, unit = 16) {
  const K = where.length / 5120, found = [];
  for (let y = 0; y < 64; y++) for (let x = 0; x < 80; x++) for (let k = 0; k < K; k++) {
    const i = y * 80 + x, v = where[i * K + k], p = 1 / (1 + Math.exp(-v));
    if (p < sure) continue;
    let top = true;
    for (let r = Math.max(0, y - 2); top && r <= Math.min(63, y + 2); r++) for (let c = Math.max(0, x - 2); c <= Math.min(79, x + 2); c++)
      for (let j = 0; j < K; j++) if (where[(r * 80 + c) * K + j] > v) { top = false; break; }
    if (!top) continue;
    const [dx, dy, w, h, mx, my] = shape.subarray(i * 6, i * 6 + 6);
    found.push({ kind: k, p, x: (x + dx) * 4, y: (y + dy) * 4, w: Math.exp(w) * unit, h: Math.exp(h) * unit, was: [(x + dx) * 4 + mx * 16, (y + dy) * 4 + my * 16] });
  }
  return found.sort((a, b) => b.p - a.p);
}
