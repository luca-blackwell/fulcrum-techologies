// The small card next to whatever you clicked: a machine, a shelf or an order.
import { MACHINES, ITEMS, MODELS } from './data.js';
import { app, actions, $, shown, nowWall, isDown, kindOf } from './state.js';
import { personAt, life, serial } from './trace.js';
import { compact, esc, money, num, when, clamp } from './util.js';

const el = $('#card');
const X = '<button class="x" data-x aria-label="Close">×</button>';

const jobAt = (m, t) => {
  const { st, plan } = shown();
  return st.ops.findIndex((_, i) => plan.mach[i] === m && plan.start[i] <= t && plan.end[i] > t);
};

function open(kind, id, html) {
  app.card = { kind, id };
  el.innerHTML = X + html; el.hidden = false; $('#hint').hidden = true;
}

export function machineCard(m) {
  const { st, plan } = shown(), M = MACHINES[m], i = jobAt(m, app.t), broken = isDown(m);
  app.scene.view.pick = m;
  let line = 'Waiting for its next job.', who = '';
  const ill = app.health?.m === m && !broken && !app.showAlt;
  if (broken && app.down.get(m)[2]) line = `Being repaired, as planned. Back ${when(st.cal.wall(app.down.get(m)[1]))}.`;
  else if (broken) line = `Broken. Fixed by ${when(st.cal.wall(app.down.get(m)[1]))}.`;
  else if (i >= 0) {
    const o = st.ops[i], done = Math.floor(o.qty * (app.t - plan.start[i]) / (plan.end[i] - plan.start[i]));
    who = personAt(plan.seat[i], nowWall());
    line = `Working on ${o.qty} for <b>${esc(st.orders[o.order].customer)}</b>. ${done} done. ${esc(who)} is running it.`;
  }
  const sick = i >= 0 ? `<button class="lk" data-sick="${plan.seat[i]}">Send ${esc(who.split(' ')[0])} home sick</button>` : '';
  open('machine', m, `<h2>${esc(M.name)}</h2><p class="m">${esc(kindOf(m).does)}.</p><p>${line}</p>${ill ? '<p class="warnl"><b>It’s shaking more than it should.</b> <button class="lk" data-health>See how long it will last</button></p>' : ''}
    ${broken || app.showAlt ? '' : `<button class="btn red" data-break="${m}">Break it</button>${sick}`}`);
  placeBeside(M.x, 3, M.z);
}

export function itemCard(it) {
  const { st, plan } = shown(), I = ITEMS[it], now = nowWall();
  let stock = 0, next = -1;
  st.lots.forEach((l, i) => {
    if (l.item !== it) return;
    if (l.wall <= now) stock += l.qty; else if (next < 0 || l.wall < st.lots[next].wall) next = i;
  });
  st.ops.forEach((_, i) => { if (plan.use[i] && plan.start[i] <= app.t) for (const [l, q] of plan.use[i]) if (st.lots[l].item === it) stock -= q; });
  open('item', it, `<h2>${esc(I.name)}</h2><p class="m">From ${esc(I.supplier)}.</p>
    <p><b>${num(stock)}</b> on the shelf. ${next >= 0 ? `${num(st.lots[next].qty)} more arrive ${when(st.lots[next].wall)}.` : 'No more on order.'}</p><p class="m" id="dry"></p>
    ${next >= 0 && !app.showAlt ? `<button class="btn red" data-delay="${next}">Delay the truck two days</button>` : ''}<button class="lk" data-find>Find a bad batch</button>`);
  import('./numbers.js').then(({ runsOut }) => { const at = runsOut(st, plan, it, app.t), p = $('#dry'); if (p && app.card?.id === it) p.textContent = at === Infinity ? 'Enough for every order we have.' : `Without another truck, it runs out ${when(st.cal.wall(at))}.`; }).catch(() => { /* offline */ });
  placeBeside(-31.5, 3, -12 + it * 5.4);
}

export function orderCard(k, unit = 0) {
  const { st, plan } = shown(), o = st.orders[k], end = st.cal.end(plan.fin[k]);
  app.sel = k; app.scene.view.pick = -1; app.gantt.focus = app.scene.view.focus = k; actions.orders();
  const pumps = Array.from({ length: o.qty }, (_, i) => `<option value="${i}"${i === unit ? ' selected' : ''}>${serial(o, i)}</option>`).join('');
  const steps = life(st, plan, k, unit, app.t).map((s) => `<li><span>${when(s.wall)}</span><b>${esc(s.part)}, ${esc(s.machine.toLowerCase())}</b>
    <small>${esc(s.who)}${s.lots.length ? ' · batch ' + s.lots.map((x) => esc(st.lots[x].id)).join(', ') : ''}</small></li>`).join('');
  open('order', k, `<h2>${esc(o.customer)}</h2><p class="m">${num(o.asked ?? o.qty)} ${esc(o.product || MODELS[o.model].name)} · due ${when(o.due)}</p>${o.asked > o.qty ? `<p class="m">Simulated here as ${o.qty}.</p>` : ''}
    <p>${app.late.has(k) ? `<b class="red">Ready ${when(end)}.</b> Late fee ${money((end - o.due) / 1440 * o.pen)}.` : `Ready ${when(end)}.`}</p>
    <p class="m" id="why"></p>
    <div class="ps"><label for="pn">Pump</label><select id="pn">${pumps}</select><small>Every pump keeps its own history.</small></div>
    <ol class="life">${steps || '<li><b>Not started yet</b></li>'}</ol>`);
  el.classList.add('tall'); el.style.left = el.style.top = '';
  import('./why.js').then(({ why }) => { const p = $('#why'); if (p && app.sel === k) p.textContent = why(st, plan, k); }).catch(() => { /* offline: the card works without it */ });
  $('#pn').onchange = (e) => orderCard(k, Number(e.target.value));
}

// Put the card next to a point on the floor, clear of the lists on both sides.
function placeBeside(x, y, z) {
  el.classList.remove('tall');
  if (compact()) { el.style.left = el.style.top = ''; return; }
  const p = app.scene.project(x, y, z), w = $('#app').clientWidth, h = $('#app').clientHeight;
  const left = p.x + 360 > w - 300 ? p.x - 350 : p.x + 60;
  el.style.left = clamp(left, 240, w - 320) + 'px';
  el.style.top = clamp(p.y - 90, 164, Math.max(164, h - 300)) + 'px';
}

export function closeCard() {
  el.hidden = true; app.card = null; app.sel = null; app.scene.view.pick = -1;
  if (app.scene.view.focus >= 0) { app.gantt.focus = app.scene.view.focus = -1; actions.orders(); }
}

el.onclick = (e) => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.x != null) closeCard();
  else if (d.break) actions.disrupt({ kind: 'machine', m: Number(d.break) });
  else if (d.sick) actions.disrupt({ kind: 'person', s: Number(d.sick) });
  else if (d.health != null) { closeCard(); actions.openPanel('health'); }
  else if (d.delay) actions.disrupt({ kind: 'delivery', lot: Number(d.delay) });
  else if (d.find != null) { const item = app.card.id; closeCard(); actions.openPanel('recall', { item }); }
};
