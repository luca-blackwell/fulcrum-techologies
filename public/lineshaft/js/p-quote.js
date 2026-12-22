// Quote an order: every date for the next days, what it costs and how sure it is.
import { MODELS } from './data.js';
import { app, actions } from './state.js';
import { MAX_ORDER } from './events.js';
import { pickDate } from './quote.js';
import { bare, work } from './bench.js';
import { head } from './panels.js';
import { money, soon } from './util.js';

export function show(el, _, here) {
  actions.setPlay(false);
  const S = { model: 1, qty: 24 }, t = Math.max(app.t, app.st.t), now = app.st.cal.wall(t); let job = null, timer = 0;
  const at = (w) => soon(w, now).replace(/ \d+:\d+ [AP]M$/, ''), hour = (w) => soon(w, now).replace(':00', '');
  el.innerHTML = head('Quote an order', 'A customer is on the phone. What date can you promise?') + `<div class="seg" role="group" aria-label="Pump">${MODELS.map((m, i) => `<button data-model="${i}">${m.name}</button>`).join('')}</div>
    <label class="rng">How many <b id="qv"></b><input type="range" id="qr" min="1" max="${MAX_ORDER}" value="${S.qty}" aria-label="How many pumps"></label><div id="qout" aria-live="polite"></div>`;
  const out = el.querySelector('#qout');
  const row = (r, best) => `<li><button data-due="${r.due}" class="${r === best ? 'on' : ''}"><b>${at(r.due)}</b><span>${!r.made ? `<em class="red">Ready ${hour(Math.ceil(r.ready / 60) * 60)}</em>` : r.fee < 1 ? '<em>Nobody else is late</em>' : `<em class="or">Others late: ${money(r.fee)}</em>`}<u><i style="width:${Math.round(r.chance * 100)}%" class="${r.chance < 0.5 ? 'r' : r.chance < 0.9 ? 'o' : ''}"></i></u></span><small>${Math.round(r.chance * 100)}% sure</small></button></li>`;
  const draw = (rows, done) => {
    const best = done ? pickDate(rows) : null;
    out.innerHTML = `${done ? `<p class="say"><b>Say ${at(best.due)}.</b> ${best.fee < 1 ? 'It fits without making anyone late' : `It costs ${money(best.fee)} in late fees elsewhere`}, and it holds in ${Math.round(best.chance * 100)} of 100 uneven weeks.</p>` : '<p class="m">Trying it on every date…</p>'}<ul class="qd">${rows.map((r) => row(r, best)).join('')}</ul>${done ? `<p class="fine">${S.qty} × ${MODELS[S.model].name} is ${money(best.value)}. Click a date to put the order in the plan.</p>` : ''}`;
  };
  const go = () => {
    el.querySelectorAll('[data-model]').forEach((b) => b.classList.toggle('on', Number(b.dataset.model) === S.model)); el.querySelector('#qv').textContent = S.qty;
    job?.stop(); clearTimeout(timer); out.innerHTML = '<p class="m">Trying it on every date…</p>';
    timer = setTimeout(() => {
      const rows = [], mine = job = work('quote', { s: bare(app.s), t, ask: { ...S } }, (r) => { if (job === mine && here()) { rows.unshift(r); draw(rows, false); } });
      mine.then((all) => { if (all && job === mine && here()) draw(all, true); }).catch(() => { if (here()) out.innerHTML = '<p class="m">That didn’t work. Try another number.</p>'; });
    }, 180);
  };
  el.querySelector('#qr').oninput = (e) => { S.qty = Number(e.target.value); go(); };
  el.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.model) { S.model = Number(d.model); go(); }
    if (d.due) { actions.closePanel(); actions.disrupt({ kind: 'order', who: -1, model: S.model, qty: S.qty, due: Number(d.due) }, { from: 'Sales' }); }
  };
  go();
  return () => { job?.stop(); clearTimeout(timer); };
}
