// The things to try beside the floor: weak spots, recall, design, your
// own orders, and the log.
import { app, actions, nowWall, isDown } from './state.js';
import { closeCard, orderCard, machineCard } from './cards.js';
import { scan } from './risk.js';
import { ITEMS, ROUTE, G, MODELS, MACHINES } from './data.js';
import { recall } from './trace.js';
import { MATERIALS, shaft, NEEDED } from './design.js';
import { search } from './planner.js';
import { advance } from './engine.js';
import { SAMPLE, LIMITS } from './csv.js';
import { fromFile, fromText } from './own.js';
import { pInbox } from './messages.js';
import { esc, money, num, when, plural } from './util.js';

// These screens are only fetched when somebody opens them.
const LAZY = { health: () => import('./p-health.js'), quote: () => import('./p-quote.js'), whatif: () => import('./p-whatif.js'), floor: () => import('./p-floor.js'), numbers: () => import('./p-numbers.js'), odds: () => import('./p-odds.js') };

const el = document.querySelector('#panel');
const $ = (s) => el.querySelector(s);
let open = null, S = {}, stop = null;
const mark = (m) => actions.mark(m);
export const head = (t, p) => `<button class="x" data-x aria-label="Close">×</button><h2>${t}</h2><p class="m">${p}</p>`;

export function openPanel(name, arg = {}) {
  if (open === name && !Object.keys(arg).length) return closePanel();
  leave(); app.scene.aside(true); open = name; S = {}; el.hidden = false; el.scrollTop = 0; el.onclick = null; el.className = 'panel glass p-' + name;
  const inMenu = document.querySelector(`#tools [data-tool="${name}"]`) ? name : 'more';
  document.querySelectorAll('#tools button').forEach((b) => b.classList.toggle('on', b.dataset.tool === inMenu));
  if (LAZY[name]) return lazy(name, arg);
  ({ weak: pWeak, recall: pRecall, design: pDesign, own: pOwn, log: pLog, inbox: pInbox, more: pMore })[name](arg);
}
// show(el, arg, here) draws the screen. here() says if it is still the one open.
// It may return a function that stops whatever it left running.
async function lazy(name, arg) {
  const mine = S, here = () => open === name && mine === S; el.innerHTML = '<button class="x" data-x aria-label="Close">×</button><p class="m">One moment…</p>';
  try { const { show } = await LAZY[name](); if (here()) stop = show(el, arg, here) || null; } catch { if (here()) el.innerHTML = head('That didn’t load', 'Check your connection and open it again.'); }
}

// ---------------------------------------------------------------- the rest of the menu
const REST = [
  ['odds', 'How sure are we?', 'The odds of every order leaving on time'], ['weak', 'Weak spots', 'What it costs if each machine breaks now'],
  ['storm', 'Worst week', 'Five problems, one after another'], ['recall', 'Find a bad part', 'Follow one batch to every customer'],
  ['design', 'Change the design', 'See everything one part touches'], ['own', 'Use your own orders', 'Your order list, in this factory'], ['log', 'Decision log', 'Who decided what'],
];
function pMore() { el.innerHTML = head('More', 'Other things to try.') + `<ul class="more">${REST.map(([id, t, p]) => `<li><button data-tool="${id}"><b>${t}</b><small>${p}</small></button></li>`).join('')}</ul>`; el.onclick = (e) => { const b = e.target.closest('[data-tool]'); if (b) actions.tool(b.dataset.tool); }; }
function leave() { stop?.(); stop = null; app.risk = null; mark(null); app.scene.aside(false); }
export function closePanel() { open = null; el.hidden = true; leave(); document.querySelectorAll('#tools button.on').forEach((b) => b.classList.remove('on')); }
export function panelTick() { if (open === 'recall' && S.lot != null) showRecall(); }
el.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) closePanel(); });

// ---------------------------------------------------------------- weak spots
// What each machine would cost if it broke right now, before anything has.
function pWeak() {
  actions.setPlay(false);
  const rows = new Map(); app.risk = rows; let done = false;
  const draw = () => {
    const list = [...rows.values()].sort((a, b) => b.nothing - a.nothing), top = Math.max(1, list[0]?.nothing || 1);
    el.innerHTML = head('Weak spots', 'What it costs if a machine breaks right now.') + (done && list.length ? `<p class="say b"><b>${esc(MACHINES[list[0].m].name)} is the one to worry about.</b> ${money(list[0].nothing)} if nobody acts, about ${money(list[0].best)} with the right plan.</p>` : `<p class="m">Breaking all ${MACHINES.length} machines, one at a time…</p>`)
      + `<ul class="wk">${list.map((r) => `<li><button data-m="${r.m}"><span><b>${esc(MACHINES[r.m].name)}</b><em>${r.nothing < 1 ? 'No cost' : money(r.nothing)}</em></span><u><i style="width:${r.nothing / top * 100}%"></i><i class="g" style="width:${r.best / top * 100}%"></i></u></button></li>`).join('')}</ul>
      ${done ? '<p class="fine"><i class="dot r"></i>Nobody acts &nbsp; <i class="dot g"></i>With the best plan. Click one to break it.</p>' : ''}`;
  };
  el.onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { const m = Number(b.dataset.m); closePanel(); machineCard(m); } };
  draw();
  stop = scan(app.s, Math.max(app.t, app.st.t), isDown, (r) => { rows.set(r.m, r); draw(); }, () => { done = true; draw(); });
}

// ---------------------------------------------------------------- one bad batch
function pRecall({ lot, item }) {
  const { st } = app, now = nowWall();
  S.item = item ?? (lot != null ? st.lots[lot].item : 0);
  const pickLot = () => { const l = st.lots.map((x, i) => [x, i]).filter(([x]) => x.item === S.item && x.wall <= now).sort((a, b) => b[0].wall - a[0].wall); return (l[1] || l[0] || [null, null])[1]; };
  S.lot = lot ?? pickLot();
  el.innerHTML = head('Find a bad part', 'Pick a batch. Everything made from it lights up.') + `<div class="seg" role="group" aria-label="Item">${ITEMS.map((x, i) => `<button data-item="${i}">${esc(x.name)}</button>`).join('')}</div><div class="chips" id="lots"></div><div id="rout"></div>`;
  const draw = () => {
    el.querySelectorAll('[data-item]').forEach((b) => b.classList.toggle('on', Number(b.dataset.item) === S.item));
    $('#lots').innerHTML = st.lots.map((l, i) => [l, i]).filter(([l]) => l.item === S.item && l.wall <= now).map(([l, i]) => `<button data-lot="${i}" class="${i === S.lot ? 'on' : ''}">${esc(l.id)}<small>${['2 weeks ago', 'Last ' + when(l.wall).split(' ')[0], when(l.wall).split(' ')[0]][Math.min(2, Math.floor(l.wall / 10080))]}</small></button>`).join('');
    showRecall();
  };
  el.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.item) { S.item = Number(b.dataset.item); S.lot = pickLot(); draw(); } if (b.dataset.lot) { S.lot = Number(b.dataset.lot); draw(); } if (b.dataset.ord) orderCard(Number(b.dataset.ord), Number(b.dataset.unit)); };
  draw();
}
function showRecall() {
  if (S.lot == null) { $('#rout').innerHTML = '<p>No batch has arrived yet.</p>'; return; }
  const t0 = performance.now(), r = recall(app.st, app.plan, S.lot, app.t), ms = performance.now() - t0, sets = new Map(r.rows.map((x) => [x.order, new Set(x.units)])), part = r.item.part;
  mark({ fn: (o, u, step) => (ROUTE[step].part === part || step >= 8) && !!sets.get(o)?.has(u), orders: new Set(sets.keys()) });
  const sig = `${S.lot}/${r.inside}/${r.out}`; if (S.sig === sig) return; S.sig = sig;
  $('#rout').innerHTML = `<div class="big3"><div><b>${r.units}</b><small>pumps affected</small></div><div><b class="or">${r.inside}</b><small>still here</small></div><div><b>${r.out}</b><small>at ${plural(r.customers, 'customer')}</small></div></div>
    <p class="m">${esc(r.lot.id)} from ${esc(r.item.supplier)}. Found in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms.${r.shelf ? ` ${r.shelf} unused on the shelf.` : ''}</p>
    <ul class="rl">${r.rows.map((x) => `<li><button data-ord="${x.order}" data-unit="${x.units[0]}"><i class="${x.shipped ? 'k' : 'o'}"></i><span><b>${esc(x.o.customer)}</b><small>${x.shipped ? 'Shipped to ' + esc(x.o.city) : esc(x.step)}</small></span><em>${x.units.length}</em></button></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- change the design
function pDesign() {
  S = { mat: 0, d: 32 };
  el.innerHTML = head('Change the design', `The shaft in the ${MODELS[1].name} pump. Change it and see everything it touches.`) + `<div class="cards3">${MATERIALS.map((m, i) => `<button data-mat="${i}"><b>${m.name}</b><small>${m.rust}</small></button>`).join('')}</div>
    <label class="rng">Thickness <b id="dv"></b><input type="range" id="dr" min="22" max="44" step="1" value="32" aria-label="Shaft thickness in millimeters"></label><div id="dout"></div>`;
  const now = shaft(MATERIALS[0], 32);
  let timer = 0;
  const base = app.plan.fees; // late fees as they stand
  const draw = () => {
    const m = MATERIALS[S.mat], s = shaft(m, S.d), ok = s.safety >= NEEDED;
    el.querySelectorAll('[data-mat]').forEach((b) => b.classList.toggle('on', Number(b.dataset.mat) === S.mat)); $('#dv').textContent = `${S.d} mm`;
    const d = s.cost - now.cost, tm = Math.round((s.runFactor - 1) * 100);
    $('#dout').innerHTML = `<div class="str"><div class="bar"><i style="width:${Math.min(100, s.safety / 6 * 100)}%" class="${ok ? '' : 'r'}"></i><u style="left:${NEEDED / 6 * 100}%"></u></div><p>${ok ? `<b>Strong enough.</b> Holds ${s.safety.toFixed(1)} times the load.` : `<b class="red">Too weak.</b> Holds ${s.safety.toFixed(1)} times the load. It needs ${NEEDED}.`}</p></div>
      <ul class="kv"><li><span>Steel per pump</span><b>${money2(s.cost)}</b><em class="${d > 0.5 ? 'red' : ''}">${Math.abs(d) < 0.05 ? 'same as now' : (d > 0 ? '+' : '-') + money2(Math.abs(d))}</em></li><li><span>Lathe and grinder time</span><b>${tm === 0 ? 'Same' : (tm > 0 ? '+' : '') + tm + '%'}</b><em>${m.leadDays ? `steel takes ${m.leadDays} days` : 'steel in stock'}</em></li><li><span>This week’s orders</span><b id="dw">${ok ? '…' : 'Not released'}</b><em id="dwe">${ok ? '' : 'an engineer can’t sign this'}</em></li></ul>`;
    clearTimeout(timer); if (!ok) return;
    timer = setTimeout(() => {
      if (open !== 'design') return;
      // Same factory, same moment, but the jobs that have not started use the new shaft.
      const t = Math.max(app.t, app.st.t), st = advance(app.st, app.plan, t);
      st.ops.forEach((o, i) => { if (st.fixed[i] || st.orders[o.order].model !== 1 || o.part !== 'Shaft') return; if (o.g !== G.saw) o.unit *= s.runFactor; if (o.step === 0 && m.leadDays) o.hold = st.cal.work(st.cal.wall(t) + m.leadDays * 1440); });
      const r = search(st, { budget: 260, stopAt: base + 1 }), w = $('#dw'); if (!w) return;
      const late = r.res.fees > base + 1 ? r.res.late : 0; w.textContent = late ? `${plural(late, 'order')} late` : base > 1 ? 'No change' : 'All on time'; w.className = late ? 'red' : ''; $('#dwe').textContent = late ? money(r.res.fees) + ' in late fees' : 'after replanning';
    }, 140);
  };
  el.onclick = (e) => { const b = e.target.closest('[data-mat]'); if (b) { S.mat = Number(b.dataset.mat); draw(); } }; $('#dr').oninput = (e) => { S.d = Number(e.target.value); draw(); }; draw();
}
const money2 = (n) => '$' + n.toFixed(2);

// ---------------------------------------------------------------- your own orders
function pOwn({ file }) {
  el.innerHTML = head('Use your own orders', 'Drop in your order list and see your week in this factory.') + `<label class="drop" id="drop"><input type="file" id="file" accept=".xlsx,.csv,.tsv,.txt"><b>Drop an Excel or CSV file here</b><small>or click to choose one</small></label>
    <p class="fine">It stays on this device. Nothing is uploaded.</p>
    <div class="row"><button class="btn light" data-sample>Try a sample</button><button class="btn light" data-paste>Paste rows</button></div><div id="oout" aria-live="polite"></div>`;
  const mine = S, here = () => open === 'own' && mine === S;
  // reading: a promise of what the list says. Whatever goes wrong, say so and keep the old week.
  const go = async (reading) => {
    $('#oout').innerHTML = '<p class="m">Planning your week…</p>';
    let r; try { r = await reading; } catch { r = { error: 'I can’t open that file. Try again, or paste the rows.' }; }
    await new Promise((res) => setTimeout(res, 30)); if (!here()) return;
    if (r.error) { $('#oout').innerHTML = `<p class="say b"><b class="red">That didn’t work.</b> ${esc(r.error)}</p>`; return; }
    actions.reset(r, { keepPanel: true });
    const notes = [`Read from: ${Object.values(r.names).map(esc).join(', ')}.`, 'Dates and quantities are fitted to one week here. Late fees are a guess: 3% of the order per day.'];
    if (r.over) notes.push(`This factory plans ${LIMITS.rows} orders at a time, so ${plural(r.over, 'later order')} ${r.over === 1 ? 'was' : 'were'} left out.`);
    if (r.skipped) notes.push(`${plural(r.skipped, 'row')} without a quantity ${r.skipped === 1 ? 'was' : 'were'} skipped.`);
    $('#oout').innerHTML = `<p class="say"><b>${plural(r.lines.length, 'order')} loaded.</b> ${app.late.size ? `${app.late.size} would be late already.` : 'They all ship on time.'}</p><button class="btn dark w" data-go>Now break a machine</button>${notes.map((n) => `<p class="fine">${n}</p>`).join('')}`;
  };
  $('#file').onchange = (e) => { const f = e.target.files[0]; if (f) go(fromFile(f)); e.target.value = ''; };
  el.onclick = (e) => {
    if (e.target.closest('[data-sample]')) go(fromText(SAMPLE));
    if (e.target.closest('[data-paste]')) { $('#oout').innerHTML = `<textarea id="pt" rows="7" placeholder="Copy the rows in Excel and paste them here" aria-label="Paste rows"></textarea><button class="btn dark w" data-run>Plan my week</button>`; $('#pt').focus(); }
    if (e.target.closest('[data-run]')) go(fromText($('#pt').value));
    if (e.target.closest('[data-go]')) { closePanel(); document.querySelector('#hint').hidden = false; }
  };
  if (file) go(fromFile(file));
}
// Drop a file anywhere. Without this the browser would leave the page to open it.
addEventListener('dragover', (e) => { e.preventDefault(); el.querySelector('#drop')?.classList.add('on'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) el.querySelector('#drop')?.classList.remove('on'); });
addEventListener('drop', (e) => { e.preventDefault(); el.querySelector('#drop')?.classList.remove('on'); const file = e.dataTransfer?.files[0]; if (file && !app.tour && !app.storm) { closeCard(); openPanel('own', { file }); } });

// ---------------------------------------------------------------- the log
async function pLog() {
  S.fake = false;
  const draw = async () => {
    const mine = S, list = app.log.entries.map((e) => ({ ...e })), i = Math.max(0, list.findIndex((e) => /Approved|Asked|is down|sick|late|is out|wants|failed/.test(e.what)));
    if (S.fake && list[i]) list[i].what = list[i].what.replace(/\$[\d,]+/, '$12') === list[i].what ? list[i].what + ' (edited)' : list[i].what.replace(/\$[\d,]+/, '$12');
    const bad = await app.log.verify(list); if (open !== 'log' || mine !== S) return;
    el.innerHTML = head('Decision log', 'Who decided what. Each entry locks the one before it.') + `<p class="say ${bad >= 0 ? 'b' : ''}">${bad >= 0 ? `<b class="red">Someone changed entry ${bad + 1}.</b> Everything after it no longer matches.` : `<b>All ${list.length} entries check out.</b>`}</p>
      <ol class="lg">${list.map((e, k) => `<li class="${bad >= 0 && k >= bad ? 'bad' : ''}"><small>${esc(e.at)} · ${esc(e.who)}</small><b>${esc(e.what)}</b><code>${e.hash.slice(0, 16)}</code></li>`).join('')}</ol><button class="btn light w" data-fake>${S.fake ? 'Put it back' : 'Secretly change an entry'}</button>`;
    el.scrollTop = 0;
  };
  el.onclick = (e) => { if (e.target.closest('[data-fake]')) { S.fake = !S.fake; draw(); } };
  await app.log.busy; draw();
}
