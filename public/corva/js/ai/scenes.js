// Draws the sample "photos" of broken things. Every picture is new: position,
// colors, light, damage and camera angle change each time. The photo reader was
// trained on thousands of these, so it has never seen the exact one on screen.

export const PROBLEMS = {
  leak: { name: 'Ceiling leak', svc: 'Leak repair', see: 'a brown ring on the ceiling tiles', part: 'Water has come through from above' },
  outlet: { name: 'Burnt outlet', svc: 'Electrical inspection', see: 'scorch marks around the outlet', part: 'The outlet has overheated', danger: 'Switch this circuit off at the breaker and do not use the outlet.' },
  duct: { name: 'Damaged duct', svc: 'Duct replacement', see: 'a split seam in the metal duct', part: 'Air is leaking out of the duct' },
  vent: { name: 'Clogged vent', svc: 'Ventilation clean', see: 'dust packed into the vent slats', part: 'The vent is blocked with dust' },
  ac: { name: 'Iced-up AC unit', svc: 'AC unit repair', see: 'ice on the side of the unit', part: 'The coil is freezing over' },
  alarm: { name: 'Hanging smoke detector', svc: 'Fire alarm test', see: 'a detector hanging off its base', part: 'The detector is off its base' },
  light: { name: 'Dead light panel', svc: 'LED lighting retrofit', see: 'dark tubes in the light panel', part: 'The old tubes have failed' },
  none: { name: 'Something else', svc: null, see: 'nothing it was trained on' },
};
export const KINDS = Object.keys(PROBLEMS);

export function draw(g, kind, r, W = 480, H = 360) {
  const R = (a, b) => a + r() * (b - a), I = (a, b) => Math.floor(R(a, b + 1)), hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, dot = (x, y, a, c, b = a) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  const glow = (x, y, a, c0, c1 = 'transparent') => { const q = g.createRadialGradient(x, y, 0, x, y, a); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(x - a, y - a, a * 2, a * 2); };
  const hue = R(25, 55), base = R(68, 90), sat = R(4, 18);
  g.save(); box(0, 0, W, H, hsl(hue, sat, base));
  g.translate(W / 2 + R(-46, 46), H / 2 + R(-34, 34)); g.rotate(R(-0.14, 0.14)); const z = R(0.78, 1.28); g.scale(z, z); g.transform(1, R(-0.05, 0.05), R(-0.1, 0.1), 1, 0, 0);
  const tiles = () => { box(-500, -400, 1000, 800, hsl(hue, sat, base)); g.strokeStyle = hsl(hue, 6, base - 16); g.lineWidth = 6; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * 150 + 40, -400); g.lineTo(i * 150 + 40, 400); g.moveTo(-600, i * 150 + 30); g.lineTo(600, i * 150 + 30); g.stroke(); } for (let i = 0; i < 260; i++) dot(R(-500, 500), R(-400, 400), 1.4, hsl(hue, 6, base - 14, 0.6)); };
  const wall = () => { box(-500, -400, 1000, 800, hsl(r() < 0.5 ? hue : 205, sat, base)); if (r() < 0.6) box(-500, 150, 1000, 12, hsl(hue, 10, base - 12)); };
  const metal = (x, y, w, h, up = true) => { const q = up ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0), l = R(56, 74); q.addColorStop(0, hsl(210, 8, l - 12)); q.addColorStop(0.35, hsl(210, 8, l + 16)); q.addColorStop(0.7, hsl(210, 7, l - 4)); q.addColorStop(1, hsl(210, 9, l - 22)); g.fillStyle = q; g.fillRect(x, y, w, h); };
  if (kind === 'leak') {
    tiles(); const n = I(1, 3);
    for (let k = 0; k < n; k++) { const x = R(-90, 90), y = R(-60, 60), a = R(50, 112) / (k + 1); for (let i = 0; i < 16; i++) dot(x + R(-a, a) * 0.5, y + R(-a, a) * 0.42, a * R(0.4, 0.7), hsl(32, 45, 52, 0.07)); g.strokeStyle = hsl(28, 55, R(26, 38), 0.6); g.lineWidth = R(4, 9); g.beginPath(); for (let i = 0; i <= 26; i++) { const t = i / 26 * 6.283, q = a * (0.86 + 0.14 * Math.sin(t * 3 + x)); g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q * 0.82); } g.stroke(); if (r() < 0.6) dot(x, y + 6, 6, hsl(205, 50, 72, 0.9), 9); }
  } else if (kind === 'outlet') {
    wall(); const n = I(1, 2), burn = I(0, n - 1);
    glow((burn - (n - 1) / 2) * 112 + R(-16, 16), R(-30, 8), R(95, 165), 'rgba(18,12,8,.9)', 'rgba(30,20,12,0)');
    for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 112; g.fillStyle = hsl(40, 12, 94); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x - 48, -76, 96, 152, 10); g.fill(); g.stroke(); for (const y of [-34, 34]) { dot(x, y, 28, hsl(40, 10, 86), 25); box(x - 12, y - 12, 5, 15, '#222'); box(x + 7, y - 12, 5, 15, '#222'); dot(x, y + 11, 4.5, '#222'); } if (k === burn) { glow(x + R(-10, 10), -34 + (r() < 0.5 ? 68 : 0), R(52, 78), 'rgba(12,8,6,.97)', 'rgba(20,12,8,0)'); } }
  } else if (kind === 'duct') {
    wall(); box(-500, -400, 1000, 230, hsl(220, 5, R(34, 52))); const h = R(110, 165); metal(-400, -h / 2, 800, h); g.strokeStyle = hsl(210, 9, 42); g.lineWidth = 5; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * 118 + 30, -h / 2); g.lineTo(i * 118 + 30, h / 2); g.stroke(); }
    const x = R(-90, 60), y = R(-18, 18), l = R(80, 150); g.fillStyle = '#121316'; g.beginPath(); g.moveTo(x - l / 2, y); for (let i = 1; i < 8; i++) g.lineTo(x - l / 2 + l * i / 8, y - R(6, 26)); g.lineTo(x + l / 2, y); for (let i = 7; i > 0; i--) g.lineTo(x - l / 2 + l * i / 8, y + R(4, 24)); g.fill(); g.strokeStyle = hsl(210, 10, 88); g.lineWidth = 3; g.stroke(); if (r() < 0.5) dot(x + l * 0.5, y, 26, 'rgba(0,0,0,.18)');
  } else if (kind === 'vent') {
    r() < 0.5 ? tiles() : wall(); const w = R(200, 290), h = R(130, 190), n = I(6, 10); g.fillStyle = hsl(40, 6, 90); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 8); g.fill(); g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 3; g.stroke();
    for (let i = 0; i < n; i++) { const y = -h / 2 + 18 + i * (h - 34) / n; box(-w / 2 + 18, y, w - 36, (h - 34) / n * 0.55, hsl(35, 8, 30)); } for (let i = 0; i < 420; i++) { const x = R(-w / 2, w / 2), y = R(-h / 2, h / 2); dot(x, y, R(2, 7), hsl(R(28, 45), R(8, 20), R(34, 58), 0.55), R(1.5, 5)); } for (let i = 0; i < 34; i++) { g.strokeStyle = hsl(35, 10, 40, 0.7); g.lineWidth = 2; const x = R(-w / 2, w / 2), y = R(-h / 2, h / 2); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + R(-10, 10), y + 14, x + R(-14, 14), y + R(16, 30)); g.stroke(); }
  } else if (kind === 'ac') {
    box(-500, -400, 1000, 470, hsl(R(200, 220), R(20, 55), R(62, 84))); box(-500, 70, 1000, 400, hsl(30, 5, R(46, 64))); const w = R(230, 300), h = R(170, 215); g.fillStyle = hsl(40, 6, R(78, 90)); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 10); g.fill(); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 3; g.stroke();
    const fx = -w / 5, a = h * 0.36; dot(fx, 0, a, '#2b2f36'); g.strokeStyle = '#8b9099'; g.lineWidth = 3; for (let i = 1; i < 5; i++) { g.beginPath(); g.arc(fx, 0, a * i / 4.4, 0, 7); g.stroke(); } const s = R(0, 2); for (let k = 0; k < 4; k++) { g.save(); g.translate(fx, 0); g.rotate(s + k * 1.57); dot(a * 0.45, 0, a * 0.42, 'rgba(120,128,140,.85)', a * 0.15); g.restore(); }
    for (let i = 0; i < 13; i++) box(w * 0.18, -h / 2 + 20 + i * (h - 40) / 13, w * 0.24, 4, 'rgba(0,0,0,.4)'); for (let i = 0; i < 90; i++) { const x = w * R(0.12, 0.5), y = h * R(-0.5, 0.52); dot(x, y, R(5, 17), `rgba(${I(228, 250)},${I(243, 253)},255,.7)`, R(4, 13)); } for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(225,244,255,.95)'; const x = w * R(0.14, 0.48); g.beginPath(); g.moveTo(x - 6, h / 2 - 8); g.lineTo(x + 6, h / 2 - 8); g.lineTo(x, h / 2 + R(14, 44)); g.fill(); }
  } else if (kind === 'alarm') {
    r() < 0.6 ? tiles() : wall(); const bx = R(-70, 50), by = R(-90, -60), dx = bx + R(-30, 60), dy = by + R(105, 165), a = R(50, 68); dot(bx, by, a * 0.8, hsl(40, 8, 80), a * 0.5); dot(bx, by, a * 0.4, '#3a3a3c', a * 0.24);
    for (const c of ['#c8322b', '#1f1f22', '#d9d9dc']) { g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.moveTo(bx + R(-12, 12), by); g.bezierCurveTo(bx + R(-60, 60), by + 50, dx + R(-60, 60), dy - 60, dx + R(-10, 10), dy - a * 0.4); g.stroke(); } dot(dx + 6, dy + 8, a, 'rgba(0,0,0,.22)', a * 0.78); dot(dx, dy, a, hsl(40, 12, 95), a * 0.76); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.beginPath(); g.ellipse(dx, dy, a, a * 0.76, 0, 0, 7); g.stroke(); dot(dx, dy, a * 0.52, hsl(40, 6, 80), a * 0.38); for (let i = 0; i < 9; i++) { const t = i / 9 * 6.28; dot(dx + Math.cos(t) * a * 0.74, dy + Math.sin(t) * a * 0.55, 4, '#55555a'); } dot(dx + a * 0.2, dy, 5, '#e0322b');
  } else if (kind === 'light') {
    tiles(); const w = R(270, 340), h = R(130, 170); box(-w / 2, -h / 2, w, h, hsl(40, 5, 74)); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 5; g.strokeRect(-w / 2, -h / 2, w, h); const n = I(3, 4), ok = r() < 0.5 ? I(0, n - 1) : -1; box(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, hsl(40, 8, 46));
    for (let i = 0; i < n; i++) { const y = -h / 2 + h * (i + 0.5) / n; if (i === ok) glow(0, y, 90, 'rgba(255,252,225,.5)', 'rgba(255,252,225,0)'); box(-w / 2 + 20, y - 8, w - 40, 16, i === ok ? '#fffbe6' : hsl(35, 10, R(58, 68))); if (i !== ok) for (const e of [-1, 1]) { const q = g.createLinearGradient(e * (w / 2 - 20), 0, e * (w / 2 - 76), 0); q.addColorStop(0, 'rgba(15,12,10,.95)'); q.addColorStop(1, 'rgba(15,12,10,0)'); g.fillStyle = q; g.fillRect(e < 0 ? -w / 2 + 20 : w / 2 - 76, y - 8, 56, 16); } }
  } else {
    wall(); for (let i = 0, n = I(2, 7); i < n; i++) { const c = hsl(R(0, 360), R(10, 75), R(20, 85)); r() < 0.5 ? dot(R(-200, 200), R(-140, 140), R(16, 90), c, R(16, 80)) : box(R(-240, 160), R(-170, 110), R(30, 190), R(24, 150), c); }
  }
  g.restore();
  // Light, shadow and grain, like a phone picture taken indoors.
  const q = g.createLinearGradient(R(0, W), 0, R(0, W), H); q.addColorStop(0, `rgba(255,248,235,${R(0, 0.25)})`); q.addColorStop(1, `rgba(10,10,20,${R(0.02, 0.38)})`); g.fillStyle = q; g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72); v.addColorStop(0, 'transparent'); v.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
}

// Shrinks a picture to what the network looks at: 48 by 36 points, 3 colors.
export const SIZE = [36, 48];
export function pixels(src) {
  const [h, w] = SIZE, half = document.createElement('canvas'), c = document.createElement('canvas');
  half.width = w * 4; half.height = h * 4; c.width = w; c.height = h;
  const a = half.getContext('2d'), b = c.getContext('2d', { willReadFrequently: true }); a.drawImage(src, 0, 0, w * 4, h * 4); b.imageSmoothingQuality = 'high';
  const d = a.getImageData(0, 0, w * 4, h * 4).data, x = new Float32Array(h * w * 3);
  for (let i = 0; i < h * 4; i++) for (let j = 0; j < w * 4; j++) for (let k = 0; k < 3; k++) x[((i >> 2) * w + (j >> 2)) * 3 + k] += d[(i * w * 4 + j) * 4 + k] / 16 / 255 - 0.5 / 16;
  return x;
}
