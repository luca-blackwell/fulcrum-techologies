// The photo reader's network: a small MobileNetV3 that first learned to see from a
// million ordinary photos (ImageNet) and was then taught Corva's repairs. It runs on
// the visitor's own device in plain JavaScript. Weights are 8-bit whole numbers, one
// scale per filter, in photo.bin. Made by tools/corva-models/train_photo.py.

const ACT = { hs: (x) => (x <= -3 ? 0 : x >= 3 ? x : (x * (x + 3)) / 6), re: (x) => (x > 0 ? x : 0) };

// Pictures are kept one color (channel) after another: c planes of h x w.
function conv({ x, c, h, w }, L) {
  const { k, s, out, w: K, b: B } = L, p = k >> 1, H = Math.floor((h + 2 * p - k) / s) + 1, W = Math.floor((w + 2 * p - k) / s) + 1, y = new Float32Array(out * H * W);
  for (let o = 0; o < out; o++) {
    const at = o * H * W, from = L.each ? o : 0, to = L.each ? o + 1 : c;
    y.fill(B[o], at, at + H * W);
    for (let i = from; i < to; i++) {
      const q = (L.each ? o : o * c + i) * k * k, base = i * h * w;
      if (k === 1) { const v = K[q]; for (let n = 0; n < h * w; n++) y[at + n] += v * x[base + n]; continue; }
      for (let a = 0; a < k; a++) for (let d = 0; d < k; d++) {
        const v = K[q + a * k + d], x0 = Math.max(0, Math.ceil((p - d) / s)), x1 = Math.min(W - 1, Math.floor((w - 1 + p - d) / s));
        for (let r = 0; r < H; r++) { const u = r * s + a - p; if (u < 0 || u >= h) continue; const row = base + u * w + d - p, to2 = at + r * W; for (let n = x0; n <= x1; n++) y[to2 + n] += v * x[row + n * s]; }
      }
    }
  }
  const f = ACT[L.act]; if (f) for (let n = 0; n < y.length; n++) y[n] = f(y[n]);
  return { x: y, c: out, h: H, w: W };
}
const mean = ({ x, c, h, w }) => Float32Array.from({ length: c }, (_, i) => { let s = 0; for (let n = i * h * w; n < (i + 1) * h * w; n++) s += x[n]; return s / (h * w); });
// Turns each channel up or down, depending on what is in the whole picture.
function squeeze(t, L) {
  const m = conv(conv({ x: mean(t), c: t.c, h: 1, w: 1 }, L.a), L.b).x, n = t.h * t.w;
  for (let i = 0; i < t.c; i++) { const g = Math.max(0, Math.min(1, m[i] / 6 + 0.5)); for (let j = i * n; j < (i + 1) * n; j++) t.x[j] *= g; }
  return t;
}

export function makeEye(buf) {
  const n = new DataView(buf).getUint32(0, true), M = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); let o = 4 + n;
  const floats = (k) => { const v = new Float32Array(buf.slice(o, o + k * 4)); o += k * 4; return v; };
  const load = (L) => { if (L.a) { load(L.a); load(L.b); return; } const size = L.n / L.out, sc = floats(L.out); L.b = floats(L.out); const q = new Int8Array(buf, o, L.n); o += L.n; L.w = Float32Array.from(q, (v, i) => v * sc[Math.floor(i / size)]); };
  for (const b of M.blocks) b.layers.forEach(load);
  load(M.head);
  /** px: red, green and blue planes from 0 to 1, M.size [height, width]. */
  const see = (px) => {
    const [h, w] = M.size, x = new Float32Array(px.length);
    for (let i = 0; i < x.length; i++) { const c = Math.floor(i / (h * w)); x[i] = (px[i] - M.mean[c]) / M.std[c]; }
    let t = { x, c: 3, h, w };
    for (const b of M.blocks) { const was = t; for (const L of b.layers) t = L.a ? squeeze(t, L) : conv(t, L); if (b.skip) for (let i = 0; i < t.x.length; i++) t.x[i] += was.x[i]; }
    // The last layer adds up what every area says, so each area's share is exact.
    const { c, h: H, w: W } = t, K = M.head.w, area = H * W, z = M.labels.map((_, k) => { let s = M.head.b[k]; for (let i = 0; i < c; i++) { let a = 0; for (let j = 0; j < area; j++) a += t.x[i * area + j]; s += (K[k * c + i] * a) / area; } return s; });
    const top = Math.max(...z), e = z.map((v) => Math.exp((v - top) / M.temp)), sum = e.reduce((a, b) => a + b), best = z.indexOf(top), other = (i) => { let s = 0; for (let k = 0; k < z.length; k++) s += K[k * c + i] / z.length; return s; };
    const map = new Array(area).fill(0); for (let i = 0; i < c; i++) { const v = K[best * c + i] - other(i); for (let j = 0; j < area; j++) map[j] += v * t.x[i * area + j]; }
    const hi = Math.max(...map, 1e-9);
    return { rank: M.labels.map((k, i) => ({ k, p: e[i] / sum })).sort((a, b) => b.p - a.p), map: map.map((v) => Math.max(0, v / hi)), mapSize: [H, W], z };
  };
  return Object.assign(see, { info: M });
}
