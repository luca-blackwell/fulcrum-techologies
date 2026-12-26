// Real footage, and the networks that watch it. Pictures wait in line for the
// background thread, and every answer is kept, so each picture is read once.
import { things } from './eye.js';

export const KINDS = ['drone', 'bird', 'plane', 'helicopter'];
// How many numbers each network learned.
export const SIZES = { eye: 777354, smoke: 777207, who: 2139232 };
// The networks read the same pictures every time, so the film uses the answers they gave
// once (data/answers.json, written by tools/sentinel-models/answers.mjs). A phone would get
// warm and slow otherwise. The page How it works sets `live`, and they really run there.
export const mode = { live: false };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const saved = (() => { let P; return () => (P ||= fetch(new URL('../data/answers.json', import.meta.url)).then(r => r.json())); })();
let worker, next = 0;
const waiting = new Map();
function ask(net, picture, face = false) {
  if (!worker) {
    worker = new Worker(new URL('./vision-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { const [yes, no] = waiting.get(data.id); waiting.delete(data.id); if (data.error) no(new Error(data.error)); else yes(data); };
  }
  return new Promise((yes, no) => { waiting.set(++next, [yes, no]); worker.postMessage({ id: next, net, picture, face }, [picture.buffer]); });
}

// Many small pictures in one file, side by side.
export function sheet(name, w, h, across, count) {
  const img = new Image(), s = { img, w, h, count, ready: false };
  s.spot = i => [(i % across) * w, Math.floor(i / across) * h];
  s.loaded = new Promise(done => { img.onload = () => { s.ready = true; done(s); }; img.onerror = done; });
  img.decoding = 'async'; img.src = new URL(`../data/${name}.webp`, import.meta.url).href;
  s.draw = (g, i, x, y, W = w, H = h) => s.ready && g.drawImage(img, ...s.spot(i), w, h, x, y, W, H);
  s.pixels = i => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, ...s.spot(i), w, h, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  };
  return s;
}

// ---------- the thermal camera ----------
// A clip the network has never seen in training. It reads three pictures at a
// time: now, a tenth of a second ago, and a fifth of a second ago.
export function clip(name, count) {
  const C = { sheet: sheet(name, 320, 256, 8, count), count, seen: [], ms: 0, size: 0 };
  C.start = async () => {
    if (C.begun) return; C.begun = true;
    await C.sheet.loaded; if (!C.sheet.ready) return;
    if (!mode.live) { C.seen = (await saved()).heat.map(s => s && { list: s.list, row: s.row && bytes(s.row) }); C.done = true; return; }
    const gray = i => { const d = C.sheet.pixels(i), a = new Float32Array(320 * 256); for (let k = 0; k < a.length; k++) a[k] = d[k * 4] / 255; return a; };
    let a = gray(0), b = gray(1);
    for (let i = 2; i < count; i++) {
      const c = gray(i), three = new Float32Array(320 * 256 * 3);
      for (let k = 0; k < a.length; k++) { three[3 * k] = a[k]; three[3 * k + 1] = b[k]; three[3 * k + 2] = c[k]; }
      const r = await ask('eye', three);
      const list = things(r, 0.3), d = list[0], from = d && Math.min(15, d.y / 16 | 0) * 20 + Math.min(19, d.x / 16 | 0);
      C.seen[i] = { list, row: d && r.seen.slice(from * 320, from * 320 + 320) }; // where it looked for the first thing it found
      C.ms = r.ms; C.size = r.size; a = b; b = c;
    }
    link(C.seen); C.done = true;
  };
  return C;
}

// Joins the pictures into tracks. Each thing says where it was two pictures
// ago; whatever stood closest to that point gets the same number.
export function link(seen) {
  let names = 0;
  for (let i = 2; i < seen.length; i++) {
    const before = seen[i - 2]?.list || [], pairs = [];
    seen[i].list.forEach((now, n) => before.forEach((old, o) => {
      const off = Math.hypot(now.was[0] - old.x, now.was[1] - old.y);
      if (off < 14) pairs.push([off, n, o]);
    }));
    const used = new Set();
    for (const [off, n, o] of pairs.sort((a, b) => a[0] - b[0])) {
      const now = seen[i].list[n];
      if (now.id || used.has(o)) continue;
      now.id = before[o].id ||= ++names; now.off = off; used.add(o);
    }
  }
  return names;
}

// ---------- the camera on the ridge ----------
// Young smoke is tiny, so the picture is read at full detail in 15 pieces that overlap.
export const PIECES = [0, 232, 464].flatMap(y => [0, 240, 480, 720, 960].map(x => [x, y]));
// Color order is blue, green, red, as in the training pictures.
const colors = d => { const n = d.length / 4, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) a[3 * k + c] = d[4 * k + 2 - c] / 255; return a; };
export function tower(name, count) {
  const T = { sheet: sheet(name, 1280, 720, 1, count), count, seen: [], ms: 0, size: 0, piece: 0 };
  T.start = async () => {
    if (T.begun) return; T.begun = true;
    await T.sheet.loaded; if (!T.sheet.ready) return;
    if (!mode.live) { T.seen = (await saved()).ridge; T.done = true; return; }
    for (let i = 0; i < count; i++) {
      const all = colors(T.sheet.pixels(i)), found = []; let ms = 0;
      for (const [k, [x, y]] of PIECES.entries()) {
        T.piece = k;
        const part = new Float32Array(320 * 256 * 3);
        for (let r = 0; r < 256; r++) part.set(all.subarray(((y + r) * 1280 + x) * 3, ((y + r) * 1280 + x + 320) * 3), r * 960);
        const r = await ask('smoke', part); ms += r.ms; T.size = r.size;
        found.push(...things(r, 0.05, 32).map(t => ({ ...t, x: t.x + x, y: t.y + y, piece: k })));
      }
      T.seen[i] = once(found); T.ms = ms;
    }
    T.done = true;
  };
  return T;
}
// Pieces overlap, so the same smoke can be found twice. The surest one stays.
const once = list => list.sort((a, b) => b.p - a.p).filter((t, i, L) => !L.slice(0, i).some(o => Math.abs(o.x - t.x) < 30 && Math.abs(o.y - t.y) < 30));

// ---------- faces ----------
// Two pictures of one person give lists that point the same way.
export const alike = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const unit = a => { const n = Math.hypot(...a); return Array.from(a, v => v / n); };
export function faces(name, staff, need) {
  const F = { sheet: sheet(name, 112, 112, 6, staff.length * 5 + 2), staff, need, ms: 0, size: 0 };
  // The picture and its mirror image, added up: a little more certain than one.
  const embed = async i => {
    const p = colors(F.sheet.pixels(i)), m = new Float32Array(p.length);
    for (let y = 0; y < 112; y++) for (let x = 0; x < 112; x++) for (let c = 0; c < 3; c++) m[(y * 112 + x) * 3 + c] = p[(y * 112 + 111 - x) * 3 + c];
    const a = await ask('who', p, true), b = await ask('who', m, true);
    F.ms = a.ms; F.size = a.size;
    return { list: unit(a.list.map((v, k) => v + b.list[k])), edges: Array.from({ length: 8 }, (_, k) => Float32Array.from({ length: 56 * 56 }, (_, i) => a.edges[i * 32 + k * 4])), seen: a.seen.slice(24 * 49, 25 * 49) };
  };
  const check = e => {
    const scores = staff.map((p, k) => ({ ...p, k, score: alike(e.list, F.lists[k]) })).sort((a, b) => b.score - a.score);
    return { ...e, scores, best: scores[0], match: scores[0].score >= need };
  };
  F.start = async () => {
    if (F.begun) return; F.begun = true;
    await F.sheet.loaded; if (!F.sheet.ready) return;
    if (!mode.live) { const y = (await saved()).yard, scores = y.scores.map(([k, score]) => ({ ...staff[k], k, score })); F.yard = { list: y.list, edges: y.edges.map(bytes), seen: y.seen, scores, best: scores[0], match: scores[0].score >= need }; return; }
    const n = staff.length * 5;
    F.yard = null; F.lists = [];
    const yard = await embed(n);
    for (let k = 0; k < staff.length; k++) {
      let sum = new Array(256).fill(0);
      for (let i = 0; i < 5; i++) sum = (await embed(k * 5 + i)).list.map((v, j) => v + sum[j]);
      F.lists.push(unit(sum));
    }
    F.yard = check(yard); F.door = check(await embed(n + 1));
  };
  return F;
}
