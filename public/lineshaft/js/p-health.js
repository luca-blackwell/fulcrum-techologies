// Machine health: which machine is wearing out, how long it has, and the
// cheapest moment to repair it.
import { MACHINES } from './data.js';
import { app, actions, isDown } from './state.js';
import { health, LIMIT, SERVICE } from './health.js';
import { bare, work } from './bench.js';
import { head } from './panels.js';
import { esc, money, soon, the, cap } from './util.js';

// Readings as dots, the fitted curve, and the range where it reaches the limit.
function chart(h) {
  const W = 320, H = 130, x0 = 4, base = h.f.now, from = Math.max(0, base - 3600), end = base + Math.max(600, h.f.left.late) * 1.15, x = (r) => x0 + (r - from) / (end - from) * (W - 8), y = (v) => H - 6 - Math.min(LIMIT * 1.12, v) / (LIMIT * 1.12) * (H - 12);
  const dots = h.points.filter((p) => p.r >= from).map((p) => `<circle cx="${x(p.r).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="1.7"/>`).join('');
  let line = ''; for (let r = from; r <= end; r += (end - from) / 60) { const v = h.f.curve(r); line += `${line ? 'L' : 'M'}${x(r).toFixed(1)} ${y(v).toFixed(1)}`; if (v > LIMIT * 1.1) break; }
  const a = x(base + h.f.left.soon), b = x(base + h.f.left.late);
  return `<svg class="hc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vibration readings rising towards the limit"><rect x="${a.toFixed(1)}" y="0" width="${Math.max(3, b - a).toFixed(1)}" height="${H}" class="rg"/><path d="M0 ${y(LIMIT)}H${W}" class="lim"/><text x="4" y="${y(LIMIT) + 13}">It stops here</text><g class="pt">${dots}</g><path d="${line}" class="fit"/><path d="M${x(base).toFixed(1)} 0V${H}" class="now"/></svg>`;
}

export function show(el, _, here) {
  actions.setPlay(false); app.warned = true;
  const { st, plan } = app, t = Math.max(app.t, st.t), all = MACHINES.map((_, m) => health(st, plan, m, t)), ill = all.find((h) => h.warn && !isDown(h.m)), now = st.cal.wall(t);
  const at = (x) => soon(Math.round(st.cal.wall(x) / 60) * 60, now).replace(':00', ''), booked = st.windows.filter((w) => w.b > t);
  const rest = `<ul class="hl">${all.filter((h) => h !== ill).map((h) => `<li><i class="${isDown(h.m) ? 'r' : ''}"></i><b>${esc(MACHINES[h.m].name)}</b><em>${isDown(h.m) ? 'Out of order' : h.level.toFixed(1)}</em></li>`).join('')}</ul><p class="fine">Vibration in millimetres per second. Above ${LIMIT}, a machine stops itself.</p>`;
  const intro = head('Machine health', 'Every machine shakes a little. A worn one shakes more each day.');
  const plannedLine = booked.map((w) => `<p class="say"><b>${esc(cap(the(MACHINES[w.m].name)))} is booked for repair</b> ${at(w.a)}, for four hours.</p>`).join('');
  if (!ill || booked.some((w) => w.m === ill.m)) { el.innerHTML = intro + (plannedLine || '<p class="say"><b>Everything sounds healthy.</b></p>') + rest; return null; }
  const m = ill.m, name = MACHINES[m].name;
  el.innerHTML = intro + `<p class="say b"><b>${esc(cap(the(name)))} is wearing out.</b> It will probably stop between ${at(ill.soon)} and ${at(ill.late)}.</p>${chart(ill)}<div id="slot"><p class="m">Trying a repair at every hour of the week…</p></div>${rest}`;
  const rows = [], job = work('weigh', { s: bare(app.s), t, m }, (r) => rows.push(r));
  job.then((w) => {
    if (!w || !here()) return;
    const top = Math.max(...w.rows.map((r) => r.total)), best = w.best;
    el.querySelector('#slot').innerHTML = `<h3>Best time: ${at(best.at)}</h3><p class="m">Four hours and ${money(SERVICE.price)}. ${best.late < 1 ? 'No order is late because of it.' : `About ${money(best.late)} in late fees.`}${best.risk > 0.05 ? ` There’s a ${Math.round(best.risk * 100)}% chance it breaks before then.` : ''}</p>
      <div class="sl" role="img" aria-label="Expected cost of a repair at each hour">${w.rows.map((r) => `<i class="${r === best ? 'on' : r.risk > 0.5 ? 'r' : ''}" style="height:${Math.max(5, r.total / top * 100)}%" title="${at(r.at)}: ${money(r.total)}"></i>`).join('')}</div>
      <div class="slx"><span>${at(w.rows[0].at)}</span><span>${at(w.rows.at(-1).at)}</span></div><p class="fine">Expected cost of each slot. Red means it has probably broken by then. If it does and nobody acts, that’s ${money(w.broken.nothing)} in late fees.</p>
      <button class="btn dark w" data-book>Book it</button>`;
    el.querySelector('[data-book]').onclick = () => { actions.closePanel(); actions.disrupt({ kind: 'service', m, at: best.at }, { from: 'Machine health' }); };
  }).catch(() => { if (here()) el.querySelector('#slot').innerHTML = ''; });
  return () => job.stop();
}
