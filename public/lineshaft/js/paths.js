// Walking and driving routes on the factory floor: a one-metre grid with the
// machines blocked out, shortest path by breadth-first search, corners rounded.
import { MACHINES } from './data.js';

const X0 = -34, Z0 = -19, W = 69, H = 38;
const blocked = new Uint8Array(W * H);
for (const m of MACHINES) for (let x = -2; x <= 2; x++) for (let z = -1; z <= 1; z++) blocked[cell(m.x + x, m.z + z)] = 1;
function cell(x, z) { return Math.max(0, Math.min(H - 1, Math.round(z - Z0))) * W + Math.max(0, Math.min(W - 1, Math.round(x - X0))); }
const cache = new Map();

export function route(a, b) {
  const s = cell(a.x, a.z), e = cell(b.x, b.z), key = s * 10000 + e;
  let p = cache.get(key);
  if (!p) { p = smooth(bfs(s, e)); cache.set(key, p); }
  return p;
}
function bfs(s, e) {
  const prev = new Int32Array(W * H).fill(-1), q = [s]; prev[s] = s;
  for (let h = 0; h < q.length; h++) {
    const c = q[h]; if (c === e) break;
    const x = c % W, z = (c / W) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, nz = z + dz, k = nz * W + nx;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H || prev[k] >= 0 || (blocked[k] && k !== e)) continue;
      if (dx && dz && (blocked[z * W + nx] || blocked[nz * W + x])) continue;
      prev[k] = c; q.push(k);
    }
  }
  const out = [];
  if (prev[e] < 0) return [s, e].map(pt);
  for (let c = e; ; c = prev[c]) { out.push(c); if (c === prev[c]) break; }
  return out.reverse().map(pt);
}
const pt = (c) => ({ x: (c % W) + X0, z: ((c / W) | 0) + Z0 });
function smooth(p) {
  for (let k = 0; k < 2 && p.length > 2; k++) {
    const o = [p[0]];
    for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; o.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 }); }
    o.push(p.at(-1)); p = o;
  }
  let d = 0; p[0].d = 0;
  for (let i = 1; i < p.length; i++) p[i].d = d += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
  return p;
}
// Point a fraction f along a route, eased at both ends, with its heading.
export function along(p, f, out) {
  const e = f < 0 ? 0 : f > 1 ? 1 : f * f * (3 - 2 * f), want = e * (p.at(-1).d || 0);
  let i = 1; while (i < p.length - 1 && p[i].d < want) i++;
  const a = p[i - 1] || p[0], b = p[i] || p[0], k = b.d > a.d ? (want - a.d) / (b.d - a.d) : 0;
  out.x = a.x + (b.x - a.x) * k; out.z = a.z + (b.z - a.z) * k; out.a = Math.atan2(b.x - a.x, b.z - a.z);
  return out;
}
