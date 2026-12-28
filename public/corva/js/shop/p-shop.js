// Workshop: the factory floor, the plan for the week, and what happens when
// something breaks. Lineshaft's idea, run by a trained planner.

import { db, fmtMoney, fmtTime, esc, updateJob, customer } from '../data.js';
import { ic, toast } from '../ui.js';
import { propose } from '../ai/team.js';
import { ready } from '../ai/actions.js';
import { STATIONS, PRODUCTS, DAY_MIN } from './engine.js';
import { W, RESULTS, state, change, current, weak, why, command, clock, when, START } from './shop.js';
import { trace } from '../trace.js';

let X, V = { t: START, play: false, op: null, say: null, st: 1, weak: null }, raf = 0, last = 0;
export const bind = (c) => { X = c; ready(); };
export const leave = () => { V.play = false; cancelAnimationFrame(raf); };
export const hold = (e) => e.type === 'sync.log' || (V.busy && e.coll !== 'shop');
const COLORS = ['#3b5bfd', '#0d9488', '#d98a00', '#be185d', '#7c5cff', '#4d7c0f', '#0e7490', '#9a3412', '#334155', '#e0433b', '#14a05a', '#a16207', '#6d28d9', '#0369a1', '#b45309'];
const color = (i) => COLORS[i % COLORS.length], END = () => Math.max(DAY_MIN * 5, current().now.end);
// The floor is one photo-like picture (tools/corva-film/floor.py). For each station: the
// middle of its machine, where its name goes, its signal light, and where carts wait.
const POS = [
  { x: 118, y: 200, n: [152, 298], l: [196, 150], q: [58, 302] }, { x: 345, y: 108, n: [345, 183], l: [430, 62], q: [262, 172] }, { x: 345, y: 318, n: [345, 412], l: [430, 262], q: [262, 372] },
  { x: 560, y: 108, n: [560, 183], l: [640, 62], q: [484, 172] }, { x: 560, y: 318, n: [560, 412], l: [640, 262], q: [484, 372] }, { x: 770, y: 108, n: [770, 183], l: [852, 62], q: [690, 172] },
  { x: 770, y: 318, n: [770, 412], l: [843, 262], q: [690, 372] }, { x: 920, y: 212, n: [920, 292], l: [972, 150], q: [862, 268] }];
const AISLE = 226, FH = 440; // carts drive along the middle aisle

const CMDS = ['The press brake is down for 3 hours', 'Put Lakeside first', 'What if the plasma table stops?', 'When is Lumen ready?', 'What is late this week?', 'Why did Lakeside start when it did?'];
export function page() {
  const s = state(), c = current(s), late = c.orders.filter((o) => c.now.per[o.id].late > 0), down = s.downs.at(-1);
  X.header('Workshop', '<span class="muted">Lineshaft, run by AI: it decides what every station makes next</span>');
  const top = Math.max(...c.rules.map((r) => r.cost), c.now.cost, 1), money = X.role().money || true;
  X.mb().innerHTML = `<div class="dash">
    <div class="kpis"><div class="kpi"><span>Orders this week</span><b>${c.orders.length}</b><small>${c.orders.filter((o) => o.job).length} are for booked installs</small></div><div class="kpi"><span>Ready on time</span><b>${c.orders.length - late.length} / ${c.orders.length}</b><small class="${late.length ? 'dn' : ''}">${late.length ? `${late.length} late, ${esc(late[0].name)} first` : 'nobody waits'}</small></div><div class="kpi"><span>Cost of being late</span><b>${fmtMoney(c.now.cost)}</b><small>crews waiting and overtime</small></div><div class="kpi"><span>Plans compared</span><b>${c.now.tried}</b><small>in ${Math.round(c.ms)} ms, on this device</small></div></div>
    ${c.changed ? story(c, s, down) : ''}
    <div class="card floor"><h3><button class="btn sm pri" id="w-play">${ic(V.play ? 'pause' : 'play')}${V.play ? 'Pause' : 'Run the week'}</button><b id="w-clock" class="num">${clock(V.t)}</b><input type="range" id="w-t" min="0" max="${Math.round(END())}" value="${Math.round(V.t)}" aria-label="Time in the week"><button class="btn sm" id="w-now">Now</button></h3><div class="flw"><svg id="w-floor" viewBox="0 0 1000 ${FH}" role="img" aria-label="The workshop floor, seen from above"></svg></div></div>
    <div class="card"><h3>The plan<span class="sp"></span><span class="muted" style="font-weight:400">Tap a block to see why it was chosen</span></h3><div class="gwrap"><svg id="w-gantt" viewBox="0 0 1000 ${STATIONS.length * 26 + 26}"></svg></div><div id="w-why"></div></div>
    <div class="grid2"><div class="card"><h3>Tell the planner</h3><div class="chips asks">${CMDS.map((t) => `<button class="chip" data-cmd="${esc(t)}">${esc(t)}</button>`).join('')}</div>${V.say ? `<div class="says">${V.say}</div>` : ''}${c.changed ? '<div style="padding:0 14px 14px"><button class="btn sm" id="w-reset">Undo everything that went wrong</button></div>' : ''}</div>
      <div class="card"><h3>The same week, four ways</h3><div class="vbar">${[{ name: 'Corva\'s planner', cost: c.now.cost, me: 1 }, ...c.rules.slice().sort((a, b) => a.cost - b.cost)].map((r) => `<div><span>${esc(r.name.split(',')[0])}</span><i class="${r.me ? 'me' : ''}" style="width:${Math.max(1.5, (r.cost / top) * 100)}%"></i><b>${fmtMoney(r.cost)}</b></div>`).join('')}</div><p class="muted note-r">One week proves little, so it was also tested on ${RESULTS.weeks} weeks it had never seen. Average cost of being late: ${fmtMoney(RESULTS.search)} with this planner, ${fmtMoney(RESULTS.atc)} with the best textbook rule, ${fmtMoney(RESULTS.edd)} by due date.</p></div></div>
    <div class="card"><h3>What would hurt most if it stopped now<span class="sp"></span><button class="btn sm" id="w-weak">${V.weak ? 'Check again' : 'Check all 8 stations'}</button></h3>${V.weak ? `<div class="vbar">${V.weak.map((w) => `<div><span>${esc(w.name)}</span><i class="hot" style="width:${Math.max(1, (w.extra / Math.max(1, V.weak[0].extra)) * 100)}%"></i><b>${fmtMoney(w.extra)}</b></div>`).join('')}</div>` : '<p class="muted note-r">Stops each station for four hours in the simulation, replans the week around it, and adds up the cost.</p>'}</div>
    <p class="muted" style="font-size:12px;margin:0">The planner is a small network of ${W.length} weights. It learned by running ${RESULTS.plans.toLocaleString('en-US')} simulated weeks and keeping the changes that made them cheaper. At each free station it scores every waiting order on 14 facts, then the week is replayed ${c.now.tried} times with small variations and the cheapest one wins. The simulation is real. The machines are not, and their picture was made with AI.</p></div>`;
  wire(); gantt(); floor();
}

function story(c, s, d) {
  const saved = c.stay.cost - c.now.cost, moved = c.now.ops.filter((x) => x.start >= s.t).filter((x) => { const b = c.base.ops.find((y) => y.id === x.id && y.k === x.k); return b && Math.abs(b.start - x.start) > 5; }).length;
  const lateJobs = c.orders.filter((o) => o.job && c.now.per[o.id].late > 0.25);
  return `<div class="card ask-q"><h3>${ic('spark')}${d ? `${esc(STATIONS[d.s].name)} stopped at ${clock(d.at)}, back at ${clock(d.at + d.mins)}` : 'The plan changed'}</h3><div class="pl3"><div><span>Keep the old order</span><b>${fmtMoney(c.stay.cost)}</b><small>${c.stay.late} late</small></div><div class="ok"><span>After replanning</span><b>${fmtMoney(c.now.cost)}</b><small>${c.now.late} late</small></div><div><span>Saved</span><b>${fmtMoney(Math.max(0, saved))}</b><small>${moved} steps moved</small></div></div>
    ${lateJobs.length ? `<div class="li wrap"><div class="grow"><b>${lateJobs.length} install${lateJobs.length > 1 ? 's' : ''} would start before the ducts are ready</b><div class="muted">${lateJobs.map((o) => `${esc(o.name)}, ready ${clock(c.now.per[o.id].end)}`).join('. ')}. Moving a customer is never done without a person.</div></div><button class="btn sm pri" id="w-move">Ask to move ${lateJobs.length > 1 ? 'them' : 'it'}</button></div>` : '<div class="li muted">Every install still gets its ducts in time. No customer has to be called.</div>'}</div>`;
}

function wire() {
  const $ = (q) => X.mb().querySelector(q);
  $('#w-play').onclick = () => { V.play = !V.play; if (V.t >= END() - 5) V.t = 0; last = 0; page(); if (V.play) raf = requestAnimationFrame(tick); };
  $('#w-t').oninput = (e) => { V.t = +e.target.value; V.play = false; cancelAnimationFrame(raf); paintTime(); };
  $('#w-now').onclick = () => { leave(); V.t = state().t; page(); };
  X.mb().querySelectorAll('[data-cmd]').forEach((b) => (b.onclick = () => tell(b.dataset.cmd)));
  $('#w-weak').onclick = () => { V.weak = weak(); trace('ai', `Workshop planner tested a 4-hour stop at all 8 stations. Worst: ${V.weak[0].name}`); page(); };
  const r = $('#w-reset'); if (r) r.onclick = () => { V.say = null; V.weak = null; V.op = null; change({ downs: [], rush: [], t: START }, X.me().id, 'reset the workshop week'); };
  const m = $('#w-move'); if (m) m.onclick = () => {
    const c = current(), js = c.orders.filter((o) => o.job && c.now.per[o.id].late > 0.25), moves = js.map((o) => { const d = when(c.now.per[o.id].end + 60); d.setMinutes(d.getMinutes() > 30 ? 60 : 30, 0, 0); return { job: o.job, start: d.toISOString() }; });
    const r = propose('shop', { kind: 'move_install', tool: 'move_install', ask: 'Moving a customer always needs a person', what: `Move ${js.length} install${js.length > 1 ? 's' : ''}: ${js.map((o) => o.name).join(', ')}`, why: 'Their ducts are ready later, because a station stopped', value: c.now.cost, data: { moves } });
    if (r.status === 'paused') return toast('The workshop planner is paused'); toast('Sent to the approvals list', { label: 'Open it', run: () => X.route('ai') });
  };
}

export function tell(text) {
  if (!text.trim()) return; const c = command(text), s = state(), now = Math.max(s.t, V.t), cur = current();
  const good = () => { V.weak = null; V.op = null; };
  if (c.do === 'down') {
    good(); V.t = now; V.busy = true; change({ downs: [...s.downs, { s: c.st, at: now, mins: c.mins }].slice(-6), t: now }, X.me().id, `reported: ${STATIONS[c.st].name} down for ${Math.round(c.mins / 6) / 10} h`);
    const n = current(), save = Math.max(0, n.stay.cost - n.now.cost);
    propose('shop', { kind: 'set_plan', tool: 'set_plan', what: `Replanned the week around the ${STATIONS[c.st].name.toLowerCase()}`, why: `${n.now.tried} plans compared, ${fmtMoney(save)} cheaper than keeping the old order`, value: Math.max(0, n.now.cost - n.base.cost), ms: n.ms }); V.busy = false;
    V.say = `<b>Replanned in ${Math.round(n.ms)} ms.</b> ${n.now.late ? `${n.now.late} order${n.now.late > 1 ? 's are' : ' is'} late now, instead of ${n.stay.late}.` : 'Nothing is late.'}`;
  } else if (c.do === 'rush') { good(); V.busy = true; change({ rush: [...new Set([...s.rush, c.o.id])], t: now }, X.me().id, `put ${c.o.name} first`); V.busy = false; const n = current(); V.say = `<b>${esc(c.o.name)} goes first.</b> It is ready ${clock(n.now.per[c.o.id].end)} instead of ${clock(cur.now.per[c.o.id].end)}. ${n.now.late > cur.now.late ? `${n.now.late - cur.now.late} other order${n.now.late - cur.now.late > 1 ? 's' : ''} will be late because of it.` : 'No other order gets late.'}`;
  } else if (c.do === 'whatif') { const w = weak(), me = w.find((x) => x.i === c.st); V.weak = w; V.say = `If the ${STATIONS[c.st].name.toLowerCase()} stops for four hours, the week costs <b>${fmtMoney(me.extra)}</b> more, even after replanning. ${w[0].i === c.st ? 'It is your weakest spot right now.' : `The ${w[0].name.toLowerCase()} would hurt more: ${fmtMoney(w[0].extra)}.`}`;
  } else if (c.do === 'when') { const p = cur.now.per[c.o.id]; V.say = `<b>${esc(c.o.name)}</b> (${c.o.id}, ${c.o.qty} × ${PRODUCTS[c.o.product].name.toLowerCase()}) is ready <b>${clock(p.end)}</b>. ${p.late > 0 ? `That is ${p.late.toFixed(1)} hours late.` : `It is needed ${clock(c.o.due)}, so there is time.`}`;
  } else if (c.do === 'why') { const op = cur.now.ops.filter((x) => x.id === c.o.id).at(0); V.op = op; V.say = `Below the plan: why ${esc(c.o.name)} started when it did.`;
  } else if (c.do === 'late') { const l = cur.orders.filter((o) => cur.now.per[o.id].late > 0); V.say = l.length ? l.map((o) => `<b>${esc(o.name)}</b>, ${cur.now.per[o.id].late.toFixed(1)} h late`).join('<br>') : 'Nothing is late this week.';
  } else if (c.do === 'reset') { V.say = null; change({ downs: [], rush: [], t: START }, X.me().id, 'reset the workshop week');
  } else V.say = 'I can stop a station, put an order first, say when something is ready, or test a "what if". Try one of the examples.';
  if (X.S.route === 'shop') page();
}

function gantt() {
  const g = document.getElementById('w-gantt'), c = current(), E = END(), L = 112, x = (m) => L + (m / E) * (1000 - L - 6); if (!g) return;
  const days = Math.ceil(E / DAY_MIN); let h = '';
  for (let d = 0; d < days; d++) h += `<rect x="${x(d * DAY_MIN)}" y="0" width="${x((d + 1) * DAY_MIN) - x(d * DAY_MIN)}" height="${STATIONS.length * 26 + 20}" fill="${d % 2 ? '#fafafa' : '#fff'}"/><text x="${x(d * DAY_MIN) + 6}" y="13" font-size="11" fill="#7a7a80">${when(d * DAY_MIN).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' })}${d > 4 ? ' overtime' : ''}</text>`;
  STATIONS.forEach((s, i) => { h += `<text x="4" y="${i * 26 + 38}" font-size="11.5" fill="#3c3c40">${s.name}</text>`; });
  for (const d of state().downs) h += `<rect x="${x(d.at)}" y="${d.s * 26 + 21}" width="${x(d.at + d.mins) - x(d.at)}" height="24" rx="3" fill="#e0433b22" stroke="#e0433b" stroke-dasharray="3 3"/>`;
  c.now.ops.forEach((o, i) => { const w = Math.max(3, x(o.end) - x(o.start) - 1), late = c.now.per[o.id].late > 0; h += `<g class="gop ${V.op && V.op.id === o.id ? 'on' : ''}" data-op="${i}" tabindex="0" role="button" aria-label="${esc(c.orders[o.i].name)} at ${STATIONS[o.s].name}"><rect x="${x(o.start)}" y="${o.s * 26 + 23}" width="${w}" height="20" rx="4" fill="${color(o.i)}" ${late ? 'stroke="#e0433b" stroke-width="2"' : ''}/>${o.setup ? `<rect x="${x(o.start)}" y="${o.s * 26 + 23}" width="${Math.max(2, x(o.start + o.setup) - x(o.start))}" height="20" rx="4" fill="#ffffff70"/>` : ''}${w > 46 ? `<text x="${x(o.start) + (o.setup ? x(o.start + o.setup) - x(o.start) : 0) + 5}" y="${o.s * 26 + 37}" font-size="10" fill="#fff">${esc(c.orders[o.i].name.split(' ')[0].slice(0, Math.floor(w / 7)))}</text>` : ''}</g>`; });
  g.innerHTML = `${h}<line id="w-line" x1="${x(V.t)}" x2="${x(V.t)}" y1="16" y2="${STATIONS.length * 26 + 20}" stroke="#0b0b0c" stroke-width="1.5"/>`; g.dataset.l = L; g.dataset.e = E;
  g.onclick = (e) => { const b = e.target.closest('[data-op]'); if (b) { V.op = c.now.ops[+b.dataset.op]; gantt(); } }; g.onkeydown = (e) => { if (e.key === 'Enter') g.onclick(e); };
  const w = document.getElementById('w-why'); if (!V.op || !w) { if (w) w.innerHTML = ''; return; }
  const op = c.now.ops.find((o) => o.id === V.op.id && o.k === V.op.k), o = c.orders[op.i], r = why(op), mx = Math.max(...r.list.map((q) => q.v)), mn = Math.min(...r.list.map((q) => q.v));
  w.innerHTML = `<div class="whybox"><div><b>${esc(o.name)}</b> <span class="muted">${o.id} · ${o.qty} × ${PRODUCTS[o.product].name.toLowerCase()} · ${STATIONS[op.s].name}, ${clock(op.start)} to ${clock(op.end)}${op.setup ? ` · ${op.setup} min setup` : ''}</span></div>${r.list.length < 2 ? '<p class="muted" style="margin:0">Nobody else was waiting here, so there was nothing to choose.</p>' : `<div class="vbar">${r.list.slice(0, 5).map((q) => `<div><span>${esc(q.o.name)}</span><i class="${q.o.id === o.id ? 'me' : ''}" style="width:${8 + ((q.v - mn) / Math.max(0.01, mx - mn)) * 92}%"></i><b>${q.v.toFixed(2)}</b></div>`).join('')}</div><p class="muted" style="margin:0">${r.why.length ? `What spoke for it: ${r.why.map((y) => y.f).join(', ')}.` : ''} ${r.rank > 1 ? `The planner's first idea was ${esc(r.list[0].o.name)}. Trying ${c.now.tried} versions of the week showed this order is cheaper overall.` : ''}</p>`}</div>`;
}

// ---------- the floor ----------
const IMG = '/corva/shop/', LAMP = { stop: '#ff4a3d', setup: '#ffb52e', run: '#3ee08a', free: '#59616b' };
function floor() {
  const f = document.getElementById('w-floor'); if (!f) return;
  const lamp = ([x, y]) => `<g class="andon" transform="translate(${x} ${y})"><circle r="24" class="hal"/><path d="M0 6V34" stroke="#3b4048" stroke-width="2"/><path d="M-4 34h8" stroke="#2b2f35" stroke-width="2.500" stroke-linecap="round"/><rect x="-3.500" y="-8" width="7" height="15" rx="2" fill="#24282e"/><rect x="-3" y="-7" width="6" height="13" rx="1.800" class="lamp"/><rect x="-2" y="-6.500" width="1.600" height="12" rx=".8" fill="#fff" opacity=".45"/></g>`;
  f.innerHTML = `<defs>${['stop', 'setup', 'run'].map((k) => `<radialGradient id="gl-${k}"><stop offset="0" stop-color="${LAMP[k]}" stop-opacity=".6"/><stop offset="1" stop-color="${LAMP[k]}" stop-opacity="0"/></radialGradient>`).join('')}<radialGradient id="arc"><stop offset="0" stop-color="#fff"/><stop offset=".18" stop-color="#cfe6ff" stop-opacity=".95"/><stop offset="1" stop-color="#5aa8ff" stop-opacity="0"/></radialGradient></defs>
    <image href="${IMG}floor.webp" width="1000" height="${FH}" preserveAspectRatio="xMidYMid slice"/><g id="w-carts"></g><g id="w-arc"></g>
    ${STATIONS.map((s, i) => { const p = POS[i], [x, y] = p.n; return `<g data-st="${i}">${lamp(p.l)}<g transform="translate(${x} ${y})"><rect x="-66" y="-15" width="132" height="37" rx="9" fill="#0c1015" opacity=".8"/><text y="0" text-anchor="middle" font-size="12.500" font-weight="600" fill="#fff">${s.name}</text><text y="13.500" text-anchor="middle" font-size="10.500" class="what"></text><rect x="-58" y="17.500" width="116" height="2" rx="1" fill="#ffffff2e"/><rect x="-58" y="17.500" width="0" height="2" rx="1" class="done"/></g></g>`; }).join('')}<g id="w-fin" transform="translate(${POS[7].x} ${POS[7].y - 82})"><rect x="-36" y="-13" width="72" height="19" rx="9.500" fill="#0d9488"/><text y="1" text-anchor="middle" font-size="11" font-weight="600" fill="#fff"></text></g>`;
  f.querySelector('#w-carts').innerHTML = current().orders.map((o, i) => `<g class="cart" hidden><image href="${IMG}cart.webp" x="-21" y="-30" width="42" height="42"/><rect x="-9" y="-37" width="18" height="8" rx="4" fill="${color(i)}" stroke="#fff" stroke-width="1.200"/></g>`).join('');
  paintTime();
}
// The way from one station to the next: down to the aisle, along it, and up again.
function way(a, b, k) {
  const A = [POS[a].n[0] + 74, POS[a].y + (POS[a].y < AISLE ? 40 : -30)], B = POS[b].q, P = [A, [A[0], AISLE], [B[0], AISLE], B], L = P.slice(1).map((q, i) => Math.hypot(q[0] - P[i][0], q[1] - P[i][1])); let m = k * L.reduce((x, y) => x + y);
  for (let i = 0; i < 3; i++) { if (m <= L[i] || i === 2) { const f = L[i] ? Math.min(1, m / L[i]) : 1; return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f]; } m -= L[i]; }
  return B;
}
function paintTime() {
  const f = document.getElementById('w-floor'), c = current(), t = V.t; if (!f) return;
  const ck = document.getElementById('w-clock'), sl = document.getElementById('w-t'), ln = document.getElementById('w-line'), g = document.getElementById('w-gantt'); ck.textContent = clock(t); if (document.activeElement !== sl || V.play) sl.value = t;
  if (ln) { const x = +g.dataset.l + (t / +g.dataset.e) * (1000 - g.dataset.l - 6); ln.setAttribute('x1', x); ln.setAttribute('x2', x); }
  const waits = STATIONS.map(() => []), busy = Array(8).fill(null), carts = f.querySelectorAll('.cart'), at = new Map();
  c.orders.forEach((o, i) => { const mine = c.now.ops.filter((x) => x.i === i).sort((a, b) => a.k - b.k), cur = mine.find((x) => t >= x.start && t < x.end); if (cur) busy[cur.s] = cur; else { const nx = mine.find((x) => x.start > t); if (nx) waits[nx.s].push({ i, nx, prev: nx.k ? mine[nx.k - 1] : null }); } });
  let arcs = '';
  STATIONS.forEach((s, i) => {
    const el = f.querySelector(`[data-st="${i}"]`), d = state().downs.find((x) => x.s === i && t >= x.at && t < x.at + x.mins), b = busy[i], setup = b && t < b.start + b.setup, on = d ? 'stop' : b ? (setup ? 'setup' : 'run') : 'free', p = b ? (t - b.start) / (b.end - b.start) : 0;
    const here = waits[i].filter((q) => !q.prev || t >= q.prev.end + 26), line = here.length ? `${here.length} waiting` : '', an = el.querySelector('.andon'); an.querySelector('.lamp').setAttribute('fill', LAMP[on]); an.querySelector('.hal').setAttribute('fill', on === 'free' ? 'none' : `url(#gl-${on})`);
    const w = el.querySelector('.what'); w.textContent = d ? 'Stopped' : b ? `${c.orders[b.i].name.split(' ')[0]}${setup ? ', setup' : ` ${Math.round(p * 100)}%`}${line ? `, ${line}` : ''}` : line || 'Free'; w.setAttribute('fill', d ? '#ff9d94' : '#c6ced7');
    const bar = el.querySelector('.done'); bar.setAttribute('width', (116 * (d ? 1 : p)).toFixed(1)); bar.setAttribute('fill', d ? LAMP.stop : b ? lift(color(b.i)) : '#fff');
    // The plasma torch and the spot welder light up while they work.
    if (b && !setup && !d && ARC[i]) { const [ax, ay, wide, r] = ARC[i], k = V.play ? 0.75 + Math.random() * 0.25 : 0.9, x = ax + (wide ? Math.sin(t * 0.21) * wide : 0), y = ay - (wide ? Math.sin(t * 0.21) * wide * 0.12 : 0), hot = i === 0 || Math.sin(t * 0.9) > -0.2; if (hot) { arcs += `<circle cx="${x}" cy="${y}" r="${r * 2.6 * k}" fill="url(#arc)" opacity=".5"/><circle cx="${x}" cy="${y}" r="${r * 0.8 * k}" fill="url(#arc)"/>`; for (let n = 0; n < 9; n++) { const a = (V.play ? Math.random() : (n * 0.37) % 1) * 6.283, q = r * (0.7 + (V.play ? Math.random() : (n * 0.61) % 1) * 1.5); arcs += `<path d="M${x + Math.cos(a) * q * 0.55} ${y + Math.sin(a) * q * 0.32}l${Math.cos(a) * 4} ${Math.sin(a) * 2.4 + 1}" stroke="${n % 3 ? '#ffb347' : '#fff3d0'}" stroke-width=".9" stroke-linecap="round"/>`; } } }
    let n = 0; for (const q of waits[i]) { const k = q.prev ? Math.min(1, (t - q.prev.end) / 26) : 1; if (k < 1) at.set(q.i, way(q.prev.s, i, k)); else if (n < 3) { const [x, y] = POS[i].q; at.set(q.i, [x - n * 15, y - n * 11]); n++; } }
  });
  carts.forEach((e, i) => { const p = at.get(i); e.toggleAttribute('hidden', !p); if (p) e.setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})`); });
  f.querySelector('#w-arc').innerHTML = arcs; f.querySelector('#w-fin text').textContent = `${c.orders.filter((o) => c.now.per[o.id].end <= t).length} ready`;
}
// A dark order color, made light enough to read on the dark label.
const lift = (h) => `color-mix(in oklab, ${h} 62%, white)`;
// Where the light of the work is, how far it travels, and how big it is.
const ARC = { 0: [95, 191, 0, 9], 3: [553, 86, 0, 7] };
function tick(ts) {
  if (!V.play || X.S.route !== 'shop' || !document.getElementById('w-floor')) return; const dt = last ? Math.min(60, ts - last) : 16; last = ts; V.t += dt * 0.075;
  if (V.t >= END()) { V.t = END(); V.play = false; page(); return; } paintTime(); raf = requestAnimationFrame(tick);
}
export const shopApi = { tell, play: (v = true) => { V.play = v; last = 0; page(); if (v) raf = requestAnimationFrame(tick); }, at: (t) => { V.t = t; page(); }, reset: () => { V.say = null; V.op = null; V.t = START; if (state().downs.length || state().rush.length) change({ downs: [], rush: [], t: START }, 'system', 'reset the workshop week'); } };
