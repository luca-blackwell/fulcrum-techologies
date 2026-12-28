// The sales film: 34 seconds, put together on a canvas while Corva's voice tells
// the story. The photos and clips were made with AI (tools/corva-film), the map is
// a recording of Corva's own live map. Everything on top is worked out from the
// time alone, so it can be stopped, moved and drawn again exactly the same.

const W = 1280, H = 720, TAU = Math.PI * 2;
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;
const fill = (c, col, f) => { c.fillStyle = col; f(); c.fill(); }, box = (c, x, y, w, h, r = 0) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const text = (c, s, x, y, size, col, w = 600, al = 'left') => { c.fillStyle = col; c.font = `${w} ${size}px Inter,system-ui,sans-serif`; c.textAlign = al; c.fillText(s, x, y); };
const grad = (c, x0, y0, x1, y1, ...st) => { const g = c.createLinearGradient(x0, y0, x1, y1); st.forEach(([p, col]) => g.addColorStop(p, col)); return g; };
const shade = (c, x0, y0, x1, y1, ...st) => { c.fillStyle = grad(c, x0, y0, x1, y1, ...st); c.fillRect(0, 0, W, H); };

// ---------- photos and clips ----------
const at = (f) => new URL(`../../film/${f}`, import.meta.url).href, pics = {}, clips = {};
const load = (n) => { const im = new Image(); im.src = at(`${n}.webp`); pics[n] = im; return im.decode().catch(() => {}); };
/** Resolves when every photo is there. Clips load after that, and their photo stands in until they play. */
export const ready = () => (ready.p ||= Promise.all(['hotel', 'hall', 'cut', 'duct', 'map', 'before', 'after', 'roof', 'van'].map(load)));
const still = matchMedia('(prefers-reduced-motion:reduce)').matches || navigator.connection?.saveData;
function clip(n) {
  if (clips[n] || still) return clips[n]; const v = document.createElement('video'); Object.assign(v, { muted: true, playsInline: true, preload: 'auto', src: at(`${n}.mp4`) }); return (clips[n] = v);
}
// The frame of a clip at time t. While the film plays the clip plays along and is
// only moved when it has drifted; when the film stops asking, it stops too.
let photoOnly = false;
// The rain and the sparks loop without a jump, so they
// just play. The map is one take: when it is shorter than
// its scene (d seconds) it plays a little slower, so it never freezes.
const LOOPS = ['hotel', 'cut'];
function frame(n, t, d) {
  if (photoOnly) return pics[n];
  const v = clip(n); if (!v || v.readyState < 2) return pics[n];
  const D = v.duration || d, loop = (v.loop = LOOPS.includes(n)), rate = loop ? 1 : Math.min(1, D / d), go = Math.min(t * rate, D - 0.05); if (v.playbackRate !== rate) v.playbackRate = rate; if (!loop && Math.abs(v.currentTime - go) > 0.3 && !v.seeking) v.currentTime = go;
  clearTimeout(v.rest); v.rest = setTimeout(() => v.pause(), 160); if (v.paused && (loop || go < D - 0.1)) v.play().catch(() => {});
  return v.seeking && !v.seen ? pics[n] : ((v.seen = true), v);
}
/** Fills the picture with a photo or clip. z: zoom, x and y: the point that stays in place. */
function cover(c, im, z = 1, x = 0.5, y = 0.5, X = 0, Y = 0, w = W, h = H) {
  const iw = im?.videoWidth || im?.naturalWidth, ih = im?.videoHeight || im?.naturalHeight; if (!iw) { c.fillStyle = '#11151b'; c.fillRect(X, Y, w, h); return; }
  const k = Math.max(w / iw, h / ih) * z, dw = iw * k, dh = ih * k; c.imageSmoothingQuality = 'high'; c.drawImage(im, X - (dw - w) * x, Y - (dh - h) * y, dw, dh);
}
const glass = (c, x, y, w, h, r) => { c.save(); c.shadowColor = '#0008'; c.shadowBlur = 40; c.shadowOffsetY = 14; fill(c, '#0d1217b8', () => box(c, x, y, w, h, r)); c.restore(); c.strokeStyle = '#ffffff26'; c.lineWidth = 1.5; box(c, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r); c.stroke(); };

// ---------- the six scenes ----------
function hotel(c, t, d) {
  cover(c, frame('hotel', t, d), lerp(1.02, 1.22, ease(t / d)), 0.52, 0.5); shade(c, 0, 0, 0, H, [0, '#0008'], [0.3, '#0000'], [0.7, '#0000'], [1, '#0009']);
  c.save(); c.shadowColor = '#000c'; c.shadowBlur = 24; text(c, '2:14 AM', 70, 110, 54, '#fff', 700); c.restore();
}

function call(c, t, d, lv) {
  c.filter = 'blur(2px) brightness(1.25)'; cover(c, pics.hall, lerp(1.14, 1.05, t / d)); c.filter = 'none'; shade(c, 0, 0, W, 0, [0, '#05090c30'], [1, '#05090c80']);
  const inn = ease(t / 0.6); c.save(); c.globalAlpha = inn; c.translate(0, lerp(120, 0, inn));
  c.save(); c.shadowColor = '#000d'; c.shadowBlur = 80; c.shadowOffsetY = 40; fill(c, grad(c, 240, 0, 560, 0, [0, '#8e9298'], [0.03, '#3a3d42'], [0.5, '#56595f'], [0.97, '#2b2d31'], [1, '#777b81']), () => box(c, 244, 44, 312, 632, 56)); c.restore();
  fill(c, '#050607', () => box(c, 250, 50, 300, 620, 50)); c.save(); box(c, 260, 60, 280, 600, 42); c.clip(); c.filter = 'blur(26px)'; cover(c, pics.hall, 1.5, 0.7, 0.4, 230, 30, 340, 660); c.filter = 'none'; c.fillStyle = '#0a1a1dd0'; c.fillRect(250, 50, 300, 620);
  fill(c, '#000', () => box(c, 352, 74, 96, 27, 14)); text(c, '2:15', 296, 95, 15, '#fff', 600, 'center');
  text(c, 'Corva Facilities', 400, 170, 25, '#fff', 600, 'center'); text(c, `0:0${Math.min(9, Math.floor(t))}`, 400, 200, 17, '#b9c8cd', 500, 'center');
  for (let r = 0; r < 3; r++) { const k = (t * 0.6 + r / 3) % 1; c.strokeStyle = `rgba(94,234,212,${0.32 * (1 - k)})`; c.lineWidth = 3; c.beginPath(); c.arc(400, 340, 56 + k * 70, 0, TAU); c.stroke(); }
  fill(c, grad(c, 0, 284, 0, 396, [0, '#19b3a4'], [1, '#0a7a70']), () => { c.beginPath(); c.arc(400, 340, 56, 0, TAU); });
  for (let i = 0; i < 7; i++) { const h = 8 + (lv * 46 + 6) * Math.abs(Math.sin(t * 9 + i * 1.7)); fill(c, '#fff', () => box(c, 368 + i * 10, 340 - h / 2, 5, h, 2.5)); }
  fill(c, '#ffffff1c', () => box(c, 296, 496, 208, 44, 22)); text(c, 'Picked up on ring 1', 400, 524, 16, '#dbe6e9', 500, 'center');
  fill(c, '#e5453b', () => { c.beginPath(); c.arc(400, 598, 30, 0, TAU); }); c.save(); c.translate(400, 603); c.strokeStyle = '#fff'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.arc(0, 14, 20, -TAU * 0.4, -TAU * 0.1); c.stroke(); c.restore();
  shade(c, 260, 60, 540, 660, [0, '#ffffff1f'], [0.35, '#ffffff05'], [0.36, '#ffffff00'], [1, '#ffffff00']); c.restore(); c.restore();
  [['Stops the water', 'Main valve, all the way to the right', 1.9], ['Finds a plumber', 'Hannah Garza, 36 minutes away', 3.6], ['Books 7:30 AM', 'Texted to the caller', 5]].forEach(([a, b, from], i) => {
    const k = ease((t - from) / 0.5); if (!k) return; c.save(); c.globalAlpha = k; c.translate(lerp(60, 0, k), 0); const y = 170 + i * 135; glass(c, 660, y, 520, 108, 22);
    fill(c, '#0d9488', () => { c.beginPath(); c.arc(718, y + 54, 25, 0, TAU); }); c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(707, y + 55); c.lineTo(715, y + 63); c.lineTo(730, y + 46); c.stroke(); text(c, a, 768, y + 48, 28, '#fff', 600); text(c, b, 768, y + 80, 20, '#c3d3d7', 400); c.restore(); });
}

function shop(c, t, d) {
  const turn = d * 0.55, k = ease((t - turn) / 0.45); if (k < 1) cover(c, frame('cut', t, turn + 0.45), lerp(1.02, 1.1, t / turn)); if (k > 0) { c.save(); c.globalAlpha = k; cover(c, pics.duct, lerp(1.04, 1.16, (t - turn) / (d - turn)), 0.5, 0.55); c.restore(); }
  shade(c, 0, 0, 0, H, [0, '#0009'], [0.32, '#0000'], [0.72, '#0000'], [1, '#0009']);
  glass(c, 70, 60, 330, 92, 20); text(c, 'Our workshop', 96, 98, 22, '#d3dbe4', 500); text(c, `Day ${t < turn ? 1 : 2}`, 96, 134, 30, '#fff', 700); glass(c, 420, 60, 330, 92, 20); text(c, 'A supplier', 446, 98, 22, '#d3dbe4', 500); text(c, '2 weeks', 446, 134, 30, '#aab4c0', 700);
}

function visit(c, t, d) {
  cover(c, frame('map', t, d), 1); shade(c, 0, 0, W, 0, [0, '#0000'], [0.55, '#0000'], [1, '#0006']); shade(c, 0, 0, 0, H, [0, '#0000'], [0.72, '#0000'], [1, '#0009']); const go = ease(t / (d * 0.62));
  const card = (from, y, h, f) => { const k = ease((t - from) / 0.5); if (!k) return; c.save(); c.globalAlpha = k; c.translate(lerp(80, 0, k), 0); c.shadowColor = '#0008'; c.shadowBlur = 40; c.shadowOffsetY = 14; fill(c, '#fffffff5', () => box(c, 850, y, 360, h, 22)); c.shadowColor = 'transparent'; f(); c.restore(); };
  card(0.2, 70, 120, () => { fill(c, '#e6f5f3', () => { c.beginPath(); c.arc(906, 130, 30, 0, TAU); }); text(c, 'MR', 906, 138, 21, '#0b6e65', 700, 'center'); text(c, 'Mike is on his way', 952, 124, 24, '#0b0b0c', 600); text(c, `${Math.max(1, Math.round(12 * (1 - go)))} min`, 952, 154, 20, '#5b5b62', 400); });
  card(d * 0.38, 206, 120, () => { text(c, 'Leak repair', 880, 254, 24, '#0b0b0c', 600); text(c, 'Price before we start', 880, 286, 19, '#5b5b62', 400); text(c, '$270', 1182, 274, 34, '#0b0b0c', 700, 'right'); });
  card(d * 0.66, 342, 268, () => { for (const [q, n, im] of [[0, 'Before', pics.before], [1, 'After', pics.after]]) { const X = 868 + q * 166; c.save(); box(c, X, 360, 158, 198, 14); c.clip(); cover(c, im, 1, 0.5, 0.5, X, 360, 158, 198); c.restore(); text(c, n, X + 79, 588, 19, '#3c3c40', 500, 'center'); } });
}

function covered(c, t, d) {
  cover(c, pics.roof, lerp(1.02, 1.12, t / d), 0.9, 0.5); shade(c, 0, 0, W, 0, [0, '#0a0d11d8'], [0.32, '#0a0d1199'], [0.6, '#0000'], [1, '#0000']); shade(c, 0, 0, 0, H, [0, '#0000'], [0.72, '#0000'], [1, '#0009']); const k = ease(t / (d * 0.75)), r = 122, x = 196, y = 250;
  c.lineCap = 'round'; c.lineWidth = 13; c.strokeStyle = '#ffffff2e'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); c.strokeStyle = '#2dd4bf'; c.beginPath(); c.arc(x, y, r, -TAU / 4, -TAU / 4 + TAU * k); c.stroke();
  text(c, String(Math.round(k * 12)), x, y + 18, 86, '#fff', 700, 'center'); text(c, 'months covered', x, y + 52, 19, '#dfe7ea', 500, 'center');
}

function end(c, t, d) {
  cover(c, pics.van, lerp(1.04, 1.12, t / d), 0.5, 0.55); c.fillStyle = '#070a0dc4'; c.fillRect(0, 0, W, H); const k = ease(t / 0.8); c.save(); c.globalAlpha = k; c.translate(0, lerp(26, 0, k)); fill(c, '#fff', () => box(c, 584, 190, 112, 112, 30)); text(c, 'C', 640, 270, 68, '#0b0b0c', 800, 'center'); text(c, 'Corva Facilities', 640, 380, 60, '#fff', 700, 'center'); text(c, 'Austin, Texas', 640, 426, 26, '#c3cdd2', 400, 'center'); c.restore();
  const b = ease((t - 1.6) / 0.6); if (b) { c.save(); c.globalAlpha = b; c.translate(640, 530); fill(c, '#0d9488', () => box(c, -190, -38, 380, 76, 38)); text(c, 'Book your first visit', 0, 10, 27, '#fff', 600, 'center'); c.restore(); }
}

const SCENES = [hotel, call, shop, visit, covered, end], NEXT = ['hotel', 'cut', 'cut', 'map'];
export const TITLES = ['A pipe bursts at 2:14 AM', 'The call is answered', 'The duct is made in-house', 'Live map, price, photos', 'Covered for 12 months', 'Book a visit'];
// t: seconds since the start of scene i, d: how long its line takes. small: a still for the list.
export function draw(cv, i, t, d, level = 0, small = false) {
  const c = cv.getContext('2d'); if (cv.width !== W) { cv.width = W; cv.height = H; }
  photoOnly = small; c.save(); SCENES[i](c, t, d, level); c.restore(); if (small) return;
  for (const n of [NEXT[i], NEXT[i + 1]]) if (n) clip(n); // the next clip is ready in time
  const f = Math.max(1 - t / 0.35, 0); if (f && i) { c.fillStyle = `rgba(10,12,16,${f})`; c.fillRect(0, 0, W, H); }
}
