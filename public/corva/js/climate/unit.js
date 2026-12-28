// The air conditioner on the hotel room's wall: a photo made with AI, with its
// display and light on top, and the air coming out of it drawn on a canvas. They
// only show what the room model says: how hard it works, how cold the air is and
// which way it points. Positions are shares of the photo (css: .cu-ph).

export const unitView = `<div class="cu-room" aria-hidden="true"><div class="cu-ph"><img src="/corva/film/room.webp" alt="" width="1280" height="960"><canvas id="c-air"></canvas><i class="cu-led"></i><b class="cu-num"></b></div></div><div class="cu-sp"></div>`;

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
    const wide = W * 0.5, lean = swing ? Math.sin(t * 0.9) * 0.34 : 0, n = Math.round(N * (0.35 + 0.65 * strong));
    const at = (b, p) => { const u = b.x - 0.5; return [W / 2 + u * wide * (1 + p * 0.42) + lean * p * p * H * 0.75 + Math.sin(p * 5 + b.x * 19 + t * 1.3) * 5 * p, p * H]; };
    const glow = g.createRadialGradient(W / 2, 0, 4, W / 2, 0, H); glow.addColorStop(0, `rgba(${c},${(0.2 * strong).toFixed(3)})`); glow.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const b = bits[i]; b.p += dt * b.v * (0.22 + strong * 0.62); if (b.p > 1.1) b.p -= 1.1;
      const len = 0.16 + strong * 0.2, end = Math.min(1, b.p), from = Math.max(0, b.p - len); if (from >= end) continue;
      const reach = 0.45 + 0.55 * strong, fade = Math.max(0, 1 - (b.p / reach) ** 2) * Math.min(1, b.p * 9); if (fade <= 0) continue;
      g.strokeStyle = `rgba(${c},${(fade * (0.16 + 0.3 * strong)).toFixed(3)})`; g.lineWidth = b.w; g.beginPath();
      for (let k = 0; k <= 7; k++) { const [x, y] = at(b, from + ((end - from) * k) / 7); k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
  };
}
