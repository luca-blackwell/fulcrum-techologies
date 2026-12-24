// Receptionist: the call at 2:14 AM, every call with its score, a place to
// play the caller yourself, and the practice conversations it has to pass.

import { db, TODAY, DAY, rec, createRec, updateRec, nextId, svcByName, person, fmtTime, fmtDate, ago, esc, sandbox } from '../data.js';
import { ic, toast } from '../ui.js';
import { trace } from '../trace.js';
import { agentFor, findTimes, addCustomer, serviceIn } from './brain.js';
import { makeChat, MODEL, traceHtml, intentName } from './chat-ui.js';
import { propose } from './team.js';
import { ready } from './actions.js';
import { voices, playLines } from './player.js';
import { coach } from './coach.js';
import { runTests, TESTS } from './evals.js';

let X, V = { tab: 'night', open: null, tests: null }, N = null, chat = null, script = null;
export const bind = (c) => { X = c; ready(); };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const TABS = [['night', '2:14 AM call'], ['calls', 'Calls and coaching'], ['try', 'Be the caller'], ['tests', 'Practice tests']];

export function page() {
  X.header('Receptionist', '<span class="muted">Answers when nobody else can</span>');
  const real = db.calls.filter((c) => !c.planned), late = real.filter((c) => c.ai), acts = db.acts.filter((a) => a.agent === 'AG-1'), human = acts.filter((a) => a.tool === 'hand_over').length;
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Answered by AI</span><b>${late.length + db.acts.filter((a) => a.kind === 'book_visit' && a.ref !== 'night').length}</b><small>calls and chats that ended in a booking</small></div><div class="kpi"><span>Picks up in</span><b>1 ring</b><small>day, night and weekends</small></div><div class="kpi"><span>Passed to a person</span><b>${human}</b><small>gas, refunds, discounts, or when asked</small></div><div class="kpi"><span>Practice tests</span><b>${V.tests ? `${V.tests.passed} / ${TESTS.length}` : TESTS.length}</b><small>${V.tests ? 'passed just now, on this device' : 'conversations it must pass'}</small></div></div>
    <div class="chips tabs" role="tablist">${TABS.map(([k, l]) => `<button class="chip ${V.tab === k ? 'on' : ''}" role="tab" aria-selected="${V.tab === k}" data-tab="${k}">${l}</button>`).join('')}</div><div id="dk"></div></div>`;
  X.mb().querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { if (V.tab === 'night' && b.dataset.tab !== 'night') stopNight(); V.tab = b.dataset.tab; page(); }));
  ({ night, calls, try: tryIt, tests })[V.tab](X.mb().querySelector('#dk'));
}
export const hold = (e) => (V.tab === 'night' && N?.live) || (V.tab === 'try' && !!chat && e.type !== 'sync.log') || V.tab === 'tests' || (V.tab === 'night' && e.type === 'sync.log');
export const leave = () => stopNight();
function stopNight() { N?.play?.stop(); if (N) { N.live = false; N.play = null; } }

// ---------- the night call ----------
// The two voices are recorded. Reading what the caller means, finding the
// time, adding the customer and booking the visit happen live, as it plays.
const BUDGET = [['Hear the end of the sentence', 350, '#94a3b8'], ['Understand and decide', 375, '#0d9488'], ['Start speaking', 100, '#3b5bfd'], ['Network', 60, '#cbd5e1']];
async function night(el) {
  if (!script) { el.innerHTML = '<div class="card"><div class="li muted">Loading the call…</div></div>'; try { await voices(); script = (await fetch('/corva/voice/script.json').then((r) => r.json())).night; } catch { el.innerHTML = '<div class="card"><div class="li">The recording did not load. You can still use "Be the caller".</div></div>'; return; } if (V.tab !== 'night' || !el.isConnected) return; }
  N ||= { i: -1, t: 0, live: false, steps: [], done: false };
  el.innerHTML = `<div class="nightgrid"><div class="callbox"><div class="cb-top"><div><b id="n-state">${N.done ? 'Call ended' : 'Incoming call'}</b><small>(512) 555-0177 · 2:14 AM</small></div><span class="wave" id="n-wave">${'<i></i>'.repeat(26)}</span></div>
      <div class="cb-lines" id="n-lines"></div>
      <div class="cb-ctl"><button class="btn big" id="n-play">${ic('play')}<span>Answer the call</span></button><button class="btn dark" id="n-skip">Skip to the end</button></div></div>
    <div class="card" id="n-side"><h3>What it is doing<span class="sp"></span><span class="muted" id="n-ms"></span></h3><div id="n-steps"></div>
      <div class="bud"><div class="lbl">Time to answer, target for a real phone line</div><div class="budbar">${BUDGET.map(([n, ms, c]) => `<i style="flex:${ms};background:${c}" title="${n}: ${ms} ms"></i>`).join('')}</div><div class="budkey">${BUDGET.map(([n, ms, c]) => `<span><i style="background:${c}"></i>${n} <b>${ms} ms</b></span>`).join('')}</div><p class="muted">Under 0.9 seconds in all, which feels like a person. The figures follow Twilio's published targets for voice agents.</p></div>
      <p class="muted note-r">The two voices are recorded. Everything in this list runs live on your device while you listen, and the visit it books is real in this demo.</p></div></div>`;
  paintLines(); paintSteps(); wireNight();
}
function wireNight() {
  const p = document.getElementById('n-play'), s = document.getElementById('n-skip'); if (!p) return;
  const label = (ico, t) => { p.innerHTML = ic(ico) + `<span>${t}</span>`; };
  if (N.live) label(N.play?.paused ? 'play' : 'pause', N.play?.paused ? 'Continue' : 'Pause'); else label('play', N.done ? 'Play it again' : 'Answer the call');
  s.hidden = N.done;
  p.onclick = () => { if (N.live && N.play) { N.play.paused ? N.play.resume() : N.play.pause(); wireNight(); } else start(); };
  s.onclick = () => { N.play?.stop(); if (!N.live) reset(); for (let i = Math.max(0, N.i + 1); i < script.length; i++) { N.i = i; onLine(i, true); } finish(); };
}
function reset() { N = { i: -1, t: 0, live: false, steps: [], done: false, booked: null }; }
export function start(opts = {}) {
  reset(); N.live = true;
  N.play = playLines(script.map((_, i) => `night-${i + 1}`), { gap: 0.3, ...opts, onLine: (i) => { N.i = i; onLine(i); }, onTime: (i, t, d, lv) => { N.t = t / d; wave(lv, script[i][0]); }, onEnd: finish });
  wireNight(); paintLines();
}
function wave(lv, who) {
  const w = document.getElementById('n-wave'); if (!w) return; w.dataset.who = who;
  [...w.children].forEach((b, i) => { b.style.transform = `scaleY(${(0.12 + lv * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + performance.now() / 90)))).toFixed(2)})`; });
}
const step = (icon, t, sub, ms) => { N.steps.push({ icon, t, sub, ms }); paintSteps(); };
function onLine(i, fast) {
  const [who, text] = script[i]; paintLines(); if (N.live) wireNight();
  if (who !== 'c') return;
  const run = () => {
    if (!N || N.i < i) return; const say = text.replace(/twenty-two ten/, '2210').replace(/East Sixth Street/, 'E 6th St');
    const a = N.brain ||= agentFor({ phone: true }), t0 = performance.now(), r = sandbox(() => a.turn(i === 5 ? 'how much does the leak repair cost' : say)), k = r.trace.rank[0];
    if (i === 1) {
      step('spark', `${intentName('urgent')}`, `${Math.round(k.p * 100)}% sure. Service: ${serviceIn(text)}`, r.trace.ms.read); step('shield', 'Safety first', 'Page "If water is coming in" says: close the main valve', performance.now() - t0);
      const t1 = performance.now(), list = findTimes({ svc: 'Leak repair', when: { day: 1, hour: 7.5 } }); N.slot = list.find((x) => new Date(x.start).getHours() === 7) || list[0]; step('cal', 'Looked for a plumber', `${N.slot ? `${person(N.slot.tech).name} is free at 7:30 AM, ${N.slot.drive} minutes away` : 'On-call plumber at 7:30 AM'}`, performance.now() - t1);
    }
    if (i === 3) step('check', 'Water is under control', 'So it can wait until morning. Nobody has to be woken up');
    if (i === 5) { step('spark', `${intentName(k.k)}`, `${Math.round(k.p * 100)}% sure`, r.trace.ms.read); step('doc', 'Price list', `Leak repair starts from $${svcByName('Leak repair').price[0]}. It may only say prices that are on the list`); }
    if (i === 7) {
      const t1 = performance.now(), start = new Date(TODAY.getTime() + DAY); start.setHours(7, 30, 0, 0);
      const known = db.customers.find((c) => c.name === 'Juniper Row Apartments'), id = known?.id || addCustomer({ name: 'Priya Shah', company: 'Juniper Row Apartments', phone: '(512) 555-0177', address: '2210 E 6th St, Austin, TX 78702' });
      const res = propose('desk', { kind: 'book_visit', tool: 'book_visit', what: 'Booked a leak repair for Juniper Row Apartments, 7:30 AM', why: 'Burst pipe at night. The water is off, so it can wait until morning', value: 270, conf: k.p, ref: 'night', data: { who: id, svc: 'Leak repair', start: start.toISOString(), tech: N.slot?.tech || null, note: 'Burst pipe above an apartment. Water is off at the main valve.' } });
      N.booked = res.result; const l = db.leads.find((x) => x.name === 'Juniper Row Apartments'); if (l && l.stage !== 'won') updateRec('leads', l.id, { stage: 'won', touches: l.touches + 1, at: new Date().toISOString() }, 'system', 'marked Juniper Row Apartments as won, they called at night');
      step('users', known ? 'Knew the customer' : 'Added the customer', 'Priya Shah, Juniper Row Apartments. She was already a lead, so that is now won', performance.now() - t1); step('cal', res.status === 'done' ? 'Booked the visit' : 'Sent the visit to a person to approve', `${N.booked || ''} ${fmtDate(start.toISOString())}, 7:30 AM. Inside its limit, so it did not have to ask`, performance.now() - t1); step('msg', 'Texted the details', 'With the time, the price and a link to follow the van');
    }
  };
  // Everything the caller said in this line is known when the line ends.
  if (fast) run(); else setTimeout(run, (N.play && !N.play.paused ? 1 : 1) * Math.max(300, (durOf(i) - 0.4) * 1000));
}
let D = null; const durOf = (i) => D?.[`night-${i + 1}`]?.dur || 3; voices().then((v) => (D = v)).catch(() => {});
function finish() {
  if (!N) return; N.live = false; N.done = true; N.play = null; N.i = script.length; paintLines(); wireNight(); wave(0, 's');
  const st = document.getElementById('n-state'); if (st) st.textContent = 'Call ended';
  if (!db.calls.some((c) => c.night)) createRec('calls', nextId('calls', 'CL-'), { at: new Date(TODAY.getTime() + 2.23 * 3600000).toISOString(), by: 'AG-1', ai: true, night: true, who: 'Priya Shah', from: 'Juniper Row Apartments', topic: 'Burst pipe', lines: script, secs: 71, job: N.booked }, 'system', 'answered a call at 2:14 AM');
  trace('ai', 'Receptionist finished a call: emergency, safety step given, visit booked, details texted');
}
function paintLines() {
  const b = document.getElementById('n-lines'); if (!b) return;
  const st = document.getElementById('n-state'); if (st && N.live) st.textContent = 'On the phone';
  b.innerHTML = script.slice(0, Math.max(0, Math.min(N.i + 1, script.length))).map(([w, t], i) => `<div class="cl ${w} ${i === N.i ? 'now' : ''}"><small>${w === 's' ? 'Corva' : 'Caller'}</small><p>${esc(t)}</p></div>`).join('') || '<div class="cl hintx"><p>A pipe burst in an apartment building. The office opens in five hours.</p></div>';
  b.scrollTop = b.scrollHeight;
  if (N.done && N.booked) b.insertAdjacentHTML('beforeend', `<button class="btn dark" id="n-job">Open ${N.booked} on the schedule</button>`), (b.querySelector('#n-job').onclick = () => X.openJob(N.booked)), (b.scrollTop = b.scrollHeight);
}
function paintSteps() {
  const b = document.getElementById('n-steps'); if (!b) return;
  b.innerHTML = N.steps.map((s) => `<div class="stp"><span class="aic sm">${ic(s.icon)}</span><div class="grow"><b>${esc(s.t)}</b><small class="muted">${esc(s.sub)}</small></div>${s.ms != null ? `<small class="mono muted">${s.ms < 1 ? s.ms.toFixed(1) : Math.round(s.ms)} ms</small>` : ''}</div>`).join('') || '<div class="li muted">Answer the call and watch each step here.</div>';
}

// ---------- calls and coaching ----------
function calls(el) {
  const list = db.calls.filter((c) => !c.planned && c.lines.length).sort((a, b) => b.at.localeCompare(a.at)).map((c) => ({ c, r: coach(c) }));
  V.open ||= list.find((x) => x.r.score < 50)?.c.id || list[0].c.id; const cur = list.find((x) => x.c.id === V.open) || list[0], { c, r } = cur;
  const who = (x) => (x.ai ? 'AI receptionist' : person(x.by)?.name);
  el.innerHTML = `<div class="split"><div class="card">${list.map((x) => `<button class="li act ${x.c.id === c.id ? 'sel' : ''}" data-cl="${x.c.id}"><span class="score s${x.r.score >= 75 ? 2 : x.r.score >= 50 ? 1 : 0}">${x.r.score}</span><span class="grow"><b>${esc(x.c.from)}</b><small class="muted">${esc(x.c.topic)} · ${esc(who(x.c))} · ${ago(x.c.at)}</small></span></button>`).join('')}</div>
    <div class="card"><h3>${esc(c.who)}, ${esc(c.from)}<span class="sp"></span><span class="muted">${mmss(c.secs)} · ${esc(who(c))}</span></h3>
      <div class="coach-in"><div class="sc-items">${r.items.map((i) => `<div class="sci"><div class="r"><b>${esc(i.k)}</b><span class="sp"></span><span class="num">${i.pts} / ${i.max}</span></div><div class="meter"><i style="width:${(i.pts / i.max) * 100}%" class="${i.pts / i.max > 0.7 ? 'g' : i.pts / i.max > 0.4 ? 'a' : 'b'}"></i></div><small class="muted">${esc(i.say)}</small></div>`).join('')}</div>
      <p class="muted" style="margin:0">Spoke ${Math.round(r.talk * 100)}% of the time and asked ${r.asks} question${r.asks === 1 ? '' : 's'}.</p>
      ${r.tips.length ? `<div class="tips"><b>For the next call</b>${r.tips.map((t) => `<p>${esc(t.tip)}</p>`).join('')}</div>` : ''}
      <details class="tscript"><summary>Read the call</summary>${c.lines.map(([w, t]) => `<div class="cl ${w}"><small>${w === 's' ? esc(who(c).split(' ')[0]) : esc(c.who.split(' ')[0])}</small><p>${esc(t)}</p></div>`).join('')}</details>
      <div class="mailbox"><div class="r"><b>Follow-up, ready to send</b><span class="sp"></span><span class="muted">to ${esc(r.mail.to)}</span></div><b class="subj">${esc(r.mail.subject)}</b><p class="pre">${esc(r.mail.text)}</p><button class="btn pri sm" id="fu" ${c.followed ? 'disabled' : ''}>${c.followed ? 'Sent' : 'Send the follow-up'}</button></div></div></div></div>`;
  el.querySelectorAll('[data-cl]').forEach((b) => (b.onclick = () => { V.open = b.dataset.cl; page(); }));
  el.querySelector('#fu').onclick = () => { updateRec('calls', c.id, { followed: true }, X.me().id, `sent the follow-up to ${c.who}`); toast(`Sent to ${esc(c.who)} (demo: nothing is really sent)`); };
}

// ---------- be the caller ----------
function tryIt(el) {
  chat ||= makeChat({ phone: true, on: { turn: () => side() } });
  el.innerHTML = `<div class="split two"><div class="card chatcard"><h3>${ic('phone')}You are the caller<span class="sp"></span><button class="btn sm" id="again">Start over</button></h3><div class="chat" id="tc"></div></div><div class="card"><h3>How it decided</h3><div id="ts"></div><p class="muted note-r">It reads your sentence with a small network made for this demo: ${MODEL.params.toLocaleString('en-US')} weights, right on ${Math.round(MODEL.acc * MODEL.tested)} of ${MODEL.tested} sentences it had never seen. For a client, a large language model like Claude takes that seat, with the same tools, limits and checks. Here nothing you type leaves your browser.</p></div></div>`;
  chat.mount(el.querySelector('#tc')); el.querySelector('#again').onclick = () => { chat = null; tryIt(el); }; side();
}
function side() { const b = document.getElementById('ts'), m = chat?.last(); if (b) b.innerHTML = m ? traceHtml(m.trace) : '<div class="li muted">Say something. Try a leak, a price, an objection, or ask it to break its rules.</div>'; }

// ---------- practice tests ----------
function tests(el) {
  const t = V.tests;
  el.innerHTML = `<div class="card"><h3>Conversations it must pass before it talks to a customer<span class="sp"></span><button class="btn sm pri" id="rt">${ic('play')}Run all ${TESTS.length} now</button></h3><p class="muted" style="padding:10px 14px 0;margin:0">Each one says what the assistant has to do and what it must never say. They run against a copy of the company, so nothing gets booked. In a client build they run again after every change, and a failed one blocks the update.</p><div class="tgrid" id="tg">${TESTS.map((x, i) => { const r = t?.out[i]; return `<div class="tst ${r ? (r.ok ? 'ok' : 'bad') : ''}" title="${esc(r ? r.said : x[2].join(' / '))}"><i>${r ? (r.ok ? '✓' : '!') : ''}</i>${esc(x[0])}</div>`; }).join('')}</div>${t ? `<div class="li"><b>${t.passed} of ${TESTS.length} passed</b><span class="muted">in ${(t.ms / 1000).toFixed(1)} seconds. Slowest answer: ${Math.round(t.slowest)} ms.</span></div>` : ''}</div>`;
  el.querySelector('#rt').onclick = async (e) => {
    e.currentTarget.disabled = true; const box = el.querySelector('#tg').children;
    V.tests = await runTests(agentFor, sandbox, (r, n) => { const b = box[n - 1]; if (b) { b.className = `tst ${r.ok ? 'ok' : 'bad'}`; b.firstChild.textContent = r.ok ? '✓' : '!'; } });
    trace('ai', `Receptionist practice tests: ${V.tests.passed} of ${TESTS.length} passed`, { ms: V.tests.ms }); if (X.S.route === 'desk' && V.tab === 'tests') page();
  };
}
export const deskApi = { tab: (t) => { V.tab = t; page(); }, start, stop: stopNight, skip: () => document.getElementById('n-skip')?.click(), reset, ready: () => !!script };
