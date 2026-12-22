// After a job was moved by hand: what it costs, and two ways to go on.
import { MODELS, ROUTE, MACHINES } from './data.js';
import { app, actions, $ } from './state.js';
import { pack } from './engine.js';
import { follow } from './lists.js';
import { work } from './bench.js';
import { esc, money, plural } from './util.js';

const el = $('#sheet');
let now = null; // the move being decided

const late = (r) => (r.late ? `<span class="red">${plural(r.late, 'order')} late</span>` : 'Every order on time');
const opt = (id, title, say, r, best) => `<article class="opt${best ? ' best' : ''}"><div class="oth"><h3>${title}</h3></div><p>${say}</p><b class="tot">${money(r.fees)}</b><ul><li>${late(r)}</li></ul><button class="btn ${best ? 'dark' : 'light'}" data-mv="${id}">${id === 'undo' ? 'Put it back' : 'Use this'}</button></article>`;

export async function dropped(g) {
  const o = g.st.ops[g.i], od = g.st.orders[o.order], what = `${od.customer}’s ${ROUTE[o.step].part.toLowerCase()} job`, was = { fees: g.plan.fees, late: g.plan.fees > 0.5 ? g.plan.late : 0 }, mine = now = { ...g, what };
  const extra = g.res.fees - g.plan.fees, name = MACHINES[g.m].name.toLowerCase();
  el.hidden = false; el.className = 'sheet glass';
  const head = `<div><h2>You moved ${esc(what)}</h2><p>${o.qty} ${esc(od.product || MODELS[od.model].name)} on ${esc(name)}. ${extra < 1 ? (extra < -1 ? `That saves <b>${money(-extra)}</b>.` : 'It costs nothing, and nobody else is late because of it.') : `Everything behind it slides, and that costs <b class="red">${money(extra)}</b>.`}</p></div>`;
  if (extra < 1) { el.innerHTML = `<div class="sh">${head}<div class="row"><button class="btn light" data-mv="undo">Put it back</button><button class="btn dark" data-mv="keep">Keep it</button></div></div>`; return; }
  el.innerHTML = `<div class="sh">${head}</div><p class="foot" id="mvp">Looking for a way to keep your move and lose less…</p>`;
  mine.job = work('around', { st: pack(g.st), seq: g.seq, turn: g.turn, i: g.i, m: g.m, before: g.before }, (k) => { if (now === mine && $('#mvp')) $('#mvp').textContent = `Keeping your move and trying other orders around it… ${Math.round(k * 100)}%`; });
  const r = await mine.job.catch(() => null); if (now !== mine || el.hidden) return;
  mine.fixed = r && r.cost < g.res.cost - 1 ? { seq: r.seq, res: follow(g.st, r.seq, g.turn) } : null;
  const f = mine.fixed;
  el.className = 'sheet glass ready';
  el.innerHTML = `<div class="sh">${head}</div><div class="opts">${f ? opt('fixed', 'Keep it, fix the rest', 'Your move stays. The other jobs make room for it.', f.res, true) : ''}${opt('keep', 'Keep it as it is', 'Only this job moves. The rest slides.', g.res, !f)}${opt('undo', 'Put it back', 'The plan as it was.', was)}</div>`;
}
export function act(a) {
  const m = now; now = null; if (!m) return; m.job?.stop(); el.hidden = true;
  if (a === 'undo') return;
  const pick = a === 'fixed' ? m.fixed : m;
  actions.follow(pick.seq, `Moved ${m.what} by hand${a === 'fixed' ? ' and let Lineshaft fix the rest' : ''}`);
  actions.toast(a === 'fixed' ? 'Your move is in, and the rest of the week made room.' : 'Your move is in the plan.', 'dark');
}
