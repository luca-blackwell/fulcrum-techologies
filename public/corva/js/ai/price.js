// The price advisor: chance of winning at each price, and the price that earns
// the most on average.
import { esc, fmtMoney, linesTotal } from '../data.js';
import { advise, FACTS } from './predict.js';

export function priceCard(box, q, lines, scale) {
  const a = advise(q, lines), now = linesTotal(lines), W = 520, H = 132, xs = a.curve.map((c) => c.total), lo = Math.min(...xs, now), hi = Math.max(...xs, now), top = Math.max(...a.curve.map((c) => c.earn), 1);
  const X = (v) => 8 + (v - lo) / Math.max(1, hi - lo) * (W - 16), line = (f) => a.curve.map((c, i) => `${i ? 'L' : 'M'}${X(c.total).toFixed(1)} ${f(c).toFixed(1)}`).join(''), yP = (c) => 14 + (1 - c.p) * 92, yE = (c) => 14 + (1 - Math.max(0, c.earn) / top) * 92;
  const gain = a.best.earn - a.earn, close = gain < 12 || Math.abs(a.best.total - now) < now * 0.02;
  box.innerHTML = `<div class="advice"><div class="r"><div><span class="muted">Chance of winning at ${fmtMoney(now)}</span><b class="bigp">${Math.round(a.me.p * 100)}%</b></div><span class="sp"></span><div style="text-align:right"><span class="muted">${close ? 'This price is about right' : 'Would earn the most on average'}</span><b class="bigp">${fmtMoney(close ? now : a.best.total)}</b></div></div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chance of winning falls as the price goes up"><path d="${line(yE)}L${X(a.curve.at(-1).total)} 106L${X(a.curve[0].total)} 106Z" fill="#0d948818"/><path d="${line(yE)}" fill="none" stroke="#0d9488" stroke-width="2"/><path d="${line(yP)}" fill="none" stroke="#0b0b0c" stroke-width="2"/><line x1="${X(now)}" x2="${X(now)}" y1="8" y2="108" stroke="#3b5bfd" stroke-dasharray="3 3"/><circle cx="${X(now)}" cy="${yP(a.me)}" r="4.5" fill="#3b5bfd"/>${close ? '' : `<circle cx="${X(a.best.total)}" cy="${yE(a.best)}" r="4.5" fill="#0d9488"/>`}<text x="8" y="126" font-size="11" fill="#7a7a80">${fmtMoney(lo)}</text><text x="${W - 8}" y="126" font-size="11" fill="#7a7a80" text-anchor="end">${fmtMoney(hi)}</text><text x="${Math.min(W - 60, Math.max(40, X(now)))}" y="126" font-size="11" fill="#3b5bfd" text-anchor="middle">now</text></svg>
    <div class="akey"><span><i style="background:#0b0b0c"></i>chance of winning</span><span><i style="background:#0d9488"></i>profit on average</span></div>
    <div class="whys">${a.why.slice(0, 3).map(([d, t]) => `<span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '↑' : '↓'} ${esc(t)}</span>`).join('')}</div>
    ${close ? '' : `<button type="button" class="btn sm" id="use">Use ${fmtMoney(a.best.total)}</button> <small class="muted">about ${fmtMoney(gain)} more per quote on average</small>`}
    <small class="muted" style="display:block">Learned from ${FACTS.win.trained.toLocaleString('en-US')} made-up past quotes. When it says 70%, about ${Math.round((FACTS.win.calib.find((c) => c[0] > 0.6 && c[0] < 0.8) || [0, 0.68])[1] * 100)}% were won.</small></div>`;
  const u = box.querySelector('#use'); if (u) u.onclick = () => scale(a.best.total / now);
}
export { advise };
