// Live labs for "How Lineshaft is built". Each one imports the modules the demo
// runs (../js/*.js) and gives them new inputs. Nothing here is recorded.
import { MACHINES, GROUPS, T0 } from '../js/data.js';
import { ORDERS, LOTS, PRIO } from '../js/orders.js';
import { freshState, compile, run, advance } from '../js/engine.js';
import { levers, solveLever, doNothing, stress, rank, search } from '../js/planner.js';
import { audit } from '../js/audit.js';
import { decide, PEOPLE } from '../js/policy.js';
import { Ledger } from '../js/ledger.js';
import { Desk, newKey, words, digestOf } from '../js/desk.js';
import { DeskClient, newRoom } from '../js/desk-client.js';
import { begin, strike, choose } from '../js/session.js';
import { read } from '../js/read.js';
import { describe } from '../js/events.js';
import { forecast, LIMIT, NOISE, EVERY } from '../js/health.js';
import { esc, money, num, when, rng } from '../js/util.js';

const $ = (s) => document.querySelector(s);
const base = freshState(ORDERS, LOTS), plan0 = run(compile(base), PRIO, { full: true });
const rest = () => new Promise((r) => setTimeout(r, 0));
function broken(m, t) {
  const s = advance(base, plan0, t, { m }), g = GROUPS[MACHINES[m].g];
  s.machineUp[m] = Math.max(s.machineUp[m], s.cal.work(s.cal.wall(t) + g.repair * 60));
  return s;
}
function canvas(c) { const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth || 600, h = Number(c.dataset.h) || 260; c.width = w * d; c.height = h * d; c.style.height = h + 'px'; const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); x.font = '12px Inter,system-ui,sans-serif'; return [x, w, h]; }

// ---------------------------------------------------------------- lab 1: break and replan
const sel = $('#p-m'); sel.innerHTML = MACHINES.map((m, i) => `<option value="${i}"${m.id === 'GR' ? ' selected' : ''}>${esc(m.name)}</option>`).join('');
const day = $('#p-t');
let last = null, busy = false;
async function plan() {
  if (busy) return; busy = true; $('#p-go').disabled = true;
  const m = Number(sel.value), t = T0 + Number(day.value), s = broken(m, t), none = doNothing(s, plan0), hit = { kind: 'machine', m }, out = [], pts = [], t0 = performance.now();
  $('#p-when').textContent = when(s.cal.wall(t)); let tried = 0;
  for (const lv of levers(s, hit)) {
    $('#p-out').innerHTML = `<div class="big">${num(tried)} plans tried</div><span>${esc(lv.name)}…</span>`; await rest();
    const line = [], o = solveLever(s, lv, { budget: 700, onStep: (x) => line.push(x.best + lv.spend) }); tried += o.tried; line.push(o.total); pts.push({ line, name: lv.name, floor: o.floor }); out.push(o); curve(pts, none.fees);
  }
  const ms = performance.now() - t0; rank(out); last = { s, none, best: out[0], m };
  $('#p-out').innerHTML = `<div class="big">${money(none.fees)} <span class="good">→ ${money(out[0].total)}</span></div><div class="row"><span>If nobody acts</span><span class="bad">${none.late} late, ${money(none.fees)}</span></div>${out.map((o) => `<div class="row"><span>${esc(o.name)}</span><span>${money(o.total)}<br><small class="ms">minimum ${money(o.floor)}</small></span></div>`).join('')}<div class="ms">${num(tried)} plans, ${Math.round(ms)} ms, one thread</div>`;
  const a = [none, ...out.map((o) => o.plan)], st = [s, ...out.map((o) => o.state)]; let n = 0, bad = 0; a.forEach((p, i) => { const r = audit(st[i], p); n += r.checks; bad += r.bad.length; });
  $('#p-audit').innerHTML = `<div class="say${bad ? ' b' : ''}">${num(n)} rule checks on these ${a.length} plans. <b>${bad ? bad + ' broken' : 'None broken'}.</b></div>`;
  busy = false; $('#p-go').disabled = false; rough();
}
function curve(pts, worst) {
  const [x, W, H] = canvas($('#p-cv')), L = 54, B = H - 26, top = 14, hi = Math.max(worst, ...pts.map((p) => p.line[0]), 1), y = (v) => top + (1 - Math.min(1, Math.sqrt(v / hi))) * (B - top), cols = ['#8ea2ff', '#5fd39a', '#ffb547', '#5ad1ff'];
  x.fillStyle = '#7c818d'; x.strokeStyle = 'rgba(255,255,255,.08)';
  for (const f of [0, 0.06, 0.25, 0.56, 1]) { x.beginPath(); x.moveTo(L, y(hi * f)); x.lineTo(W - 10, y(hi * f)); x.stroke(); x.fillText('$' + Math.round(hi * f / 1000) + 'k', 14, y(hi * f) + 4); }
  x.fillText('Plans tried →', L, H - 7); x.fillStyle = '#ff6b6b'; x.fillText('Doing nothing', W - 100, y(worst) - 5 < 10 ? y(worst) + 15 : y(worst) - 5);
  x.setLineDash([3, 5]); x.strokeStyle = '#ff6b6b'; x.beginPath(); x.moveTo(L, y(worst)); x.lineTo(W - 10, y(worst)); x.stroke(); x.setLineDash([]);
  pts.forEach((p, i) => { x.strokeStyle = cols[i]; x.lineWidth = 2; x.beginPath(); p.line.forEach((v, k) => { const X = L + k / Math.max(1, p.line.length - 1) * (W - L - 10); k ? x.lineTo(X, y(v)) : x.moveTo(X, y(v)); }); x.stroke(); x.lineWidth = 1; });
  $('#p-leg').innerHTML = pts.map((p, i) => `<span><i style="background:${cols[i]}"></i>${esc(p.name)}</span>`).join('');
}
$('#p-go').onclick = plan; sel.onchange = plan; day.onchange = plan; day.oninput = () => { $('#p-when').textContent = when(base.cal.wall(T0 + Number(day.value))); };

// ---------------------------------------------------------------- lab 2: rough weeks
function rough() {
  if (!last) return;
  const n = Number($('#r-n').value), t0 = performance.now(), a = stress(last.best.state, last.best.prio, { runs: n, bias: last.best.bias }).map((v) => v + last.best.lever), ms = performance.now() - t0;
  const [x, W, H] = canvas($('#r-cv')), hi = Math.max(last.none.fees, a.at(-1), 1) * 1.05, bins = 48, c = new Array(bins).fill(0); a.forEach((v) => { c[Math.min(bins - 1, Math.floor(v / hi * bins))]++; });
  const m = Math.max(...c), w = (W - 28) / bins; c.forEach((v, i) => { x.fillStyle = '#5fd39a'; const h = v / m * (H - 60); if (v) { x.beginPath(); x.roundRect(14 + i * w, H - 28 - Math.max(2, h), w - 2, Math.max(2, h), 3); x.fill(); } });
  const X = 14 + last.none.fees / hi * (W - 28); x.fillStyle = '#ff6b6b'; x.fillRect(X, 16, 2, H - 44); x.textAlign = 'right'; x.fillText('Doing nothing', X - 7, 26); x.textAlign = 'left'; x.fillStyle = '#7c818d'; x.fillText('$0', 14, H - 9); x.textAlign = 'right'; x.fillText(money(hi), W - 14, H - 9); x.textAlign = 'left';
  $('#r-nv').textContent = n;
  $('#r-out').innerHTML = `<div class="big">${money(a[a.length >> 1])}</div><span>typical cost when things keep going wrong</span><div class="row"><span>As planned</span><span>${money(last.best.total)}</span></div><div class="row"><span>1 week in 10 is worse than</span><span>${money(a[Math.floor(a.length * 0.9)])}</span></div><div class="row"><span>Doing nothing</span><span class="bad">${money(last.none.fees)}</span></div><div class="ms">${n} weeks, ${Math.round(ms)} ms</div>`;
}
$('#r-n').oninput = () => { $('#r-nv').textContent = $('#r-n').value; }; $('#r-n').onchange = rough;

// ---------------------------------------------------------------- lab 3: the gate
const ACTS = [['approve_plan', 'Approve a plan'], ['purchase', 'Pay a supplier'], ['change_bank', 'Change bank details'], ['run_machine', 'Start a machine'], ['skip_test', 'Skip a pressure test'], ['edit_log', 'Edit the log'], ['suggest', 'Suggest a plan']];
$('#g-who').innerHTML = Object.entries(PEOPLE).map(([k, p]) => `<option value="${k}">${esc(p.name)}, ${esc(p.role.toLowerCase())}</option>`).join('');
$('#g-act').innerHTML = ACTS.map(([k, n]) => `<option value="${k}"${k === 'purchase' ? ' selected' : ''}>${n}</option>`).join('');
function gate() {
  const amount = Number($('#g-amt').value), signed = $('#g-2').checked ? ['dana', 'robert'].filter((p) => p !== $('#g-who').value).slice(0, 1) : [];
  $('#g-av').textContent = money(amount);
  const a = { type: $('#g-act').value, amount, signed }, v = decide($('#g-who').value, a);
  $('#g-out').innerHTML = `<div class="verdict ${v.ok ? 'ok' : 'no'}">${v.ok ? 'ALLOWED' : 'REFUSED'} · ${esc(v.rule)}</div>${v.why ? `<p>${esc(v.why)}</p>` : ''}<pre class="code" style="white-space:pre-wrap;overflow-wrap:anywhere">decide(${esc(JSON.stringify($('#g-who').value))}, ${esc(JSON.stringify(a))})</pre>`;
}
for (const id of ['#g-who', '#g-act', '#g-amt', '#g-2']) $(id).oninput = gate;

// ---------------------------------------------------------------- lab 4: attack the server
// A real plan for a broken grinder, so the server has something true to check.
let acts = null, price = 0;
function request() {
  if (acts) return;
  const s = strike(begin(), T0 + 1220, { kind: 'machine', m: MACHINES.findIndex((m) => m.id === 'GR') });
  const r = search(levers(s.st, s.hit).find((l) => l.id === 'outside').apply(s.st), { budget: 250 });
  const done = choose(s, { lever: 'outside', prio: r.prio, bias: r.bias });
  acts = done.acts; price = done.quote.spend;
}
// One request on the server. If it can't be reached, the same code answers here.
async function table() {
  const room = newRoom(), line = new DeskClient(room), dana = await newKey(), robert = await newKey();
  let send = (m) => line.send(m), local = false;
  try { await line.connect(4000); } catch { const desk = new Desk(room); local = true; send = (m) => desk.handle(m); }
  const t = {
    local, room, dana, robert, close: () => line.close(),
    open: async (spend = price) => send({ type: 'open', pub: dana.pub, acts, spend, sig: await dana.sign(words.ask(room, await digestOf(acts))) }),
    join: async (ticket, key = robert) => send({ type: 'join', pub: key.pub, ticket, sig: await key.sign(words.join(room, ticket)) }),
    answer: async (j, { yes = true, signedAs = yes, where = room } = {}) => send({ type: 'answer', yes, sig: await robert.sign(words.answer(where, j.digest, j.nonce, signedAs)) }),
  };
  return t;
}
const ATTACKS = [
  ['Send a fake price', 'Tell the server the plan costs $12.', (t) => t.open(12)],
  ['Approve your own request', 'Dana scans her own code.', async (t) => t.join((await t.open()).ticket, t.dana)],
  ['Use the code twice', 'A second phone scans the same code.', async (t) => { const o = await t.open(); await t.join(o.ticket); return t.join(o.ticket, await newKey()); }],
  ['Turn a no into a yes', 'Robert refuses. Change it on the way.', async (t) => t.answer(await t.join((await t.open()).ticket), { yes: true, signedAs: false })],
  ['Reuse an approval', 'Send a signature made for another request.', async (t) => t.answer(await t.join((await t.open()).ticket), { where: newRoom() })],
  ['Do it properly', 'Dana asks, Robert’s phone signs.', async (t) => t.answer(await t.join((await t.open()).ticket))],
];
$('#a-list').innerHTML = ATTACKS.map(([name, say], i) => `<button class="lbtn" style="text-align:left" data-a="${i}">${esc(name)}<br><small style="color:var(--mute);font-weight:400">${esc(say)}</small></button>`).join('');
$('#a-list').onclick = async (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const all = $('#a-list').querySelectorAll('button'), out = $('#a-out'); all.forEach((x) => { x.disabled = true; });
  out.textContent = 'Asking the server…'; await rest();
  try {
    request();
    const t = await table(), t0 = performance.now(), r = await ATTACKS[b.dataset.a][2](t), ms = Math.round(performance.now() - t0); t.close();
    out.innerHTML = `<div class="verdict ${r.ok ? 'ok' : 'no'}">${r.ok ? 'APPROVED · Two devices, one plan, one price' : `REFUSED · ${esc(r.rule)}`}</div><p>${esc(r.ok ? `${money(price)} for a partner shop. The server worked out that price itself.` : r.why)}</p><div class="ms">${t.local ? 'The server can’t be reached, so the same code answered in this page.' : `Answered by the server in ${ms} ms.`}</div>`;
  } catch { out.textContent = 'The connection dropped. Try again.'; }
  all.forEach((x) => { x.disabled = false; });
};

// ---------------------------------------------------------------- lab 5: the log
const log = new Ledger();
[['Tue 9:46 AM', 'Factory floor', 'Grinder is down until Thu 10:46 AM'], ['Tue 9:47 AM', 'Dana Whitfield', 'Asked to approve a partner shop for $4,225'], ['Tue 9:48 AM', 'Robert Hale', 'Approved a partner shop for $4,225'], ['Tue 1:15 PM', 'Dana Whitfield', 'Refused: tried to approve a $400,000 payment alone']].forEach((e) => log.add(...e));
async function chain() {
  await log.busy; const box = $('#l-out');
  box.innerHTML = log.entries.map((e, i) => `<div class="blk"><span class="n">#${e.n}</span><input value="${esc(e.what)}" data-i="${i}" aria-label="Entry ${e.n}"><span class="h">${e.hash.slice(0, 18)}</span></div>`).join('');
  const check = async () => { const list = log.entries.map((e, i) => ({ ...e, what: box.querySelector(`[data-i="${i}"]`).value })), b = await log.verify(list); box.querySelectorAll('.blk').forEach((d, i) => d.classList.toggle('broken', b >= 0 && i >= b)); $('#l-v').innerHTML = b < 0 ? '<div class="verdict ok">All entries check out</div>' : `<div class="verdict no">Entry ${b + 1} was changed. Nothing after it can be trusted.</div>`; };
  box.oninput = check; check();
}
gate(); chain();
// Run the first plan when the lab scrolls into view, so the page itself opens fast.
new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); plan(); } }, { rootMargin: '300px' }).observe($('#lab-plan'));

// ---------------------------------------------------------------- lab: read a message
const week = begin(), nine40 = T0 + 1180;
function reading() {
  const r = read($('#m-in').value, { s: week, t: nine40 });
  let html = '';
  if (r.kind === 'say') html = `<div class="say">${esc(r.say)}</div>`;
  if (r.kind === 'ask') html = `<div class="say"><b>${esc(r.question)}</b> ${r.options.map((o) => esc(o.label)).join(', ')}</div>`;
  if (r.kind === 'hit') { const s = strike(week, nine40, r.hit); html = `<div class="big">${esc(describe(s))}</div>${r.chips.map((c) => `<div class="row"><span>${esc(c.label)}</span><span>${esc(c.value)}${c.guess ? ' (assumed)' : ''}</span></div>`).join('')}<div class="row"><span>If nobody acts</span><span>${money(s.plan.fees)} in late fees</span></div><pre>${esc(JSON.stringify(r.hit))}</pre>`; }
  $('#m-out').innerHTML = html;
}
$('#m-in').oninput = reading; reading();

// ---------------------------------------------------------------- lab: is the range honest?
let wearing = false, seed = 1;
$('#h-go').onclick = async () => {
  if (wearing) return; wearing = true;
  const r = rng(seed++), bell = () => { let u = 0; for (let i = 0; i < 12; i++) u += r(); return u - 6; }, out = $('#h-out'), N = 300; let seen = 0, held = 0, early = 0;
  for (let k = 1; k <= N; k++) {
    // A bearing nobody has met before, stopped somewhere in the last quarter of its life.
    const base = 1 + r(), tau = 600 + r() * 1400, a = 0.005 + r() * 0.02, life = tau * Math.log((LIMIT - base) / a), now = life * (0.75 + r() * 0.22), points = [];
    for (let x = EVERY; x <= now; x += EVERY) points.push({ r: x, v: (base + a * Math.exp(x / tau)) * (1 + NOISE * bell()) });
    const f = forecast(points), left = life - points.at(-1).r;
    if (f?.rising) { seen++; if (left >= f.left.soon && left <= f.left.late) held++; else if (left < f.left.soon) early++; }
    if (k % 25 === 0 || k === N) { out.innerHTML = `<div class="big">${seen ? Math.round(held / seen * 100) : 0}%</div><div class="row"><span>of ranges held, out of</span><span>${num(seen)} warnings</span></div><div class="row"><span>Stopped sooner than the range</span><span>${num(early)}</span></div><div class="row"><span>Not noticed in time</span><span>${num(k - seen)}</span></div>`; await rest(); }
  }
  wearing = false;
};
