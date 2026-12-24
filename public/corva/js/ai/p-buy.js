// Negotiator: one order, three suppliers, and what the AI thinks each one
// would really accept. Or sit on the other side and try to beat it.

import { db, esc, fmtMoney } from '../data.js';
import { toast, ic } from '../ui.js';
import { trace } from '../trace.js';
import { propose } from './team.js';
import { ready } from './actions.js';
import { DAYS, TERMS, ROUNDS, rng, makeSeller, begin, round, guess, costOf, floorFor, versus, sit, compare } from './deal.js';

let X, timer = 0;
const WHO = ['Pecan Street Supply', 'Red River Wholesale', 'Juniper Trade'], COL = ['#3b5bfd', '#d98a00', '#7c5cff'], AI = '#0d9488';
const ORDERS = [
  { id: 'led', sku: 'LED-24', name: 'LED panels', qty: 120, list: 54, seed: 101 },
  { id: 'cap', sku: 'CAP-45', name: 'run capacitors', qty: 60, list: 18, seed: 402 },
  { id: 'gas', sku: 'R410-LB', name: 'pounds of refrigerant', qty: 90, list: 14, seed: 309 },
];
const V = { tab: 'watch', o: 'led', lane: null, T: {}, act: {}, G: null, play: false, near: false, mine: { p: 100, d: 10, n: 15 }, game: 0, bench: null };
export const bind = (c) => { X = c; ready(); };
export const leave = () => { clearTimeout(timer); V.play = false; };
export const hold = (e) => e.type === 'sync.log' || (V.play && e.coll !== 'acts');
const order = () => ORDERS.find((o) => o.id === V.o), usd = (n) => '$' + n.toFixed(2), short = (n) => (n >= 1000 ? fmtMoney(Math.round(n)) : usd(n)), earn = (n) => (n < 0 ? `you lose ${short(-n)}` : `you earn ${short(n)}`);
const start = (o, seed = o.seed) => { const r = rng(seed); V.T[o.id] = begin([0, 1, 2].map(() => makeSeller(r)), seed, 1); V.act[o.id] = null; V.lane = null; };
const table = () => { const o = order(); if (!V.T[o.id]) start(o); return V.T[o.id]; };

// ---------- what they write ----------
const pack = (x, o) => `${usd(x.p * o.list)} each, delivered in ${x.d} days, paid within ${x.n}`;
function says(e, o, T, l) {
  const x = e.x, prev = e.before, h = (e.k + (l?.i || 0)) % 2;
  if (e.by === 'them') return e.gone ? 'We cannot go that low. We will leave it there.' : e.yes ? `Yes, we can do that: ${pack(x, o)} days.` : e.k === 0 ? `For ${o.qty} ${o.name} our price is ${pack(x, o)} days.` : `${h ? 'We can come down a little' : 'The best we can do today is'}${h ? ':' : ''} ${pack(x, o)} days.`;
  if (e.out) return 'Thank you, but another offer works better for us this time.';
  if (e.take) return T?.over || !T ? 'That works for us. We will take it.' : 'That works for us. Please hold it while I hear from the others.';
  const lead = e.rival ? 'I have another offer that costs us less. ' : '', trade = prev && (prev.d !== x.d || prev.n !== x.n) ? `If ${prev.d < x.d ? 'you need more time to deliver' : prev.n > x.n ? 'we pay you sooner' : 'the terms change'}, can you do ` : null;
  return lead + (trade ? `${trade}${pack(x, o)} days?` : e.k === 1 ? `Hi, this is the negotiator at Corva Facilities. Could you do ${pack(x, o)} days?` : `${h ? 'We can go up to' : 'Could we meet at'} ${pack(x, o)} days${h ? '.' : '?'}`);
}

// ---------- the chart ----------
function chart(rows, o, { band, truth, limit = 1 }) {
  const W = 640, H = 250, L = 46, R = 14, T = 12, B = 24, ps = rows.flatMap((r) => r.pts.map((p) => p[1])).concat(limit, truth ?? limit, band ? [band.lo, band.hi] : []), lo = Math.min(...ps) - 0.03, hi = Math.max(...ps) + 0.03, x = (k) => L + (k / ROUNDS) * (W - L - R), y = (p) => T + ((hi - p) / (hi - lo)) * (H - T - B);
  const step = (hi - lo) * o.list > 24 ? 5 : (hi - lo) * o.list > 9 ? 2 : 1, ticks = []; for (let v = Math.ceil((lo * o.list) / step) * step; v <= hi * o.list; v += step) ticks.push(v);
  return `<svg class="nchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Offers per unit, round by round">${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v / o.list)}" y2="${y(v / o.list)}" stroke="#ececef"/><text x="${L - 7}" y="${y(v / o.list) + 4}" text-anchor="end">$${v}</text>`).join('')}
    ${band ? `<rect x="${L}" width="${W - L - R}" y="${y(band.hi)}" height="${Math.max(3, y(band.lo) - y(band.hi))}" fill="${AI}" opacity=".13"/><line x1="${L}" x2="${W - R}" y1="${y(band.mid)}" y2="${y(band.mid)}" stroke="${AI}" stroke-width="1.5" stroke-dasharray="5 5"/>` : ''}
    <line x1="${L}" x2="${W - R}" y1="${y(limit)}" y2="${y(limit)}" stroke="#e0433b" stroke-dasharray="2 4"/><text x="${W - R}" y="${y(limit) - 5}" text-anchor="end" fill="#c2362f">usual price ${usd(o.list)}</text>
    ${truth != null ? `<line x1="${L}" x2="${W - R}" y1="${y(truth)}" y2="${y(truth)}" stroke="#0b0b0c" stroke-width="1.5"/><text x="${W - R}" y="${y(truth) + 15}" text-anchor="end" fill="#0b0b0c" font-weight="600">real lowest price ${usd(truth * o.list)}</text>` : ''}
    ${rows.map((r) => `<polyline fill="none" stroke="${r.c}" stroke-width="${r.w || 2.4}" stroke-linejoin="round" opacity="${r.o || 1}" points="${r.pts.map(([k, p]) => `${x(k).toFixed(1)},${y(p).toFixed(1)}`).join(' ')}"/>${r.pts.map(([k, p]) => `<circle cx="${x(k).toFixed(1)}" cy="${y(p).toFixed(1)}" r="${r.w ? 2.4 : 3.6}" fill="#fff" stroke="${r.c}" stroke-width="2" opacity="${r.o || 1}"/>`).join('')}`).join('')}
    <text x="${L}" y="${H - 5}">start</text><text x="${W - R}" y="${H - 5}" text-anchor="end">round ${ROUNDS}</text></svg>`;
}
const line = (log, by) => log.filter((e) => e.by === by && !e.out && !e.gone && !(by === 'us' && e.take)).map((e) => [e.k, e.x.p]);
const key = (c, t, d) => `<span><i style="background:${c}${d ? ';opacity:.35' : ''}"></i>${t}</span>`;

// ---------- watch ----------
function watch() {
  const o = order(), T = table(), won = T.over?.won, pick = V.lane ?? won ?? T.lanes.filter((l) => l.state !== 'gone').sort((a, b) => costOf(a.theirs) - costOf(b.theirs))[0]?.i ?? 0, l = T.lanes[pick], x = l.theirs, g = guess(l.P, x.d, x.n), act = V.act[o.id] && db.acts.find((a) => a.id === V.act[o.id]), save = won != null ? (1 - T.lanes[won].theirs.p) * o.list * o.qty : 0;
  const state = (q) => (T.over && q.i === won ? ['st-done', 'Chosen'] : T.over && q.state !== 'gone' ? ['st-new', 'Not chosen'] : { open: ['st-in_progress', 'Talking'], held: ['st-scheduled', 'Offer on hold'], out: ['st-new', 'We said no'], gone: ['st-cancelled', 'Left'] }[q.state]);
  const end = won == null ? '' : `<div class="nend"><div><b>${usd(T.lanes[won].theirs.p * o.list)}</b><span>instead of ${usd(o.list)} each</span></div><div><b>${fmtMoney(Math.round(save))}</b><span>saved on this order</span></div><p>${act?.status === 'waiting' ? `${esc(act.reason)}, so it needs a yes. <button class="btn pri sm" id="n-ai">Open AI team</button>` : act?.status === 'declined' ? 'A person said no, so nothing was ordered.' : act ? 'Ordered. It is on the Stock page.' : 'The negotiator is paused, so nothing was ordered.'}</p></div>`;
  return `<div class="nbar"><div class="chips">${ORDERS.map((q) => `<button class="chip ${q.id === o.id ? 'on' : ''}" data-o="${q.id}">${q.qty} ${esc(q.name)}</button>`).join('')}</div><span class="sp"></span><button class="btn pri sm" id="n-go">${V.play ? 'Pause' : T.over ? 'Again, with new suppliers' : T.k ? 'Continue' : 'Start'}</button></div>
  <div class="nlanes">${T.lanes.map((q) => { const s = state(q); return `<button class="card nlane ${q.i === pick ? 'on' : ''} ${T.over && q.i !== won ? 'lost' : ''}" data-l="${q.i}" style="--c:${COL[q.i]}"><span class="r"><b>${esc(WHO[q.i])}</b><span class="sp"></span><span class="pill ${s[0]}"><i></i>${s[1]}</span></span><strong>${usd(q.theirs.p * o.list)}</strong><small>${q.theirs.d} days to deliver, ${q.theirs.n} days to pay</small></button>`; }).join('')}</div>
  ${end}
  <div class="split nsp"><div class="card"><h3>${esc(WHO[pick])}<span class="sp"></span><span class="muted" style="font-weight:400">${T.over ? `Finished after ${T.k} rounds` : `Round ${T.k} of ${ROUNDS}`}</span></h3>
      ${chart([{ c: COL[pick], pts: line(l.log, 'them') }, { c: AI, pts: line(l.log, 'us') }], o, { band: g, truth: T.over ? floorFor(l.s, x.d, x.n) : null })}
      <div class="nkey">${key(COL[pick], 'their offers')}${key(AI, 'our offers')}${key(AI, 'what the AI thinks is their lowest price', 1)}</div>
      <p class="note-r">${T.over ? 'The black line was hidden from the AI until now.' : `The AI only sees their offers. It is 80% sure their lowest price is between ${usd(g.lo * o.list)} and ${usd(g.hi * o.list)}.`} ${T.looked.toLocaleString('en-US')} ways to continue compared.</p></div>
    <div class="card nlog"><h3>Messages</h3><div class="nmsgs" id="n-ms">${l.log.map((e) => `<div class="nm ${e.by}"><p>${esc(says(e, o, T, l))}</p></div>`).join('')}</div></div></div>
  <div class="card nbench"><div class="grow"><b>Does it work with suppliers it has never met?</b><p class="muted">Same suppliers, same limit, four ways to buy. Average cost against the usual price, delivery and payment included.</p>${bench()}</div><button class="btn sm" id="n-bench" ${V.bench?.on ? 'disabled' : ''}>${V.bench?.on ? `${V.bench.n} of 60` : 'Try 60 new suppliers'}</button></div>`;
}
function bench() {
  const b = V.bench; if (!b?.n) return ''; const all = [['The AI', b.ai], ['Goes up a little every round', b.steady], ['Meets in the middle', b.split], ['Takes the first price', b.first]], m = Math.max(...all.map((x) => 1 - x[1] / b.n), 0.01);
  return `<div class="nbs">${all.map(([t, v], i) => { const s = 1 - v / b.n; return `<div><span>${t}</span><i><u style="width:${Math.max(1, (s / m) * 100)}%;background:${i ? '#b9bec7' : AI}"></u></i><b>${s >= 0 ? '−' : '+'}${Math.abs(s * 100).toFixed(1)}%</b></div>`; }).join('')}</div>`;
}
function runBench() { const b = (V.bench = { on: true, n: 0, ai: 0, steady: 0, split: 0, first: 0, seed: 1e6 + Math.floor(Math.random() * 1e8) }); const go = () => { if (!X.mb()?.querySelector('.nbench')) { b.on = false; return; } const c = compare(2, b.seed + b.n).cost; for (const k of ['ai', 'steady', 'split', 'first']) b[k] += c[k] * 2; b.n += 2; b.on = b.n < 60; page(); if (b.on) setTimeout(go, 20); }; go(); }
function finish() {
  const o = order(), T = table(), w = T.over.won; if (w == null) return; const x = T.lanes[w].theirs, total = Math.round(x.p * o.list * o.qty * 100) / 100;
  const r = propose('buy', { kind: 'place_order', tool: 'place_order', what: `Order ${o.qty} ${o.name} from ${WHO[w]} for ${fmtMoney(total)}`, why: `Best of three after ${T.k} rounds: ${usd(x.p * o.list)} each instead of ${usd(o.list)}, ${x.d} days to deliver, ${x.n} days to pay`, value: total, ref: o.id, data: { supplier: WHO[w], sku: o.sku, name: o.name, qty: o.qty, total, days: x.d, net: x.n } }); V.act[o.id] = r.id || null;
}
function tick() {
  clearTimeout(timer); if (!V.play) return; if (!X.mb()?.querySelector('.nlanes')) { V.play = false; return; } const T = table(), t0 = performance.now(); round(T); const l = T.lanes.find((q) => q.state === 'open') || T.lanes[0];
  trace('ai', `Negotiator, round ${T.k}: ${T.looked.toLocaleString('en-US')} ways compared so far, best offer in hand ${usd(Math.min(...T.lanes.filter((q) => q.state !== 'gone').map((q) => q.theirs.p), 9) * order().list)}`, { ms: performance.now() - t0 });
  if (T.over) { V.play = false; finish(); } page(); if (V.play) timer = setTimeout(tick, 2100);
}
function play(on = true) { V.play = on; clearTimeout(timer); if (on) timer = setTimeout(tick, 900); page(); }

// ---------- you are the supplier ----------
const LED = ORDERS[0];
function game() { V.game++; V.G = sit(9000 + Math.floor(Math.random() * 1e6)); V.mine = { p: +(V.G.me.floor + 0.24).toFixed(2), d: 10, n: 15 }; }
const left = (x) => (x.p - floorFor(V.G.me, x.d, x.n)) * LED.list * LED.qty;
function you() {
  if (!V.G) game(); const G = V.G, o = LED, m = V.mine, low = floorFor(G.me, m.d, m.n) * o.list, win = G.over && G.over !== 'out' && G.over !== 'walk', done = win ? (G.over === 'accept' ? G.mine : G.theirs) : null, g = G.theirs ? guess(G.P) : null, room = (1 - G.me.floor) * o.list * o.qty;
  const score = win ? Math.max(0, Math.round((left(done) / room) * 100)) : 0;
  return `<div class="split nsp"><div class="card"><h3>You sell ${o.qty} LED panels<span class="sp"></span><span class="muted" style="font-weight:400">Round ${Math.min(G.k + (G.over ? 0 : 1), ROUNDS)} of ${ROUNDS}</span></h3>
      <div class="nyou"><p>Your secret: below <b>${usd(low)}</b> each you lose money. Delivering fast and getting paid late cost you a bit more. The AI usually pays ${usd(o.list)} and does not know your number. Sell for as much as you can.</p>
      ${G.over ? `<div class="nend in"><div><b>${win ? short(Math.abs(left(done))) : 'No deal'}</b><span>${win ? (left(done) < 0 ? 'your loss' : 'your profit') : 'nobody earned anything'}</span></div>${g ? `<div><b>${usd(g.mid * o.list)}</b><span>its guess of your lowest price. It was ${usd(G.me.floor * o.list)}</span></div>` : ''}<p>${win && left(done) < 0 ? 'You sold below your lowest price.' : win ? `You kept ${score}% of what there was to win. ${score > 60 ? 'You bargain well.' : score > 35 ? 'A fair deal for both.' : 'It read you well.'}` : 'With no deal, both sides go home empty.'} <button class="btn pri sm" id="y-new">Play again</button></p></div>`
      : `<label>Price each <b>${usd(m.p * o.list)}</b><input type="range" id="y-p" min="0.6" max="1.2" step="0.005" value="${m.p}"></label>
      <div class="nopt"><span>Delivery</span><div class="chips">${DAYS.map((d) => `<button class="chip ${m.d === d ? 'on' : ''}" data-d="${d}">${d} days</button>`).join('')}</div></div><div class="nopt"><span>They pay in</span><div class="chips">${TERMS.map((d) => `<button class="chip ${m.n === d ? 'on' : ''}" data-n="${d}">${d} days</button>`).join('')}</div></div>
      <p class="${left(m) < 0 ? 'bad' : ''}" id="y-left">${left(m) < 0 ? `You would lose ${short(-left(m))}` : `You would earn ${short(left(m))}`}</p>
      <div class="r"><button class="btn pri" id="y-send">Send offer</button>${G.mine ? `<button class="btn" id="y-ok">Accept ${usd(G.mine.p * o.list)}, ${earn(left(G.mine))}</button>` : ''}<span class="sp"></span>${G.mine ? '<button class="btn" id="y-walk">Walk away</button>' : ''}</div>`}</div></div>
    <div class="card nlog"><h3>Messages</h3><div class="nmsgs" id="n-ms">${G.log.length ? G.log.map((e) => `<div class="nm ${e.by === 'us' ? 'them' : 'us'}"><p>${esc(e.by === 'us' ? says(e, o, null, null) : e.ok ? 'Deal. We accept your offer.' : e.walk ? 'No, thank you. We are leaving it there.' : `${o.qty} LED panels at ${pack(e.x, o)} days.`)}</p></div>`).join('') : '<p class="muted" style="padding:14px">Make the first offer. The AI answers in a few thousandths of a second.</p>'}</div></div></div>
    ${G.log.length ? `<div class="card"><h3>What the AI sees</h3>${chart([{ c: '#3b5bfd', pts: line(G.log, 'them') }, { c: AI, pts: line(G.log, 'us') }], o, { band: g, truth: G.over ? G.me.floor : null })}<div class="nkey">${key('#3b5bfd', 'your offers')}${key(AI, 'its offers')}${key(AI, 'where it thinks your lowest price is', 1)}</div></div>` : ''}`;
}

export function page() {
  const mb = X.mb(); if (!mb) return; const top = mb.scrollTop, focus = document.activeElement?.id;
  X.header('Negotiator', '<span class="muted">Simulated suppliers</span>');
  mb.innerHTML = `<div class="dash nego"><div class="chips tabs"><button class="chip ${V.tab === 'watch' ? 'on' : ''}" data-t="watch">Watch it buy</button><button class="chip ${V.tab === 'you' ? 'on' : ''}" data-t="you">Be the supplier</button></div>${V.tab === 'you' ? you() : watch()}</div>`;
  mb.scrollTop = top; const ms = mb.querySelector('#n-ms'); if (ms) ms.scrollTop = ms.scrollHeight; if (focus) mb.querySelector('#' + CSS.escape(focus))?.focus({ preventScroll: true });
  const on = (q, f) => { const e = mb.querySelector(q); if (e) e.onclick = f; }, all = (q, f) => mb.querySelectorAll(q).forEach((e) => (e.onclick = () => f(e)));
  all('[data-t]', (e) => { V.tab = e.dataset.t; V.play = false; clearTimeout(timer); page(); mb.scrollTop = 0; });
  all('[data-o]', (e) => { V.o = e.dataset.o; V.lane = null; const T = table(); play(!T.over); });
  all('[data-l]', (e) => { V.lane = +e.dataset.l; page(); });
  on('#n-go', () => { const T = table(); if (T.over) { start(order(), 1 + Math.floor(Math.random() * 1e8)); play(); } else play(!V.play); });
  on('#n-ai', () => X.route('ai')); on('#n-bench', runBench);
  if (V.tab === 'watch' && !V.near) { V.near = true; play(); }
  // your side
  const G = V.G, sl = mb.querySelector('#y-p'), show = () => { const w = left(V.mine), q = mb.querySelector('#y-left'); q.textContent = w < 0 ? `You would lose ${short(-w)}` : `You would earn ${short(w)}`; q.className = w < 0 ? 'bad' : ''; };
  if (sl) sl.oninput = () => { V.mine.p = +sl.value; sl.parentNode.querySelector('b').textContent = usd(V.mine.p * LED.list); show(); };
  all('[data-d]', (e) => { V.mine.d = +e.dataset.d; page(); }); all('[data-n]', (e) => { V.mine.n = +e.dataset.n; page(); });
  on('#y-send', () => { const t0 = performance.now(); versus(G, { ...V.mine }); trace('ai', 'Negotiator read your offer and answered', { ms: performance.now() - t0 }); if (G.over === 'take') toast('It took your offer'); page(); });
  on('#y-ok', () => { G.log.push({ k: G.k, by: 'them', x: G.mine, ok: true }); G.over = 'accept'; page(); });
  on('#y-walk', () => { G.log.push({ k: G.k, by: 'them', x: G.mine, walk: true, gone: true }); G.over = 'walk'; page(); });
  on('#y-new', () => { game(); page(); });
}
export const buyApi = { fresh: () => { V.tab = 'watch'; V.o = 'led'; V.near = true; start(ORDERS[0]); play(); }, stop: () => { V.play = false; clearTimeout(timer); }, get state() { return V; } };
