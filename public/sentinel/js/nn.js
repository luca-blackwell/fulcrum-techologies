// The smallest engine that runs a trained neural network: load the numbers it
// learned, then multiply and add. Pictures are stored row by row, with all
// channels of a pixel next to each other.

// File: one line of JSON with the name and shape of each block, then 16-bit floats.
export async function load(name) {
  const buf = await (await fetch(new URL(`../data/${name}.bin`, import.meta.url))).arrayBuffer(), bytes = new Uint8Array(buf);
  const end = bytes.indexOf(10), net = { size: 0 };
  let at = end + 1;
  for (const [key, shape] of JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)))) {
    const n = shape.reduce((a, b) => a * b, 1), half = new Uint16Array(buf, at, n), v = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const h = half[i], e = (h >> 10) & 31, m = h & 1023;
      v[i] = (h >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * m / 1024);
    }
    net[key] = v; net.size += n; at += n * 2;
  }
  return net;
}

// A layer where every output looks at every input.
export function dense(x, w, b, relu = true) {
  const n = x.length, m = b.length, out = new Float32Array(m);
  for (let j = 0; j < m; j++) out[j] = b[j];
  for (let i = 0; i < n; i++) { const v = x[i]; if (v) for (let j = 0, k = i * m; j < m; j++) out[j] += v * w[k + j]; }
  if (relu) for (let j = 0; j < m; j++) if (out[j] < 0) out[j] = 0;
  return out;
}

// A 3 x 3 window slides over the picture. Each filter looks for one pattern.
export function conv(x, W, H, w, b, relu = true) {
  const D = b.length, C = x.length / (W * H), out = new Float32Array(W * H * D);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const o = (r * W + c) * D;
    for (let d = 0; d < D; d++) out[o + d] = b[d];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const y = r + i, z = c + j; if (y < 0 || z < 0 || y >= H || z >= W) continue;
      const p = (y * W + z) * C, q = ((i + 1) * 3 + j + 1) * C * D;
      for (let k = 0; k < C; k++) { const v = x[p + k]; if (v) for (let d = 0, s = q + k * D; d < D; d++) out[o + d] += v * w[s + d]; }
    }
    if (relu) for (let d = 0; d < D; d++) if (out[o + d] < 0) out[o + d] = 0;
  }
  return out;
}

// Keeps the strongest of each 2 x 2 block, so the picture gets half as big.
export function pool(x, W, H) {
  const D = x.length / (W * H), w = W >> 1, h = H >> 1, out = new Float32Array(w * h * D);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) for (let d = 0; d < D; d++) {
    const a = (2 * r * W + 2 * c) * D + d, b = a + W * D;
    out[(r * w + c) * D + d] = Math.max(x[a], x[a + D], x[b], x[b + D]);
  }
  return out;
}

// Scores -> shares that add up to 1.
export function shares(x) { const m = Math.max(...x), e = Array.from(x, v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); }
