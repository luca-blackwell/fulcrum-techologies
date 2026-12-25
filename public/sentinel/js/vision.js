// Real footage, and the networks that watch it. Pictures wait in line for the
// background thread, and every answer is kept, so each picture is read once.
import { things } from './eye.js';

export const KINDS = ['drone', 'bird', 'plane', 'helicopter'];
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
function sheet(name, w, h, across, count) {
  const img = new Image(), s = { img, w, h, count, ready: false };
  s.spot = i => [(i % across) * w, Math.floor(i / across) * h];
  s.loaded = new Promise(done => { img.onload = () => { s.ready = true; done(s); }; img.onerror = done; });
  img.src = new URL(`../data/${name}.webp`, import.meta.url).href;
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
    const gray = i => { const d = C.sheet.pixels(i), a = new Float32Array(320 * 256); for (let k = 0; k < a.length; k++) a[k] = d[k * 4] / 255; return a; };
    let a = gray(0), b = gray(1);
    for (let i = 2; i < count; i++) {
      const c = gray(i), three = new Float32Array(320 * 256 * 3);
      for (let k = 0; k < a.length; k++) { three[3 * k] = a[k]; three[3 * k + 1] = b[k]; three[3 * k + 2] = c[k]; }
      const r = await ask('eye', three);
      C.seen[i] = { list: things(r, 0.3), attention: r.seen, edges: i === count - 1 || i === 12 ? r.edges : null };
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
