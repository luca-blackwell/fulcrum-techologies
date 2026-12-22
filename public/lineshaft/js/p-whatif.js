// What if: more orders, and what is worth buying to keep up with them.
import { app, actions } from './state.js';
import { CHANGES, GROWTH } from './whatif.js';
import { bare, work } from './bench.js';
import { head } from './panels.js';
import { esc, money } from './util.js';

export function show(el, _, here) {
  actions.setPlay(false);
  const S = { growth: 10, picked: new Set() }, first = bare(app.first), known = new Map(), jobs = new Set(); let turn = 0;
  const id = (g, c) => `${g}/${[...c].sort().join()}`, round = (n) => money(Math.round(n / 100) * 100);
  const run = async (growth, changes, base) => {
    const k = id(growth, changes); if (known.has(k)) return known.get(k);
    const j = work('whatif', { s: first, ask: { growth, changes }, base }); jobs.add(j); const r = await j.catch(() => null); jobs.delete(j); if (r) known.set(k, r); return r;
  };
  el.innerHTML = head('What if', 'Try a change on a copy of the factory. The real plan stays as it is.') + `<p class="lb">If you sold this much more</p><div class="seg" role="group" aria-label="More orders">${GROWTH.map((g) => `<button data-g="${g}">${g ? `+${g}%` : 'Same'}</button>`).join('')}</div><div id="wout" aria-live="polite"></div>`;
  const out = el.querySelector('#wout');
  const draw = () => {
    if (!here()) return;
    el.querySelectorAll('[data-g]').forEach((b) => b.classList.toggle('on', Number(b.dataset.g) === S.growth));
    const base = known.get(id(S.growth, [])); if (!base) { out.innerHTML = '<p class="m">Running the whole order book again…</p>'; return; }
    if (base.perMonth < 1) { out.innerHTML = '<p class="say"><b>This factory can handle that.</b> Every order still ships on time, so there’s nothing to buy.</p>'; return; }
    const rows = CHANGES.map((c) => { const r = known.get(id(S.growth, [c.id])); return { c, r, gain: r ? base.perMonth - r.perMonth - c.month : -Infinity }; }), full = rows.every((x) => x.r); if (full) rows.sort((a, b) => b.gain - a.gain);
    const both = S.picked.size ? known.get(id(S.growth, S.picked)) : null;
    out.innerHTML = `<div class="versus w"><div><small>As it is now</small><b class="red">${round(base.perMonth)}</b><span>a month in late fees</span></div><div><small>${S.picked.size ? 'With your changes' : 'Pick changes below'}</small><b class="${both && both.perMonth < base.perMonth ? 'good' : ''}">${S.picked.size ? (both ? round(both.perMonth) : '…') : '–'}</b><span>${both ? `plus ${both.spend ? money(both.spend) : 'nothing'} a month` : '&nbsp;'}</span></div></div>
      ${both ? net(base, both) : ''}
      <ul class="wi">${rows.map(({ c, r, gain }) => `<li><button data-c="${c.id}" class="${S.picked.has(c.id) ? 'on' : ''}" aria-pressed="${S.picked.has(c.id)}"><i></i><span><b>${esc(c.name)}</b><small>${c.month ? `${money(c.month)} a month` : 'Costs effort, not money'}</small></span><em class="${r && gain > 0 ? 'gr' : ''}">${r ? (gain > 0 ? `+${round(gain)}` : 'Not worth it') : '…'}</em></button></li>`).join('')}</ul><p class="fine">On the right: what each change earns a month on its own, after paying for it. Monthly prices are round guesses. Pick several to combine them.</p>`;
  };
  const net = (base, r) => { const g = base.perMonth - r.perMonth - r.spend; return `<p class="say ${g > 0 ? '' : 'b'}">${g > 0 ? `<b>Worth it.</b> You’re ${round(g)} a month better off.` : `<b class="red">Not worth it.</b> It costs ${round(-g)} a month more than it saves.`}</p>`; };
  const go = async () => {
    const mine = ++turn, g = S.growth, live = () => mine === turn && here(); draw();
    const b = await run(g, []); if (!live() || !b) return; draw(); if (b.perMonth < 1) return;
    const base = { prio: b.prio, fees: b.fees, late: b.late };
    if (S.picked.size) { await run(g, [...S.picked], base); if (!live()) return; draw(); }
    // Two at a time, so a weak laptop stays smooth.
    const todo = CHANGES.map((c) => c.id), next = async () => { while (todo.length && live()) { await run(g, [todo.shift()], base); if (live()) draw(); } };
    await Promise.all([next(), next()]);
  };
  el.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.g) { S.growth = Number(d.g); go(); }
    if (d.c) { if (!S.picked.delete(d.c)) S.picked.add(d.c); go(); }
  };
  go();
  return () => { turn = -1; jobs.forEach((j) => j.stop()); };
}
