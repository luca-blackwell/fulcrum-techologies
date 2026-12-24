// The small neural networks Corva runs on the visitor's own device. No server
// and no AI service is called. Weights are stored as 8-bit whole numbers in
// base64, one scale per layer, and turned back into floats when first used.
//
// The same file runs in the browser, in the tests and in tools/corva-models,
// so a network sees exactly the same input in training and in use.

const B64 = (s) => (globalThis.Buffer ? new Int8Array(globalThis.Buffer.from(s, 'base64')) : Int8Array.from(atob(s), (c) => (c.charCodeAt(0) << 24) >> 24));
export function unpack({ shape, scale, data }) {
  const q = B64(data), w = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) w[i] = q[i] * scale;
  return Object.assign(w, { shape });
}

export const relu = (v) => { for (let i = 0; i < v.length; i++) if (v[i] < 0) v[i] = 0; return v; };
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export function softmax(v, temp = 1) {
  const m = Math.max(...v), e = Array.from(v, (x) => Math.exp((x - m) / temp)), s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}
// w is [inputs, outputs], stored row by row.
export function dense(x, w, b) {
  const [n, m] = w.shape, out = new Float32Array(m);
  for (let i = 0; i < n; i++) if (x[i]) for (let j = 0; j < m; j++) out[j] += x[i] * w[i * m + j];
  if (b) for (let j = 0; j < m; j++) out[j] += b[j];
  return out;
}

// ---------- text ----------
// Words, pairs of words and groups of 3 to 5 letters are hashed into a fixed
// number of buckets. The letter groups are what let it read past typing errors.
export const BUCKETS = 2048;
const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const SHORT = [[/\bi'?m\b/g, 'i am'], [/\bcan'?t\b/g, 'can not'], [/\bwon'?t\b/g, 'will not'], [/n't\b/g, ' not'], [/'s\b/g, ' s'], [/'re\b/g, ' are'], [/'ll\b/g, ' will'], [/'ve\b/g, ' have'], [/'d\b/g, ' would'], [/\bu\b/g, 'you'], [/\bpls\b|\bplz\b/g, 'please'], [/\btmrw\b|\btmr\b/g, 'tomorrow']];
export function normal(text) {
  let s = String(text).toLowerCase().replace(/[’‘]/g, "'");
  for (const [a, b] of SHORT) s = s.replace(a, b);
  return s.replace(/\$?\d[\d,.:]*/g, ' 0 ').replace(/[^a-z0 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
export function features(text) {
  const words = normal(text).split(' ').filter(Boolean), out = [];
  const add = (s) => out.push(fnv(s) % BUCKETS);
  words.forEach((w, i) => {
    add('w' + w); add('w' + w);
    if (i) add('b' + words[i - 1] + ' ' + w);
    const p = `<${w}>`;
    for (let n = 3; n <= 5; n++) for (let k = 0; k + n <= p.length; k++) add('c' + p.slice(k, k + n));
  });
  return out;
}

// Reads one sentence and says what the person wants. The buckets that appear
// are averaged into one vector, then two layers give a score for each meaning.
export function makeReader(W) {
  const E = unpack(W.emb), H = unpack(W.h), HB = unpack(W.hb), O = unpack(W.o), OB = unpack(W.ob), dim = E.shape[1];
  const run = (f) => {
    const v = new Float32Array(dim);
    for (const i of f) for (let d = 0; d < dim; d++) v[d] += E[i * dim + d];
    const k = 1 / Math.sqrt(Math.max(1, f.length));
    for (let d = 0; d < dim; d++) v[d] *= k;
    return softmax(dense(relu(dense(v, H, HB)), O, OB), W.temp);
  };
  return (text) => {
    const p = run(features(text));
    return W.labels.map((k, i) => ({ k, p: p[i] })).sort((a, b) => b.p - a.p);
  };
}

// ---------- search ----------
// BM25, the ranking most search engines start from: rare words count more,
// repeats count less each time, and long texts get no free advantage.
const STOP = new Set('a an and are as at be but by can do does for from had has have how i if in is it its me my of on or our so that the their them there they this to up us was we what when where which who will with would you your'.split(' '));
const stem = (w) => w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, (m, _, i) => (i > 2 ? '' : m));
export const terms = (s) => normal(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
export function makeSearch(docs, k1 = 1.4, b = 0.6) {
  const D = docs.map((d) => { const t = terms(`${d.title} ${d.title} ${d.tags || ''} ${d.tags || ''} ${d.text}`), tf = {}; t.forEach((w) => (tf[w] = (tf[w] || 0) + 1)); return { d, tf, n: t.length }; });
  const avg = D.reduce((s, x) => s + x.n, 0) / D.length, df = {};
  D.forEach((x) => Object.keys(x.tf).forEach((w) => (df[w] = (df[w] || 0) + 1)));
  const idf = (w) => Math.log(1 + (D.length - (df[w] || 0) + 0.5) / ((df[w] || 0) + 0.5));
  return (q, n = 3, keep = () => true) => {
    const qt = [...new Set(terms(q))];
    return D.filter((x) => keep(x.d)).map((x) => {
      let score = 0; const hit = [];
      for (const w of qt) if (x.tf[w]) { score += idf(w) * (x.tf[w] * (k1 + 1)) / (x.tf[w] + k1 * (1 - b + b * x.n / avg)); hit.push(w); }
      return { doc: x.d, score, hit };
    }).filter((x) => x.score > 0).sort((a, c) => c.score - a.score).slice(0, n);
  };
}

// ---------- pictures ----------
// One convolution, stride 2. x is height x width x channels.
function conv(x, h, w, c, K, B) {
  const [k, , , m] = K.shape, p = k >> 1, H = Math.ceil(h / 2), W = Math.ceil(w / 2), out = new Float32Array(H * W * m);
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
    const o = (i * W + j) * m;
    for (let a = 0; a < k; a++) {
      const y = i * 2 + a - p; if (y < 0 || y >= h) continue;
      for (let b = 0; b < k; b++) {
        const z = j * 2 + b - p; if (z < 0 || z >= w) continue;
        for (let d = 0; d < c; d++) { const v = x[(y * w + z) * c + d]; if (v) { const q = ((a * k + b) * c + d) * m; for (let f = 0; f < m; f++) out[o + f] += v * K[q + f]; } }
      }
    }
    for (let f = 0; f < m; f++) out[o + f] = Math.max(0, out[o + f] + B[f]);
  }
  return [out, H, W, m];
}
// Three convolutions, then the average and the strongest answer of each
// filter, then one layer. `map` says how much each area argued for the winner.
export function makeEye(W) {
  const L = W.conv.map((l) => [unpack(l.w), unpack(l.b)]), O = unpack(W.o), OB = unpack(W.ob);
  return (px, [h, w]) => {
    let s = [px, h, w, 3];
    for (const [K, B] of L) s = conv(...s, K, B);
    const [x, H, Q, m] = s, f = new Float32Array(m * 2);
    for (let i = 0; i < x.length; i++) { f[i % m] += x[i] / (H * Q); f[m + (i % m)] = Math.max(f[m + (i % m)], x[i]); }
    const p = softmax(dense(f, O, OB), W.temp), best = p.indexOf(Math.max(...p)), n = O.shape[1];
    const map = Array.from({ length: H * Q }, (_, i) => { let v = 0; for (let k = 0; k < m; k++) { const a = x[i * m + k]; v += a * O[k * n + best] / (H * Q) + (a === f[m + k] && a > 0 ? a * O[(m + k) * n + best] : 0); } return Math.max(0, v); });
    const top = Math.max(...map) || 1;
    return { rank: W.labels.map((k, i) => ({ k, p: p[i] })).sort((a, b) => b.p - a.p), map: map.map((v) => v / top), mapSize: [H, Q] };
  };
}
