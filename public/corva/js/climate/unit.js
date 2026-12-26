// The air conditioner on the wall: the unit is a small SVG, the air coming out
// of it is drawn on a canvas. Both only show what the room model says: how hard
// it works, how cold the air is and which way it points.

export const unitSvg = `<svg class="cu-unit" viewBox="0 0 340 112" aria-hidden="true">
  <defs>
    <linearGradient id="cuB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#eef1f4"/><stop offset="1" stop-color="#c9d0d8"/></linearGradient>
    <linearGradient id="cuL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dfe4e9"/><stop offset="1" stop-color="#aab3bd"/></linearGradient>
    <linearGradient id="cuS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <path d="M22 78h296l-8 14a10 10 0 0 1-9 5H39a10 10 0 0 1-9-5z" fill="#0a0d11"/>
  <rect x="10" y="6" width="320" height="76" rx="17" fill="url(#cuB)"/>
  <rect x="26" y="7" width="288" height="1.600" fill="url(#cuS)"/>
  <path d="M10 60h320" stroke="#b9c1ca" stroke-width=".8"/><path d="M10 61h320" stroke="#fff" stroke-width=".8"/>
  <g class="cu-flap"><rect x="26" y="80" width="288" height="10" rx="5" fill="url(#cuL)"/></g>
  <circle class="cu-led" cx="36" cy="71" r="2.200"/>
  <text class="cu-num" x="312" y="48" text-anchor="end"></text>
</svg>`;

const N = 190;
export function makeAir(cv) {
  const g = cv.getContext('2d'), bits = Array.from({ length: N }, (_, i) => ({ x: ((i * 0.618) % 1), p: ((i * 0.377) % 1), v: 0.75 + ((i * 0.291) % 1) * 0.5, w: 0.8 + ((i * 0.713) % 1) * 1.4 }));
  let W = 0, H = 0, t = 0, strong = 0, warm = 0.5;
  const size = () => { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; if (cv.width !== Math.round(W * d)) cv.width = Math.round(W * d); if (cv.height !== Math.round(H * d)) cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0); };
  // a: how much air (0 to 1), heat: -1 icy, 0 room air, 1 hot. swing: moves side to side.
  return function draw(dt, { a, heat, swing }) {
    if (!cv.isConnected) return; size(); if (!W) return;
    t += dt; strong += (a - strong) * Math.min(1, dt * 3); warm += (heat - warm) * Math.min(1, dt * 1.6);
    g.clearRect(0, 0, W, H); if (strong < 0.02) return;
    const mix = (p, q, k) => p.map((v, i) => Math.round(v + (q[i] - v) * k)), c = warm < 0 ? mix([214, 206, 196], [150, 214, 255], -warm) : mix([214, 206, 196], [255, 158, 92], warm);
    const wide = Math.min(W * 0.86, 360) * 0.82, lean = swing ? Math.sin(t * 0.9) * 0.34 : 0, n = Math.round(N * (0.35 + 0.65 * strong));
    const at = (b, p) => { const u = b.x - 0.5; return [W / 2 + u * wide * (1 + p * 0.42) + lean * p * p * H * 0.75 + Math.sin(p * 5 + b.x * 19 + t * 1.3) * 5 * p, p * H]; };
    const glow = g.createRadialGradient(W / 2, 0, 4, W / 2, 0, H); glow.addColorStop(0, `rgba(${c},${(0.2 * strong).toFixed(3)})`); glow.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const b = bits[i]; b.p += dt * b.v * (0.22 + strong * 0.62); if (b.p > 1.1) b.p -= 1.1;
      const len = 0.16 + strong * 0.2, end = Math.min(1, b.p), from = Math.max(0, b.p - len); if (from >= end) continue;
      const reach = 0.45 + 0.55 * strong, fade = Math.max(0, 1 - (b.p / reach) ** 2) * Math.min(1, b.p * 9); if (fade <= 0) continue;
      g.strokeStyle = `rgba(${c},${(fade * (0.12 + 0.26 * strong)).toFixed(3)})`; g.lineWidth = b.w; g.beginPath();
      for (let k = 0; k <= 7; k++) { const [x, y] = at(b, from + ((end - from) * k) / 7); k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
  };
}
