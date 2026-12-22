// How sure are we: the odds of every order, and a plan that holds up better.
import { app, actions } from './state.js';
import { advance, pack } from './engine.js';
import { listsOf } from './lists.js';
import { work } from './bench.js';
import { head } from './panels.js';
import { orderCard } from './cards.js';
import { esc, money, when, plural } from './util.js';

const pct = (x) => (x > 0.995 ? '100%' : `${Math.round(x * 100)}%`);
export function show(el, _, here) {
  actions.setPlay(false);
  const t = Math.max(app.t, app.st.t), st = advance(app.st, app.plan, t), book = listsOf(st, app.plan), sent = { st: pack(st), book }; let job = null, better = null;
  const intro = head('How sure are we?', 'Real jobs run long and machines jam. This runs the plan through 200 uneven weeks.');
  el.innerHTML = intro + '<p class="m">Running 200 weeks…</p>';
  const draw = (o, note) => {
    const list = st.orders.map((x, k) => ({ x, k, p: o.on[k] })).filter(({ k }) => app.plan.fin[k] > t && o.sure[k]).sort((a, b) => a.p - b.p || a.x.due - b.x.due), shaky = list.filter((r) => r.p < 0.95), known = o.sure.filter((x, k) => !x && app.plan.fin[k] > t).length;
    el.innerHTML = intro + `<div class="big3 two"><div><b>${pct(o.clean)}</b><small>of weeks have no ${known ? 'other ' : ''}late order</small></div><div><b>${money(o.cost)}</b><small>average late fees</small></div></div>
      <p class="say ${shaky.length ? 'b' : ''}">${shaky.length ? `<b>${esc(shaky[0].x.customer)} is the one to watch.</b> It makes its truck ${pct(shaky[0].p)} of the time.` : `<b>Every ${known ? 'other ' : ''}order is close to certain.</b>`}${known ? ` ${plural(known, 'order')} will be late either way.` : ''}</p>
      <div id="sf">${note}</div><ul class="od">${list.slice(0, 12).map(({ x, k, p }) => `<li><button data-ord="${k}"><b>${esc(x.customer)}</b><small>${when(x.due)}</small><u><i class="${p < 0.5 ? 'r' : p < 0.9 ? 'o' : ''}" style="width:${p * 100}%"></i></u><em>${pct(p)}</em></button></li>`).join('')}</ul><p class="fine">Nobody replans in these weeks, so real life with Lineshaft does better.</p>`;
  };
  let was = null;
  job = work('odds', { ...sent, runs: 200 });
  job.then((o) => { if (!o || !here()) return; was = o; draw(o, o.cost < 1 ? '' : '<button class="btn dark w" data-safer>Find a safer plan</button>'); }).catch(() => {});
  const look = () => {
    el.querySelector('#sf').innerHTML = '<p class="m" id="sp">Looking for a plan with more room in it…</p>';
    job = work('safer', sent, (k) => { const p = el.querySelector('#sp'); if (p && here()) p.textContent = `Judging every plan on 30 uneven weeks… ${Math.round(k * 100)}%`; });
    job.then((r) => {
      if (!r || !here()) return;
      // It has to do better on weeks it was not tuned on. Otherwise keep what we have.
      if (r.odds.cost > r.was.cost * 0.95) { draw(was, '<p class="say"><b>This plan is hard to beat.</b> Nothing safer turned up.</p>'); return; }
      better = r; const up = r.odds.clean - r.was.clean;
      draw(was, `<div class="versus w"><div><small>This plan</small><b>${money(r.was.cost)}</b><span>${pct(r.was.clean)} of weeks clean</span></div><div><small>Safer plan</small><b class="good">${money(r.odds.cost)}</b><span>${pct(r.odds.clean)} of weeks clean</span></div></div><p class="fine">Average late fees over 200 weeks the search never saw.${up < 0 ? ' Fewer clean weeks, but the bad ones are much milder.' : ''}</p><button class="btn dark w" data-use>Use the safer plan</button>`);
    }).catch(() => { if (here()) draw(was, ''); });
  };
  el.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.safer != null) look();
    else if (d.ord) orderCard(Number(d.ord));
    else if (d.use != null && better) { actions.follow(better.seq, 'Switched to a safer plan'); actions.closePanel(); actions.toast('The safer plan is running.'); }
  };
  return () => job?.stop();
}
