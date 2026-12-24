// The street network of Austin, and the fastest way through it.
// roads.gz holds 21,000 junctions and 30,000 stretches of real street (Overture
// Maps, OpenStreetMap). Everything is in metres from the middle of the map.
// Pure, so the page, the tests and the tools run the same code.

export const LON = -97.7575, LAT = 30.305;
const KX = 111320 * Math.cos((LAT * Math.PI) / 180), KY = 110860;
export const xy = (lon, lat) => [(lon - LON) * KX, (lat - LAT) * KY];
export const lonlat = (x, y) => [LON + x / KX, LAT + y / KY];

export async function unzip(buf) { return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }

// How much of the speed limit a van really gets, by kind of road, and the
// seconds lost at each junction (lights, stop signs, turning).
const FLOW = [0.94, 0.82, 0.66, 0.64, 0.64, 0.66, 0.68, 0.7], WAIT = [0, 3, 6, 6, 5, 4, 3, 3];
export const CLASS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'];

export function parse(buf) {
  const v = new DataView(buf), N = v.getUint32(4, true), M = v.getUint32(8, true), G = v.getUint32(12, true), L = v.getUint32(16, true); let o = 20;
  const cut = (T, n) => { const a = new T(buf.slice(o, o + n * T.BYTES_PER_ELEMENT)); o += n * T.BYTES_PER_ELEMENT; return a; };
  const px = cut(Int16Array, N), py = cut(Int16Array, N), a = cut(Uint32Array, M), b = cut(Uint32Array, M), name = cut(Uint16Array, M), len = cut(Uint16Array, M), mid = cut(Uint16Array, M), geo = cut(Int16Array, G * 2), flag = cut(Uint8Array, M), mph = cut(Uint8Array, M);
  const names = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o, L)));
  const at = new Uint32Array(M + 1); for (let i = 0; i < M; i++) at[i + 1] = at[i] + mid[i];
  const X = Float32Array.from(px, (n) => n / 2), Y = Float32Array.from(py, (n) => n / 2);
  const shape = (e) => { const p = [[X[a[e]], Y[a[e]]]]; let x = px[a[e]], y = py[a[e]]; for (let i = at[e]; i < at[e + 1]; i++) { x += geo[i * 2]; y += geo[i * 2 + 1]; p.push([x / 2, y / 2]); } p.push([X[b[e]], Y[b[e]]]); return p; };
  const sec = new Float32Array(M), deg = new Uint16Array(N + 1);
  for (let e = 0; e < M; e++) { const c = flag[e] & 7; sec[e] = len[e] / (mph[e] * 0.44704 * FLOW[c]) + WAIT[c]; deg[a[e]]++; if (!(flag[e] & 32)) deg[b[e]]++; }
  // Every direction a van may drive, grouped by the junction it leaves from.
  const first = new Uint32Array(N + 1); for (let i = 0; i < N; i++) first[i + 1] = first[i] + deg[i];
  const next = first.slice(), arc = new Uint32Array(first[N]);
  for (let e = 0; e < M; e++) { arc[next[a[e]]++] = e * 2; if (!(flag[e] & 32)) arc[next[b[e]]++] = e * 2 + 1; }
  return { N, M, X, Y, a, b, name, names, len, flag, mph, sec, first, arc, shape, cls: (e) => flag[e] & 7, link: (e) => !!(flag[e] & 16) };
}

/** Nearest junction. Big roads only on request, so nobody is parked on the highway. */
export function snap(g, x, y, ok = (c) => c > 1) {
  let best = -1, d = Infinity; const seen = g.local || (g.local = (() => { const s = new Uint8Array(g.N); for (let e = 0; e < g.M; e++) if (g.cls(e) > 1 && !g.link(e)) s[g.a[e]] = s[g.b[e]] = 1; return s; })());
  for (let i = 0; i < g.N; i++) { if (ok && !seen[i]) continue; const q = (g.X[i] - x) ** 2 + (g.Y[i] - y) ** 2; if (q < d) { d = q; best = i; } }
  return best;
}

/**
 * Dijkstra from one or more junctions. `slow` is a Map from stretch to how many
 * times longer it takes (Infinity is closed). Returns seconds to every junction
 * and the direction each one was reached by.
 */
export function reach(g, from, slow = null, stop = null) {
  const T = new Float64Array(g.N).fill(Infinity), by = new Int32Array(g.N).fill(-1), done = new Uint8Array(g.N), H = [], K = []; let left = stop ? new Set(stop).size : -1; const want = stop && new Set(stop);
  const push = (n, k) => { let i = H.length; H.push(n); K.push(k); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; H[i] = H[p]; K[i] = K[p]; i = p; } H[i] = n; K[i] = k; };
  const pop = () => { const n = H[0], x = H.pop(), k = K.pop(), L = H.length; if (L) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= L) break; if (c + 1 < L && K[c + 1] < K[c]) c++; if (K[c] >= k) break; H[i] = H[c]; K[i] = K[c]; i = c; } H[i] = x; K[i] = k; } return n; };
  for (const n of [].concat(from)) { T[n] = 0; push(n, 0); }
  while (H.length) {
    const n = pop(); if (done[n]) continue; done[n] = 1; if (want?.has(n) && !--left) break;
    for (let i = g.first[n]; i < g.first[n + 1]; i++) {
      const q = g.arc[i], e = q >> 1, m = q & 1 ? g.a[e] : g.b[e], t = T[n] + g.sec[e] * (slow?.get(e) ?? 1);
      if (t < T[m]) { T[m] = t; by[m] = q; push(m, t); }
    }
  }
  return { T, by };
}

/** The drive to `to`, as stretches in order. */
export function steps(g, r, to) { const out = []; let n = to; for (let i = 0; r.by[n] >= 0 && i < g.N; i++) { const q = r.by[n]; out.push(q); n = q & 1 ? g.b[q >> 1] : g.a[q >> 1]; } return out.reverse(); }

/** The same drive as a line: points, and the second each one is passed. */
export function line(g, arcs, slow = null) {
  const p = [], t = []; let s = 0, m = 0;
  for (const q of arcs) {
    const e = q >> 1, sh = g.shape(e); if (q & 1) sh.reverse();
    const T = g.sec[e] * (slow?.get(e) ?? 1), run = [0]; for (let i = 1; i < sh.length; i++) run.push(run[i - 1] + Math.hypot(sh[i][0] - sh[i - 1][0], sh[i][1] - sh[i - 1][1]));
    const L = run.at(-1) || 1; sh.forEach((c, i) => { if (i || !p.length) { p.push(c); t.push(s + (T * run[i]) / L); } }); s += T; m += g.len[e];
  }
  return { p, t, sec: s, m };
}
export const milesOf = (m) => m / 1609.344;

/** Stretches of one street, optionally inside a box of [lon, lat] corners. */
export function street(g, names, box) {
  const out = [], [x0, y0] = xy(box[0], box[1]), [x1, y1] = xy(box[2], box[3]);
  for (let e = 0; e < g.M; e++) if (names.includes(g.names[g.name[e]])) { const x = (g.X[g.a[e]] + g.X[g.b[e]]) / 2, y = (g.Y[g.a[e]] + g.Y[g.b[e]]) / 2; if (x > x0 && x < x1 && y > y0 && y < y1) out.push(e); }
  return out;
}
