// Camera feeds. They are synthetic, but not faked: each view is rendered from
// the real terrain through the camera's real position, height and heading,
// and every car, drone, person and fire in it sits exactly where the map says.
// The AI boxes come from the same detections the fusion engine uses.

import { hAt } from './terrain.js';
import { DEVICES, FENCE, ROADS, SUSPECT_PLATE, STAFF } from './world.js';
import { IGNITION, IGNITE_T, NONE } from './fire.js';
import { clock, hash, minutes } from './util.js';
import { drawFace, STRANGER, PEOPLE } from './faces.js';
import { AT_DOOR, PHOTO, INSIDE, CLIMB, GIVE_UP } from './intruder.js';

// Set while a picture is drawn for the helpers, which want raw pixels: no boxes, no text.
let plainShot = false;

const W = 640, Hh = 360;
const CAMS = {
  'C-1': { az: 268, fov: 62, pitch: -2, mode: 'thermal' },
  'C-3': { az: 292, fov: 48, pitch: 1, mode: 'thermal', ptz: true },
  'C-4': { az: 180, fov: 62, pitch: -3, mode: 'thermal' },
  'C-7': { az: 173, fov: 9, pitch: -0.9, mode: 'ir', zoom: 8 },
  'C-9': { az: 215, fov: 70, pitch: -7, mode: 'ir' },
  'C-12': { az: 152, fov: 46, pitch: -2.5, mode: 'thermal', ptz: true },
  'C-14': { az: 236, fov: 60, pitch: -1.2, mode: 'ir' },
};
export const FEED_IDS = ['C-3', 'C-5', 'C-4', 'C-7', 'C-12', 'C-9', 'C-14', 'C-1'];

function cam(id, over = {}) {
  const d = DEVICES.find(x => x.id === id);
  return { id, p: d.p, agl: d.agl, name: d.name, ...CAMS[id], ...over, h0: hAt(d.p[0], d.p[1]) + d.agl };
}
function proj(c, x, y, agl = 0) {
  const dx = x - c.p[0], dy = y - c.p[1], d = Math.hypot(dx, dy);
  const az = Math.atan2(dx, dy) * 180 / Math.PI;
  const h1 = Math.max(0, hAt(x, y)) + agl;
  const el = Math.atan2((h1 - c.h0) / 1000 - d * d / 17000, d) * 180 / Math.PI;
  let da = ((az - c.az) % 360 + 540) % 360 - 180;
  const vf = c.fov * Hh / W;
  return { x: W / 2 + da / c.fov * W, y: Hh / 2 - (el - c.pitch) / vf * Hh, d, ok: Math.abs(da) < c.fov * 0.7 && d > 0.005 };
}
const px = (c, metres, d) => (metres / 1000 / d) * (180 / Math.PI) / c.fov * W;

// Terrain rendered column by column (a height-field ray caster).
const landCache = new Map();
function landscape(c) {
  const key = c.id + c.az.toFixed(1) + c.fov + (c.follow ? 'p' + c.pitch : '');
  if (landCache.has(key)) return landCache.get(key);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const g = cv.getContext('2d');
  const img = g.createImageData(W, Hh), D = img.data;
  const vf = c.fov * Hh / W;
  for (let col = 0; col < W; col++) {
    const az = (c.az + (col / W - 0.5) * c.fov) * Math.PI / 180;
    const sx = Math.sin(az), sy = Math.cos(az);
    let ybuf = Hh;
    for (let d = 0.01; d < 16 && ybuf > 0; d += d * 0.01 + 0.002) {
      const x = c.p[0] + sx * d, y = c.p[1] + sy * d;
      const raw = hAt(x, y), water = raw < 1.5, hh = Math.max(0, raw);
      const el = Math.atan2((hh - c.h0) / 1000 - d * d / 17000, d) * 180 / Math.PI;
      const row = Math.floor(Hh / 2 - (el - c.pitch) / vf * Hh);
      if (row < ybuf) {
        const slope = (hAt(x + sx * 0.03, y + sy * 0.03) - raw) / 30;
        let v = water ? 0.11 - Math.min(0.04, d * 0.004) : 0.20 + 0.25 * Math.exp(-d / 3) + Math.max(-0.08, Math.min(0.1, slope * 0.25)) + hash(Math.floor(x * 300), Math.floor(y * 300)) * 0.03;
        if (c.mode === 'ir' && !water) v *= 0.85;
        for (let r = Math.max(0, row); r < ybuf; r++) {
          const k = (r * W + col) * 4;
          const vv = v * (1 - (r - row) / Math.max(30, ybuf - row) * 0.15);
          D[k] = D[k + 1] = D[k + 2] = Math.max(0, Math.min(255, vv * 255));
          D[k + 3] = 255;
        }
        ybuf = Math.max(0, row);
      }
    }
    for (let r = 0; r < ybuf; r++) {
      const k = (r * W + col) * 4, s = 0.045 + (r / Hh) * 0.05;
      D[k] = D[k + 1] = D[k + 2] = s * 255; D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  landCache.set(key, cv);
  return cv;
}

let grain = null;
function grainCanvas() {
  if (grain) return grain;
  grain = document.createElement('canvas'); grain.width = 256; grain.height = 256;
  const g = grain.getContext('2d'), im = g.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 22; }
  g.putImageData(im, 0, 0);
  return grain;
}

function hot(g, x, y, rx, ry, a = 1) {
  const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
  gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.45, `rgba(225,225,225,${a * 0.7})`); gr.addColorStop(1, 'rgba(200,200,200,0)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}
function box(g, x, y, w, h, label, color = '#ff5a4e', sub, subDy = 13) {
  if (plainShot) return;
  g.strokeStyle = color; g.lineWidth = 1.5;
  const c = Math.min(10, w / 3, h / 3);
  g.beginPath();
  for (const [ax, ay, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    g.moveTo(ax + dx * c, ay); g.lineTo(ax, ay); g.lineTo(ax, ay + dy * c);
  }
  g.stroke();
  g.globalAlpha = 0.35; g.strokeRect(x, y, w, h); g.globalAlpha = 1;
  if (label) {
    g.font = '600 11px "JetBrains Mono", monospace';
    const tw = g.measureText(label).width + 10;
    g.fillStyle = color; g.fillRect(x, y - 17, tw, 16);
    g.fillStyle = '#05070a'; g.fillText(label, x + 5, y - 5);
    if (sub) { g.font = '10px "JetBrains Mono", monospace'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(sub, x, y + h + subDy); }
  }
}
function pixelate(g, x, y, w, h) {
  const n = 5;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 70 + hash(i, j, Math.floor(x)) * 80;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x + i * w / n, y + j * h / n, w / n + 0.5, h / n + 0.5);
  }
}
function person(g, x, y, s, a = 1) {
  hot(g, x, y - s * 0.9, s * 0.18, s * 0.2, a);           // head
  g.fillStyle = `rgba(215,215,215,${a * 0.9})`;
  g.beginPath(); g.roundRect(x - s * 0.17, y - s * 0.72, s * 0.34, s * 0.45, s * 0.08); g.fill(); // torso
  g.fillStyle = `rgba(175,175,175,${a * 0.85})`;
  g.fillRect(x - s * 0.13, y - s * 0.3, s * 0.1, s * 0.3); g.fillRect(x + s * 0.03, y - s * 0.3, s * 0.1, s * 0.3); // legs
}
function car(g, x, y, s, engineHot, lights) {
  g.fillStyle = 'rgba(120,120,120,.95)';
  g.beginPath(); g.roundRect(x - s * 0.5, y - s * 0.42, s, s * 0.3, s * 0.05); g.fill();
  g.fillStyle = 'rgba(150,150,150,.95)';
  g.beginPath(); g.roundRect(x - s * 0.36, y - s * 0.62, s * 0.66, s * 0.24, s * 0.06); g.fill();
  g.fillStyle = 'rgba(60,60,60,.9)'; g.fillRect(x - s * 0.3, y - s * 0.58, s * 0.55, s * 0.14);
  if (engineHot) hot(g, x - s * 0.35, y - s * 0.25, s * 0.18, s * 0.12, 0.9);
  g.fillStyle = 'rgba(40,40,40,1)'; g.beginPath(); g.arc(x - s * 0.3, y - s * 0.1, s * 0.1, 0, 7); g.arc(x + s * 0.3, y - s * 0.1, s * 0.1, 0, 7); g.fill();
  if (lights) { hot(g, x + s * 0.5, y - s * 0.3, s * 0.12, s * 0.06, 1); }
}

function roadsFor(g, c, maxD) {
  for (const r of ROADS) {
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.01);
      let prev = null;
      for (let s = 0; s <= n; s++) {
        const x = ax + (bx - ax) * s / n, y = ay + (by - ay) * s / n;
        const p = proj(c, x, y, 0.3);
        if (p.d > maxD || p.d < 0.035 * Math.max(1, 50 / c.fov) || !p.ok) { prev = null; continue; }
        if (prev) {
          g.strokeStyle = c.mode === 'ir' ? 'rgba(28,28,30,.95)' : 'rgba(60,60,60,.9)';
          g.lineWidth = Math.max(1, px(c, 8, p.d));
          g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(p.x, p.y); g.stroke();
          g.strokeStyle = 'rgba(190,190,170,.35)'; g.lineWidth = Math.max(0.5, px(c, 0.15, p.d));
          if ((s % 4) < 2) { g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(p.x, p.y); g.stroke(); }
        }
        prev = p;
      }
    }
  }
}

function fence(g, c, maxD) {
  const pts = [...FENCE, FENCE[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.006);
    for (let s = 0; s < n; s++) {
      const x = ax + (bx - ax) * s / n, y = ay + (by - ay) * s / n;
      const lo = proj(c, x, y, 0), hi = proj(c, x, y, 2.6);
      if (!lo.ok || lo.d > maxD) continue;
      g.strokeStyle = 'rgba(200,200,200,.5)'; g.lineWidth = Math.max(1, px(c, 0.12, lo.d));
      g.beginPath(); g.moveTo(lo.x, lo.y); g.lineTo(hi.x, hi.y); g.stroke();
      const nx = proj(c, ax + (bx - ax) * (s + 1) / n, ay + (by - ay) * (s + 1) / n, 2.4);
      if (nx.ok) { g.strokeStyle = 'rgba(200,200,200,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(hi.x, hi.y); g.lineTo(nx.x, nx.y); g.stroke(); }
    }
  }
}

// Plant buildings: x, y, width m, height m, hot (exhaust)
const STRUCTS = [[-4.3, -1.55, 60, 28, 0], [-4.22, -1.6, 14, 70, 1], [-4.18, -1.6, 14, 70, 1], [-4.5, -1.7, 40, 18, 0], [-4.62, -1.52, 30, 24, 0], [-4.35, -1.78, 50, 12, 0], [-4.12, -1.45, 22, 16, 0], [-4.7, -1.82, 26, 9, 0]];
function structures(g, c) {
  const list = STRUCTS.map(s => ({ s, p: proj(c, s[0], s[1], 0) })).filter(o => o.p.ok && o.p.d > 0.04 && o.p.d < 2.5).sort((a, b) => b.p.d - a.p.d);
  for (const { s, p } of list) {
    const top = proj(c, s[0], s[1], s[3]), w = px(c, s[2], p.d);
    g.fillStyle = `rgba(${90 + s[4] * 60},${90 + s[4] * 60},${95 + s[4] * 60},.96)`;
    g.fillRect(p.x - w / 2, top.y, w, p.y - top.y);
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(p.x - w / 2, top.y, w * 0.18, p.y - top.y);
    if (s[4]) hot(g, p.x, top.y, w * 0.6, w * 0.35, 0.9);
    else for (let k = 0; k < 3; k++) hot(g, p.x - w * 0.3 + k * w * 0.3, top.y + (p.y - top.y) * 0.4, 1.5, 1.5, 0.7);
  }
}

function hud(g, c, t, extra = {}) {
  if (plainShot) return;
  g.font = '600 11px "JetBrains Mono", monospace';
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.fillText(`${c.id} · ${c.name.toUpperCase()}`, 12, 20);
  g.textAlign = 'right';
  g.fillText(`${clock(t)}  ${c.mode === 'thermal' ? 'THERMAL WHT' : 'IR'}`, W - 12, 20);
  g.fillStyle = '#ff4b3e'; g.beginPath(); g.arc(W - 12 - g.measureText(`${clock(t)}  ${c.mode === 'thermal' ? 'THERMAL WHT' : 'IR'}`).width - 10, 16, 3.5, 0, 7); if (Math.floor(t * 2) % 2) g.fill();
  g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '10px "JetBrains Mono", monospace';
  g.fillText(extra.right || 'AES-256 · 1080p30 · 4.2 Mb/s', W - 12, Hh - 12);
  g.textAlign = 'left';
  g.fillText(extra.left || `AZ ${Math.round((c.az + 360) % 360)}°  EL ${c.pitch.toFixed(1)}°  ${c.zoom || 1}×`, 12, Hh - 12);
  if (extra.banner) {
    g.font = '600 11px "JetBrains Mono", monospace';
    const tw = g.measureText(extra.banner).width + 14;
    g.fillStyle = extra.bannerColor || 'rgba(255,90,78,.9)'; g.fillRect(W / 2 - tw / 2, 32, tw, 18);
    g.fillStyle = '#05070a'; g.textAlign = 'center'; g.fillText(extra.banner, W / 2, 45); g.textAlign = 'left';
  }
  // crosshair
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(W / 2 - 14, Hh / 2); g.lineTo(W / 2 - 5, Hh / 2); g.moveTo(W / 2 + 5, Hh / 2); g.lineTo(W / 2 + 14, Hh / 2);
  g.moveTo(W / 2, Hh / 2 - 14); g.lineTo(W / 2, Hh / 2 - 5); g.moveTo(W / 2, Hh / 2 + 5); g.lineTo(W / 2, Hh / 2 + 14); g.stroke();
}
// Cheap bloom: shrink the frame to 1/4, then add it back smoothly scaled up, so
// hot spots and lights glow like a real sensor. Plus fine scanlines.
let bloomCv = null, scanCv = null;
function bloom(g) {
  if (!bloomCv) { bloomCv = document.createElement('canvas'); bloomCv.width = W / 4; bloomCv.height = Hh / 4; }
  const b = bloomCv.getContext('2d');
  b.globalCompositeOperation = 'copy'; b.filter = 'none';
  b.drawImage(g.canvas, 0, 0, W / 4, Hh / 4);
  b.globalCompositeOperation = 'multiply'; b.drawImage(bloomCv, 0, 0); // squares the brightness so only bright parts bloom
  g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.55; g.imageSmoothingEnabled = true;
  g.drawImage(bloomCv, -4, -3, W + 8, Hh + 6);
  g.restore();
}
function scanlines(g) {
  if (!scanCv) {
    scanCv = document.createElement('canvas'); scanCv.width = 4; scanCv.height = 3;
    const x = scanCv.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, 2, 4, 1);
  }
  g.save(); g.fillStyle = g.createPattern(scanCv, 'repeat'); g.fillRect(0, 0, W, Hh); g.restore();
}
function finish(g, t) {
  scanlines(g);
  const gc = grainCanvas();
  const ox = Math.floor(hash(t, 1) * 256), oy = Math.floor(hash(t, 2) * 256);
  g.save(); g.globalCompositeOperation = 'overlay';
  for (let x = -ox; x < W; x += 256) for (let y = -oy; y < Hh; y += 256) g.drawImage(gc, x, y);
  g.restore();
  const v = g.createRadialGradient(W / 2, Hh / 2, Hh * 0.3, W / 2, Hh / 2, W * 0.62);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = v; g.fillRect(0, 0, W, Hh);
}

// ---------- scene renderers ----------
export function drawFeed(cv, id, t, f, ctx) {
  const g = cv.getContext('2d');
  if (cv.width !== W) { cv.width = W; cv.height = Hh; }
  const out = { dets: [] };
  plainShot = !!ctx.plain;
  if (id === 'C-5') { drawDoor(g, t, f); return out; }
  if (id.startsWith('D-')) return drawDrone(g, id, t, f, ctx), out;
  const masked = !ctx.unmasked;
  let c = cam(id);
  // PTZ cameras follow the fused track they were cued to.
  const air = f.tracks.find(tr => tr.domain === 'air');
  if (id === 'C-3' && air && air.p) {
    const d = Math.hypot(air.p[0] - c.p[0], air.p[1] - c.p[1]);
    if (d < 2.6) {
      const az = Math.atan2(air.p[0] - c.p[0], air.p[1] - c.p[1]) * 180 / Math.PI;
      const el = Math.atan2((hAt(air.p[0], air.p[1]) + air.alt - c.h0) / 1000, d) * 180 / Math.PI;
      c = cam(id, { az: Math.round(az * 2) / 2, fov: Math.max(8, Math.min(40, d * 22)), pitch: el, zoom: Math.round(48 / Math.max(8, Math.min(40, d * 22))) });
    }
  }
  // C-4 turns to the person it was asked to watch.
  if (id === 'C-4' && f.person && !f.person.held && t >= 131 && f.person.p[1] < -1.905) {
    const dx = f.person.p[0] - c.p[0], dy = f.person.p[1] - c.p[1], d = Math.hypot(dx, dy);
    const el = Math.atan2((hAt(f.person.p[0], f.person.p[1]) + 1 - c.h0) / 1000, d) * 180 / Math.PI;
    c = cam(id, { az: Math.round(Math.atan2(dx, dy) * 180 / Math.PI / 3) * 3, pitch: Math.round(el / 3) * 3 + 3, fov: 40, zoom: 2, follow: true });
  }
  if (id === 'C-12' && (t >= 88 || ctx.close)) c = cam(id, { az: 150, fov: 22, pitch: -2.6, zoom: 2 });
  g.drawImage(landscape(c), 0, 0);
  const maxD = id === 'C-12' ? 16 : 3;
  if (id === 'C-7' || id === 'C-9') roadsFor(g, c, maxD);
  if (['C-1', 'C-3', 'C-4', 'C-7'].includes(id)) structures(g, c);
  if (id === 'C-1' || id === 'C-3' || id === 'C-4' || id === 'C-7') fence(g, c, 1.2);

  let banner = null;
  // Hostile drone
  if (f.hostile) {
    const p = proj(c, f.hostile.p[0], f.hostile.p[1], f.hostile.alt);
    if (p.ok && p.d < (c.zoom ? 3 : 1.6) && p.x > -20 && p.x < W + 20) {
      const s = Math.max(3, px(c, 0.6, p.d));
      hot(g, p.x, p.y, s * 1.3, s * 0.7, 1);
      for (const [ox, oy] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [1, 0.5]]) hot(g, p.x + ox * s * 1.2, p.y + oy * s * 0.6, s * 0.4, s * 0.25, 0.8);
      if (air && (id === 'C-3' || id === 'C-1')) {
        const bw = Math.max(26, s * 4);
        box(g, p.x - bw / 2, p.y - bw / 2.6, bw, bw / 1.3, `UAS · QUADCOPTER ${Math.round(Math.min(0.97, 0.86 + s / 100) * 100)}%`, '#ff5a4e', `${air.id} · ${Math.round(p.d * 1000)} m · ${air.alt} m alt`);
        out.dets.push('UAS');
        banner = c.zoom ? `AUTO-SLEW → ${air.id}` : null;
      }
    }
  }
  // Vehicle, driver, guards
  const veh = f.vehicle;
  if (veh && (id === 'C-7' || id === 'C-9')) {
    const p = proj(c, veh.p[0], veh.p[1], 0);
    if (p.ok && p.d < (id === 'C-9' ? 0.4 : 1.2)) {
      const s = px(c, 4.8, p.d);
      car(g, p.x, p.y, s, t > 2, veh.moving);
      const bw = s * 1.15;
      box(g, p.x - bw / 2, p.y - s * 0.7, bw, s * 0.72, `SUV · ${SUSPECT_PLATE} 98%`, '#ffb547', id === 'C-7' && !veh.moving ? 'Not on visitor list · parked' : 'Target vehicle · plate read');
      out.dets.push('SUV');
      // plate inset
      g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(W - 150, 30, 138, 52);
      g.strokeStyle = 'rgba(255,181,71,.8)'; g.strokeRect(W - 150, 30, 138, 52);
      g.fillStyle = '#f3f3f3'; g.fillRect(W - 130, 40, 98, 26);
      g.fillStyle = '#122'; g.font = '700 16px "JetBrains Mono", monospace'; g.textAlign = 'center'; g.fillText(SUSPECT_PLATE, W - 81, 59); g.textAlign = 'left';
      g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '9px "JetBrains Mono", monospace'; g.fillText('PLATE READ 98%', W - 146, 77);
    }
    if (id === 'C-7' && t > 10 && t < 52 && !veh.moving) {
      const q = proj(c, veh.p[0] - 0.0065, veh.p[1] + 0.0015, 0);
      if (q.ok) {
        const s = px(c, 1.8, q.d);
        if (masked) { person(g, q.x, q.y, s, 0.9); pixelate(g, q.x - s * 0.22, q.y - s * 1.12, s * 0.44, s * 0.42); }
        else person(g, q.x, q.y, s);
        box(g, q.x - s * 0.35, q.y - s * 1.15, s * 0.7, s * 1.17, `PERSON · LOITERING ${Math.max(1, Math.round(minutes(t - 10)))}m`, '#ff5a4e', masked ? 'Not identified · face masked' : 'Unmasked for SEN-1042 · not identified', 27);
        out.dets.push('Person');
      }
    }
  }
  if (id === 'C-4' && f.person && !f.person.held && f.person.p[1] < -1.905) {
    const p = proj(c, f.person.p[0], f.person.p[1], 0);
    if (p.ok) {
      const s = px(c, 1.8, p.d), up = t >= CLIMB && t < INSIDE ? s * 0.5 * Math.sin((t - CLIMB) / (INSIDE - CLIMB) * Math.PI) : 0, y = p.y - up;
      person(g, p.x, y, s, 0.95); pixelate(g, p.x - s * 0.2, y - s * 1.1, s * 0.4, s * 0.38);
      const lab = t >= INSIDE && t < GIVE_UP ? 'FACE CHECK · NO MATCH' : t >= CLIMB && t < GIVE_UP ? 'PERSON · CLIMBING FENCE' : 'PERSON · BY THE FENCE';
      box(g, p.x - s * 0.35, y - s * 1.15, s * 0.7, s * 1.17, lab, '#ff5a4e', 'Not on the staff list · face masked');
      out.dets.push('Person'); banner = 'WATCHING · CASE SEN-1044';
    }
  }
  if (id === 'C-4' && f.teams.find(x => x.id === 'BRAVO').mode === 'idle') {
    // Yard patrol, matched against the consented staff list only.
    const w = Math.sin(t * 0.08) * 0.006;
    const gp = proj(c, -4.404 + w, -1.922, 0);
    if (gp.ok) {
      const s = px(c, 1.8, gp.d);
      person(g, gp.x, gp.y, s);
      box(g, gp.x - s * 0.35, gp.y - s * 1.15, s * 0.7, s * 1.17, `STAFF · ${STAFF[0].name.toUpperCase()} 97%`, '#4ec98a', 'Badge list match · consented');
      out.dets.push('Staff');
    }
  }
  if (id === 'C-7') {
    // Passing traffic: plates masked unless they are the target.
    for (let k = 0; k < 3; k++) {
      const phase = ((t * 0.9 + k * 37) % 60) / 60;
      if (phase > 0.25) continue;
      const y = -2.0 - phase * 1.4, x = -3.78 + (y + 2.0) * -0.06;
      const p = proj(c, x, y, 0);
      if (!p.ok || p.d > 0.9 || p.d < 0.08) continue;
      const s = px(c, 4.5, p.d);
      car(g, p.x, p.y, s, true, true);
      g.fillStyle = 'rgba(120,120,120,.95)'; g.fillRect(p.x - s * 0.12, p.y - s * 0.28, s * 0.24, s * 0.1);
      box(g, p.x - s * 0.55, p.y - s * 0.68, s * 1.1, s * 0.7, null, 'rgba(255,255,255,.45)');
    }
  }
  if (id === 'C-9') {
    for (let k = 0; k < 4; k++) {
      const phase = ((t * 1.3 + k * 23) % 40) / 40;
      if (phase > 0.3) continue;
      const along = phase / 0.3;
      const x = -4.0 + along * -0.25, y = -0.25 + along * 0.6;
      const p = proj(c, x, y, 0);
      if (!p.ok || p.d > 0.45) continue;
      const s = px(c, 4.6, p.d);
      car(g, p.x, p.y, s, true, true);
      box(g, p.x - s * 0.55, p.y - s * 0.68, s * 1.1, s * 0.7, 'VEHICLE · NON-TARGET', 'rgba(255,255,255,.6)', 'plate masked');
    }
  }
  // Boats
  if (id === 'C-14') for (const b of f.boats) {
    const p = proj(c, b.p[0], b.p[1], 3);
    if (!p.ok || p.d > 4) continue;
    const s = px(c, b.id === 'V2' ? 160 : 22, p.d);
    g.fillStyle = 'rgba(170,170,170,.9)'; g.beginPath(); g.moveTo(p.x - s / 2, p.y); g.lineTo(p.x + s / 2, p.y); g.lineTo(p.x + s * 0.4, p.y + s * 0.12); g.lineTo(p.x - s * 0.45, p.y + s * 0.12); g.fill();
    g.fillRect(p.x - s * 0.1, p.y - s * 0.22, s * 0.2, s * 0.22);
    hot(g, p.x + s * 0.05, p.y - s * 0.1, s * 0.08, s * 0.08, 0.9);
    box(g, p.x - s * 0.6, p.y - s * 0.4, s * 1.2, s * 0.6, `VESSEL · AIS ${b.name.toUpperCase()}`, '#7cc4ff', b.cls);
  }
  // Fire and smoke on the ridge
  if (id === 'C-12' || id === 'C-3') {
    const fm = ctx.fireMin;
    if (t >= IGNITE_T && fm >= 0) {
      const p = proj(c, IGNITION[0], IGNITION[1], 0);
      if (p.ok) {
        const grow = Math.min(1, fm / 30);
        const s = px(c, 120 + grow * 900, p.d);
        // smoke plume blown WNW (to the right in this view)
        for (let k = 0; k < 40; k++) {
          const a = k / 40, wob = Math.sin(t * 0.7 + k) * 4;
          const sx = p.x + a * s * 2.2 + wob, sy = p.y - a * s * 1.6 - k;
          g.fillStyle = `rgba(205,205,205,${0.16 * (1 - a) * Math.min(1, fm / 4)})`;
          g.beginPath(); g.arc(sx, sy, s * 0.25 + a * s * 0.9, 0, 7); g.fill();
        }
        for (let k = 0; k < 6 + grow * 18; k++) hot(g, p.x - s * 0.4 + hash(k, 3) * s * (0.6 + grow), p.y - hash(k, 4) * 3, 2 + hash(k, 5, Math.floor(t * 4)) * s * 0.12, 2 + hash(k, 6) * s * 0.06, 1);
        if (t >= 90 && id === 'C-12') {
          box(g, p.x - s * 0.5, p.y - s * 1.9, s * 3.2, s * 1.95, 'SMOKE 94%', '#ffb547');
          box(g, p.x - s * 0.5, p.y - s * 0.25, s * (0.8 + grow), s * 0.35, `FLAME ${Math.round(80 + grow * 15)}%`, '#ff5a4e', `${(p.d).toFixed(1)} km · ${Math.round((c.az + 360) % 360)}°`);
          out.dets.push('Smoke', 'Flame');
          banner = 'FIRE CONFIRMED · CASE SEN-1043';
        } else if (t >= 80 && id === 'C-12') banner = 'CUED BY SATELLITE · SCANNING';
      }
    }
  }
  if (id === 'C-12' && f.drones) {
    const d3 = f.drones.find(d => d.id === 'D-3');
    if (d3 && d3.mode !== 'docked') {
      const p = proj(c, d3.p[0], d3.p[1], d3.alt);
      if (p.ok) { hot(g, p.x, p.y, 3, 2, 0.9); box(g, p.x - 10, p.y - 8, 20, 16, 'D-3 · FRIENDLY', '#7cc4ff'); }
    }
  }
  bloom(g);
  hud(g, c, t, { banner });
  finish(g, t);
  return out;
}

// The control building door, seen from just above it. A person has to stand
// here to get in, so this is where the face check is strictest.
function drawDoor(g, t, f) {
  const bg = g.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, '#26282b'); bg.addColorStop(1, '#131416');
  g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
  g.fillStyle = '#34373b'; g.fillRect(420, 40, 170, Hh); g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 2; g.strokeRect(420, 40, 170, Hh);
  g.fillStyle = '#4a4e53'; g.fillRect(436, 190, 10, 46);
  g.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 0; k < 9; k++) g.fillRect(0, 60 + k * 36, 412, 1);
  const here = f.person && f.person.inside && t >= AT_DOOR - 0.6 && t < GIVE_UP && !f.person.held;
  let banner = null;
  if (here) {
    const photo = t >= PHOTO, cx = photo ? 150 : 230, sway = Math.sin(t * 4) * 5, r = 78;
    g.fillStyle = '#4b4e52'; g.beginPath(); g.ellipse(cx + sway, 350, 135, 120, 0, 0, 7); g.fill();
    drawFace(g, STRANGER, cx + sway, 175, r, { hide: true, turn: Math.sin(t * 2) * 0.12, dots: !photo && !plainShot, color: '#ff8d84' });
    if (photo) {
      const x = 330 + sway * 1.6, y = 185; g.fillStyle = '#4b4e52'; g.fillRect(x - 12, y + 80, 34, 120);
      g.save(); g.translate(x, y); g.rotate(-0.04 + sway * 0.004); g.fillStyle = '#d9d9d9'; g.fillRect(-66, -90, 132, 180); g.fillStyle = '#5a5d61'; g.fillRect(-58, -82, 116, 164);
      g.beginPath(); g.rect(-58, -82, 116, 164); g.clip(); drawFace(g, PEOPLE[2].shape, 0, -4, 46, { flat: true, dots: !plainShot, color: '#ffb547' }); g.restore();
      box(g, x - 74, y - 98, 148, 200, 'A PHOTO · NOT A LIVE FACE', '#ffb547', 'Matches staff, but flat and no blink');
      banner = 'DOOR STAYS LOCKED';
    } else { box(g, cx - 100, 75, 200, 215, 'FACE CHECK · NO MATCH', '#ff5a4e', 'Not staff · face masked · no name'); banner = 'DOOR STAYS LOCKED'; }
  }
  bloom(g);
  hud(g, { id: 'C-5', name: 'Control building door', mode: 'ir', az: 185, pitch: -8 }, t, { banner, left: here ? 'DOOR LOCKED' : 'DOOR LOCKED · NOBODY HERE' });
  finish(g, t);
}

function drawDrone(g, id, t, f, ctx) {
  const d = f.drones.find(x => x.id === id);
  g.fillStyle = '#060708'; g.fillRect(0, 0, W, Hh);
  if (!d || d.mode === 'docked') {
    g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '12px "JetBrains Mono", monospace'; g.textAlign = 'center';
    g.fillText(`${id} ON DOCK · NO VIDEO`, W / 2, Hh / 2); g.textAlign = 'left';
    return;
  }
  // Nadir thermal: terrain below the drone, top-down, north up.
  const span = id === 'D-3' ? 2.6 : 0.7;
  const kx = span / W;
  const step = 4;
  for (let yy = 0; yy < Hh; yy += step) for (let xx = 0; xx < W; xx += step) {
    const x = d.p[0] + (xx - W / 2) * kx, y = d.p[1] - (yy - Hh / 2) * kx;
    const h = hAt(x, y);
    const sl = (hAt(x + 0.02, y) - h) * 0.012;
    let v = h < 1.5 ? 0.08 : 0.2 + sl + hash(Math.floor(x * 400), Math.floor(y * 400)) * 0.04;
    if (ctx.arr && ctx.fireMin >= 0) {
      const i = Math.floor((x + 11.65) / (23.3 / 256)), j = Math.floor((11.65 - y) / (23.3 / 256));
      const a = ctx.arr[j * 256 + i];
      if (a !== NONE && a <= ctx.fireMin) v = ctx.fireMin - a < 3.5 ? 0.95 + hash(i, j, Math.floor(t * 6)) * 0.05 : 0.38;
    }
    const c = Math.max(0, Math.min(255, v * 255));
    g.fillStyle = `rgb(${c},${c},${c})`; g.fillRect(xx, yy, step, step);
  }
  // roads
  g.strokeStyle = 'rgba(30,30,30,.9)';
  for (const r of ROADS) {
    g.lineWidth = Math.max(2, 0.008 / kx);
    g.beginPath();
    r.pts.forEach(([x, y], i) => { const sx = W / 2 + (x - d.p[0]) / kx, sy = Hh / 2 - (y - d.p[1]) / kx; i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); });
    g.stroke();
  }
  const S = (p) => [W / 2 + (p[0] - d.p[0]) / kx, Hh / 2 - (p[1] - d.p[1]) / kx];
  if (f.vehicle) {
    const [sx, sy] = S(f.vehicle.p);
    if (sx > -30 && sx < W + 30 && sy > -30 && sy < Hh + 30) {
      g.save(); g.translate(sx, sy); g.rotate(-(f.vehicle.hdg || 0));
      g.fillStyle = 'rgba(150,150,150,1)'; g.fillRect(-0.0024 / kx, -0.001 / kx, 0.0048 / kx, 0.002 / kx);
      hot(g, 0.0018 / kx, 0, 0.0012 / kx, 0.0008 / kx, f.vehicle.moving ? 1 : 0.6);
      g.restore();
      const b = 0.007 / kx;
      box(g, sx - b, sy - b * 0.7, b * 2, b * 1.4, `SUV · ${SUSPECT_PLATE}`, '#ffb547', f.vehicle.stopped ? 'Stopped by Sheriff unit 12' : f.vehicle.moving ? `${Math.round(0.3 * 1000 / 15 * 2.237)} mph` : 'Parked');
    }
  }
  if (f.hostile && f.hostile.alt > 0) {
    const [sx, sy] = S(f.hostile.p);
    if (sx > 0 && sx < W && sy > 0 && sy < Hh) { hot(g, sx, sy, 5, 5); box(g, sx - 14, sy - 12, 28, 24, 'UAS · TRK-0107', '#ff5a4e'); }
  }
  for (const tm of f.teams) {
    const [sx, sy] = S(tm.p);
    if (sx > 0 && sx < W && sy > 0 && sy < Hh) { hot(g, sx, sy, 4, 3); box(g, sx - 10, sy - 8, 20, 16, tm.id + ' · FRIENDLY', '#7cc4ff'); }
  }
  const c = { id, name: id === 'D-3' ? 'Fire mapper · nadir' : 'Escort · nadir', mode: 'thermal', az: 0, pitch: -90 };
  bloom(g);
  hud(g, c, t, { left: `ALT ${d.alt} m AGL  BAT ${Math.round(d.bat)}%  ${d.p[0].toFixed(3)}, ${d.p[1].toFixed(3)}`, right: 'AES-256 · mesh + LTE bonded', banner: id === 'D-3' && ctx.fireMin > 0 ? 'MAPPING FIRE EDGE' : null, bannerColor: 'rgba(255,181,71,.9)' });
  finish(g, t);
}
