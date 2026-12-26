// Charts under a scene: rows of lines over colored phases, and one line for now.
// What has not happened yet is only hinted at.
const FONT = 'Inter, system-ui, sans-serif';
export function drawChart(cv, C, t, small) {
  const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1); if (!w || !h) return;
  if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
  const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
  const L = small ? 58 : 86, R = w - (small ? 8 : 54), rows = small ? C.rows.slice(-1) : C.rows, H = (h - 18) / rows.length, X = s => L + s / C.length * (R - L), x = X(t);
  const say = (s, px, py, c, size = 11, align = 'left', bold) => { g.font = `${bold ? 600 : 500} ${size}px ${FONT}`; g.fillStyle = c; g.textAlign = align; g.fillText(s, px, py); };
  rows.forEach((r, i) => {
    const y0 = i * H + 3, y1 = (i + 1) * H - 4, Y = v => y1 - Math.max(0, Math.min(1.04, v / r.max)) * (y1 - y0 - 3);
    g.fillStyle = 'rgba(255,255,255,.025)'; g.fillRect(L, y0, R - L, y1 - y0);
    for (const b of C.bands) { g.fillStyle = b.color; g.fillRect(X(b.from), y0, X(b.to + C.step) - X(b.from), y1 - y0); g.font = `500 10.5px ${FONT}`; if (!i && b.name && X(b.to) - X(b.from) > g.measureText(b.name).width + 8) say(b.name, X(b.from) + 6, y0 + 12, 'rgba(238,241,244,.72)', 10.5); }
    g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, Math.round(Y(r.max / 2)) + 0.5); g.lineTo(R, Math.round(Y(r.max / 2)) + 0.5); g.stroke();
    if (r.mark) { g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(L, Y(r.mark[0])); g.lineTo(R, Y(r.mark[0])); g.stroke(); g.setLineDash([]); }
    say(r.name, 0, y0 + 13, '#eef1f4', 12, 'left', true); say(r.unit, 0, y0 + 27, '#8a929b', 10.5);
    for (const [, color, D] of r.lines) for (const past of [false, true]) {
      g.save(); g.beginPath(); g.rect(past ? L : x, y0 - 2, past ? x - L : R - x, H); g.clip(); g.globalAlpha = past ? 1 : 0.22; g.strokeStyle = color; g.lineWidth = past ? 1.8 : 1.2; g.lineJoin = 'round'; g.beginPath(); let on = false;
      for (let j = 0; j < D.length; j += 2) { if (Number.isNaN(D[j])) { on = false; continue; } const px = X(j * C.step), py = Y(D[j]); on ? g.lineTo(px, py) : g.moveTo(px, py); on = true; } g.stroke(); g.restore();
    }
    let n = 0; for (const [, color, D] of r.lines) { const v = D[Math.min(D.length - 1, Math.round(t / C.step))]; if (Number.isNaN(v) || v == null) continue; g.fillStyle = color; g.beginPath(); g.arc(x, Y(v), 3, 0, 7); g.fill(); if (!small) say(`${v.toFixed(r.digits || 0)} ${r.unit}`, R + 8, y0 + 14 + n++ * 15, color, 12, 'left', true); }
  });
  g.fillStyle = '#fff'; g.fillRect(Math.round(x) - 0.5, 0, 1.6, h - 16);
  for (let s = 0; s <= C.length; s += (C.tick || 5) * (small ? 2 : 1)) say(`${s}`, X(s), h - 4, '#8a929b', 10, 'center'); if (!small) say(C.unit, 0, h - 4, '#8a929b', 10);
}
