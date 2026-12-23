// The sheet at the bottom: what went wrong, the ways out, and who signs.
import { MODELS } from './data.js';
import { app, actions, $, stamp, lateCount } from './state.js';
import { decide, PEOPLE, TWO_PEOPLE_OVER } from './policy.js';
import { DeskClient, newRoom } from './desk-client.js';
import { newKey, words, digestOf } from './desk.js';
import { choose } from './session.js';
import { isAsk } from './events.js';
import { notes, noThanks } from './notes.js';
import { compact, esc, money, num, plural } from './util.js';

const el = $('#sheet');
let desk = null; // the conversation with the server while a phone is signing

export function closeSheet() { el.hidden = true; hangUp(); }
function hangUp() { desk?.close(); desk = null; }

export function thinking() {
  const { title, nothing } = app.pending, n = lateCount(app.st, nothing);
  hangUp(); el.hidden = false; el.className = 'sheet glass';
  el.innerHTML = `<div class="sh"><div><h2>${esc(title)}</h2><p>${isAsk(app.pending.hit) ? 'Looking for room in the week.' : n ? `If nobody acts, <b class="red">${plural(n, 'order')} ${n === 1 ? 'is' : 'are'} late</b> and it costs <b class="red">${money(nothing.fees)}</b>.` : 'No order is affected yet.'}</p></div></div>
    <div class="think"><canvas id="spark" width="900" height="120"></canvas><div class="tl"><span id="tried">Trying other plans…</span><span id="bestn"></span></div></div>`;
}

// The best cost found so far, falling as more plans are tried.
export function progress(x, history, worst) {
  const c = $('#spark'); if (!c) return;
  $('#tried').textContent = `${num(x.tried)} plans tried`; $('#bestn').textContent = `Best so far ${money(x.best)}`;
  const g = c.getContext('2d'), W = c.width, H = c.height, reach = Math.max(0.02, x.tried / x.total) * W;
  const y = (v) => 8 + (1 - Math.min(1, v / Math.max(worst, 1))) * (H - 16);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,0,0,.1)'; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(0, 8); g.lineTo(W, 8); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(0, 8); history.forEach((v, i) => g.lineTo((i + 1) / history.length * reach, y(v)));
  g.strokeStyle = '#0b0b0c'; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
  g.lineTo(reach, H); g.lineTo(0, H); g.closePath(); g.fillStyle = 'rgba(0,0,0,.05)'; g.fill();
}

export function choices() {
  const p = app.pending, top = p.options.slice(0, 3);
  hangUp();
  const ask = isAsk(p.hit), value = p.hit.kind === 'order' ? p.hit.qty * MODELS[p.hit.model].price : 0;
  if (!ask && !lateCount(app.st, p.nothing) && p.options[0].total < 1) {
    el.innerHTML = `<div class="sh"><div><h2>${esc(p.title)}</h2><p>No order is affected. This week’s plan already had room for it.</p></div><button class="btn dark" data-act="0">Carry on</button></div>`;
    return;
  }
  el.className = 'sheet glass ready';
  el.innerHTML = `<div class="sh"><div><h2>${ask ? 'Can we say yes?' : ['One way out', 'Two ways out', 'Three ways out'][top.length - 1]}</h2><p>${esc(p.title)}. ${ask ? `${value ? `It’s worth ${money(value)}. ` : ''}${p.nothing.fees > 1 ? `Squeezed in last, it would cost <b class="red">${money(p.nothing.fees)}</b> in late fees.` : 'There is room for it.'}` : `Doing nothing costs <b class="red">${money(p.nothing.fees)}</b>.`}</p></div>${ask ? '<button class="btn light" data-decline>Say no</button>' : ''}</div>
    <div class="opts">${top.map(option).join('')}</div>
    <p class="foot">${num(p.tried)} possible weeks simulated in ${(p.ms / 1000).toFixed(1)} seconds, on this device.</p>`;
}
function option(o, i) {
  const spend = o.spend < -0.5 ? `Saves ${money(-o.spend)} of outside work` : `${money(Math.max(0, o.spend))} to do it`;
  return `<article class="opt${i ? '' : ' best'}"><div class="oth"><h3>${esc(isAsk(app.pending.hit) && o.id !== 'later' ? 'Yes, ' + o.name[0].toLowerCase() + o.name.slice(1) : o.name)}</h3>${i ? '' : '<span>Cheapest</span>'}</div><p>${esc(o.say)}</p>
    <b class="tot">${money(o.total)}</b><ul><li>${o.late ? `<span class="red">${plural(o.late, 'order')} late</span>` : 'Every order on time'}</li><li>${spend}</li><li title="The same plan run through 100 weeks where jobs run long and machines jam">In a rough week: ${money(o.rough?.mid ?? o.total)}</li></ul>
    <button class="btn ${i ? 'light' : 'dark'}" data-act="${i}">${o.spend > TWO_PEOPLE_OVER ? 'Ask for approval' : 'Approve'}</button>
    <small class="proof" title="Worked out separately: no plan of this kind, however clever, can cost less than this">${o.total - o.floor < 1 ? 'Proven: can’t be done for less' : `Proven minimum: ${money(o.floor)}`}</small></article>`;
}

// ---------------------------------------------------------------- signing

const picked = () => app.pending?.options?.[app.pending.pick];

// The only way a plan reaches the factory. The gate decides here, whoever calls.
function settle(o, who, signed = []) {
  const v = decide(who, { type: 'approve_plan', amount: Math.max(0, o.spend), signed });
  if (!v.ok) return v;
  const before = app.s, hit = app.pending.hit;
  app.s = choose(before, { lever: o.id, prio: o.prio, bias: o.bias });
  app.notes = app.storm ? null : notes(before, app.s, o.id);
  const names = [...signed, who].map((p) => PEOPLE[p].name).join(' and ');
  app.log.add(stamp(), names, `Approved “${o.name}” for ${money(Math.max(0, o.spend))}`);
  app.pending = null; closeSheet(); actions.approved();
  return v;
}

// A customer’s question can also get a no: the week goes back to how it was.
function decline() {
  const p = app.pending; if (!p?.options || !app.undo) return;
  app.notes = noThanks(app.st, p.hit);
  app.log.add(stamp(), PEOPLE.dana.name, `Said no: ${p.title}`);
  app.s = app.undo; app.pending = null; closeSheet(); actions.declined();
}

// Dana runs the floor and asks. Big spending needs a second person.
export function ask(i) {
  const o = app.pending?.options?.[i]; if (!o) return false;
  app.pending.pick = i;
  if (settle(o, 'dana').ok) return true;
  app.log.add(stamp(), PEOPLE.dana.name, `Asked to approve “${o.name}” for ${money(o.spend)}`);
  // Someone's own orders never leave this device, so the server can't check those.
  const phone = !app.own && !app.tour && !app.storm;
  el.innerHTML = `<div class="sh"><div><h2>Two people sign for ${money(o.spend)}</h2><p>Anything over ${money(TWO_PEOPLE_OVER)} needs a second person. Dana already asked for this one.</p></div></div>
    <div class="signs${phone ? ' three' : ''}"><button class="sig" data-sign="dana"><i>DW</i><span><b>Sign again as Dana</b><small>Operations manager</small></span></button>
    <button class="sig" data-sign="robert"><i class="k">RH</i><span><b>Sign as Robert Hale</b><small>Plant director</small></span></button>
    ${phone ? `<button class="sig" data-phone><i class="k"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5.5" y="2.5" width="9" height="15" rx="2"/><path d="M9 14.8h2"/></svg></i><span><b>${compact() ? 'Send it to Robert' : 'Sign on your phone'}</b><small>${compact() ? 'He signs on another phone' : 'Be Robert, on a second device'}</small></span></button>` : ''}</div><p class="foot" id="sigr"></p>`;
  return false;
}
export function sign(who) {
  const o = picked(); if (!o || settle(o, who, ['dana']).ok) return;
  app.log.add(stamp(), PEOPLE[who].name, 'Refused: tried to approve their own request');
  $('#sigr').innerHTML = '<b class="red">Refused.</b> Nobody can approve their own request.';
}

async function qr(text) {
  const { default: qrcode } = await import('/corva/js/vendor-qrcode.js');
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" width="184" height="184" shape-rendering="crispEdges" role="img" aria-label="QR code to approve on your phone"><path fill="#fff" d="M-3-3h${n + 6}v${n + 6}h-${n + 6}z"/><path d="${d}"/></svg>`;
}

// Ask the server to collect the second signature. It works the price out again
// by itself; the answer only counts if it is for exactly this plan.
async function signOnPhone() {
  const o = picked(), job = app.job; if (!o) return;
  const say = (html) => { if ($('#sigr')) $('#sigr').innerHTML = html; };
  hangUp(); say('The server is checking the price…');
  const line = desk = new DeskClient(newRoom()), live = () => desk === line && job === app.job && picked() === o;
  try {
    const { acts } = choose(app.s, { lever: o.id, prio: o.prio, bias: o.bias }), digest = await digestOf(acts), key = await newKey();
    let over = false;
    const news = (m) => {
      if (over || !live() || m.digest !== digest) return;
      if (m.news === 'join' || (m.joined && m.status === 'waiting')) $('#phs').textContent = 'Phone connected. Waiting for Robert…';
      if (m.status === 'approved') { over = true; settle(o, 'robert', ['dana']); }
      if (m.status === 'refused') { over = true; app.log.add(stamp(), PEOPLE.robert.name, `Refused “${o.name}”`); choices(); actions.toast('Robert said no. Pick another way.', 'dark'); }
    };
    line.onNews = news;
    const r = await line.send({ type: 'open', pub: key.pub, sig: await key.sign(words.ask(line.room, digest)), acts, spend: o.spend });
    if (!live()) return;
    if (!r.ok) return say(`<b class="red">The server refused.</b> ${esc(r.why)}`);
    const link = `${location.origin}/lineshaft/approve/#${line.room}.${r.ticket}`, code = await qr(link);
    if (!live()) return;
    el.innerHTML = `<div class="phone">${code}<div><h2>Scan to approve ${money(r.summary.spend)}</h2><p>The server ran the week again and got the same price. The code works once, for ten minutes.</p><p class="wait"><i></i><span id="phs">Waiting for your phone…</span></p><button class="lk" data-link>${navigator.share && compact() ? 'Send the link' : 'Copy the link'}</button> <button class="lk" data-back>Back</button></div></div>`;
    $('[data-link]').onclick = async (e) => {
      const b = e.currentTarget;
      try { if (navigator.share && compact()) await navigator.share({ title: `Approve ${money(r.summary.spend)}`, url: link }); else { await navigator.clipboard.writeText(link); b.textContent = 'Copied'; } } catch (x) { if (x.name !== 'AbortError') b.textContent = 'Couldn’t copy it. Scan the code.'; }
    };
    // If the connection drops, ask where things stand.
    const timer = setInterval(async () => { if (over || !live()) return clearInterval(timer); if (line.ws) return; try { const l = await line.send({ type: 'look' }); if (l.ok) news(l); } catch { /* still offline */ } }, 3000);
  } catch {
    if (live()) { hangUp(); say('The server can’t be reached right now. Sign here instead.'); }
  }
}

el.onclick = (e) => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.act != null) ask(Number(d.act));
  else if (d.sign) sign(d.sign);
  else if (d.phone != null) signOnPhone();
  else if (d.back != null) choices();
  else if (d.decline != null) decline();
  else if (d.storm) actions.stormAction(d.storm);
  else if (d.mv) actions.moveAction(d.mv);
};
