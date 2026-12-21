// Link chart: entities the system has seen, and why they are connected.
// Nodes appear as the night goes on; a small force layout keeps it tidy.

import { SIM } from './engine.js';
import { SUSPECT_PLATE } from './world.js';

const C = { drone: '#ff5a4e', vehicle: '#ffb547', signal: '#ff8fa0', ai: '#a99bff', ours: '#7cc4ff', hist: '#8a929b', case: '#eef1f4' };
function model(t) {
  const ev = k => SIM.events.find(e => e.kind === k || e.text.startsWith(k));
  const at = k => { const e = ev(k); return e ? e.t : Infinity; };
  const nodes = [
    { id: 'trk', label: 'TRK-0107', sub: 'quadcopter', c: C.drone, t: at('track') },
    { id: 'rf', label: '7F:2C:91', sub: 'control link', c: C.signal, t: at('RF-1 hears') },
    { id: 'pilot', label: 'Pilot location', sub: 'RF bearings', c: C.signal, t: at('pilot') },
    { id: 'suv', label: SUSPECT_PLATE, sub: 'gray SUV', c: C.vehicle, t: at('plate') },
    { id: 'case', label: 'SEN-1042', sub: 'case', c: C.case, t: at('fence') },
    { id: 'h1', label: 'Dec 18 · C-9', sub: `plate ${SUSPECT_PLATE}`, c: C.hist, t: SIM.linkedAt ?? Infinity },
    { id: 'h2', label: 'Dec 18 · RF-2', sub: 'same controller', c: C.hist, t: SIM.linkedAt ?? Infinity },
    { id: 'd2', label: 'D-2', sub: 'our escort', c: C.ours, t: at('D-2 launched') },
    { id: 's12', label: 'Sheriff 12', sub: 'traffic stop', c: C.ours, t: SIM.vStopped ?? Infinity },
  ];
  const edges = [
    ['trk', 'rf', 'same time', at('RF-1 hears')], ['rf', 'pilot', 'bearings cross', at('pilot')], ['pilot', 'suv', 'within 70 m', SIM.linkedAt ?? Infinity, true],
    ['trk', 'case', 'crossed fence', at('fence')], ['suv', 'h1', 'same plate', SIM.linkedAt ?? Infinity, true], ['rf', 'h2', 'same serial', SIM.linkedAt ?? Infinity, true],
    ['h1', 'h2', '9 min apart', SIM.linkedAt ?? Infinity, true], ['d2', 'trk', 'followed', at('D-2 launched')], ['d2', 'suv', 'followed', SIM.landedAt ?? 50], ['s12', 'suv', 'stopped', SIM.vStopped ?? Infinity], ['suv', 'case', 'subject', SIM.linkedAt ?? Infinity],
  ];
  return { nodes: nodes.filter(n => n.t <= t), edges: edges.filter(e => e[3] <= t) };
}

const pos = new Map();
export function drawGraph(cv, t) {
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  const W = r.width, H = r.height, dpr = devicePixelRatio;
  if (cv.width !== Math.round(W * dpr)) { cv.width = W * dpr; cv.height = H * dpr; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const { nodes, edges } = model(t);
  if (!nodes.length) { g.fillStyle = '#5c646d'; g.font = '12px Inter'; g.textAlign = 'center'; g.fillText('No entities yet', W / 2, H / 2); return; }
  nodes.forEach((n, i) => { if (!pos.has(n.id)) { const a = i * 2.4; pos.set(n.id, { x: W / 2 + Math.cos(a) * 80, y: H / 2 + Math.sin(a) * 60, vx: 0, vy: 0 }); } });
  // a few relaxation steps per frame
  for (let it = 0; it < 3; it++) {
    for (const a of nodes) {
      const pa = pos.get(a.id);
      for (const b of nodes) {
        if (a === b) continue;
        const pb = pos.get(b.id), dx = pa.x - pb.x, dy = pa.y - pb.y, d2 = Math.max(80, dx * dx + dy * dy);
        pa.vx += dx / d2 * 260; pa.vy += dy / d2 * 260;
      }
      pa.vx += (W / 2 - pa.x) * 0.012; pa.vy += (H / 2 - pa.y) * 0.02;
    }
    for (const [a, b] of edges) {
      const pa = pos.get(a), pb = pos.get(b);
      if (!pa || !pb) continue;
      const dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy) || 1, k = (d - 105) * 0.03;
      pa.vx += dx / d * k; pa.vy += dy / d * k; pb.vx -= dx / d * k; pb.vy -= dy / d * k;
    }
    for (const n of nodes) { const p = pos.get(n.id); p.vx *= 0.6; p.vy *= 0.6; p.x = Math.max(50, Math.min(W - 50, p.x + p.vx)); p.y = Math.max(24, Math.min(H - 28, p.y + p.vy)); }
  }
  g.font = '10px "JetBrains Mono", monospace'; g.textAlign = 'center';
  for (const [a, b, label, , ai] of edges) {
    const pa = pos.get(a), pb = pos.get(b);
    if (!pa || !pb) continue;
    g.strokeStyle = ai ? 'rgba(169,155,255,.8)' : 'rgba(255,255,255,.22)';
    g.setLineDash(ai ? [4, 3] : []);
    g.lineWidth = ai ? 1.5 : 1;
    g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
    g.setLineDash([]);
    g.fillStyle = ai ? '#c9c0ff' : '#8a929b';
    g.fillText(label, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2 - 4);
  }
  for (const n of nodes) {
    const p = pos.get(n.id);
    g.fillStyle = '#0b0e12'; g.strokeStyle = n.c; g.lineWidth = 2;
    g.beginPath(); g.arc(p.x, p.y, 7, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#eef1f4'; g.font = '600 11px Inter'; g.fillText(n.label, p.x, p.y + 20);
    g.fillStyle = '#8a929b'; g.font = '10px Inter'; g.fillText(n.sub, p.x, p.y + 32);
  }
}
