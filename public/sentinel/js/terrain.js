// Real elevation data: a 23.3 km square of the Northern California coast,
// 512 x 512 samples (about 45 m apart), from public terrain tiles.
// The county, its names and everything on it are fictional.

export const SIZE = 23.3;          // km across
export const N = 512;              // samples per side
export const G = 256;              // analysis grid (fire, coverage) per side
export const CELL = SIZE / G;      // km per analysis cell
export let H = null;               // Float32Array, metres

export async function loadTerrain() {
  const res = await fetch(new URL('../data/elev.bin', import.meta.url));
  const raw = new Int16Array(await res.arrayBuffer());
  H = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) H[i] = raw[i] / 10;
  buildGrid();
  return H;
}

// Height in metres at world position (km). Bilinear.
export function hAt(x, y) {
  const fx = (x / SIZE + 0.5) * (N - 1), fy = (0.5 - y / SIZE) * (N - 1);
  const x0 = Math.max(0, Math.min(N - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(N - 2, Math.floor(fy)));
  const kx = Math.max(0, Math.min(1, fx - x0)), ky = Math.max(0, Math.min(1, fy - y0));
  const i = y0 * N + x0;
  const a = H[i], b = H[i + 1], c = H[i + N], d = H[i + N + 1];
  return (a * (1 - kx) + b * kx) * (1 - ky) + (c * (1 - kx) + d * kx) * ky;
}
export const isWater = (x, y) => hAt(x, y) < 1.5;

// Analysis grid: cell (i, j) -> world centre.
export const cellX = i => (i + 0.5) * CELL - SIZE / 2;
export const cellY = j => SIZE / 2 - (j + 0.5) * CELL;
export const toCell = (x, y) => [Math.floor((x + SIZE / 2) / CELL), Math.floor((SIZE / 2 - y) / CELL)];
export let GH = null; // analysis-grid heights

function buildGrid() {
  GH = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) GH[j * G + i] = hAt(cellX(i), cellY(j));
}

// Line of sight between two points, each with a height above ground (m).
// Returns true when the straight line clears the terrain everywhere.
export function los(ax, ay, aAgl, bx, by, bAgl, step = 0.06) {
  const ha = hAt(ax, ay) + aAgl, hb = hAt(bx, by) + bAgl;
  const d = Math.hypot(bx - ax, by - ay);
  const n = Math.max(2, Math.ceil(d / step));
  for (let s = 1; s < n; s++) {
    const k = s / n;
    // Earth curvature drop (m) over k*d km from the observer, 4/3 refraction model.
    const dk = k * d, curv = dk * (d - dk) / 17;
    const line = ha + (hb - ha) * k - curv;
    if (hAt(ax + (bx - ax) * k, ay + (by - ay) * k) > line) return false;
  }
  return true;
}

// For a worker thread: it gets the analysis grid instead of fetching the full map.
export function setGrid(gh) { GH = gh; }
