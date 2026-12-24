// Outreach: the emails, the test between subject lines, the answers, and the
// checks an email has to pass before it leaves.

import { db, rec, updateRec, ago, esc } from '../data.js';
import { ic, toast } from '../ui.js';
import { trace } from '../trace.js';
import { propose } from '../ai/team.js';
import { ready } from '../ai/actions.js';
import { agentFor } from '../ai/brain.js';
import { intentName } from '../ai/chat-ui.js';
import { write, check, makeBandit, gate, REPLIES } from './mail.js';

let X; const V = { tab: 'mail', id: 'LD-606', step: 0, draft: {}, bandit: null, run: 0, answers: {} };
export const bind = (c) => { X = c; ready(); };
export const mailTo = (id) => { V.tab = 'mail'; V.id = id; V.step = Math.min(2, rec('leads', id).touches); };
export const leave = () => { cancelAnimationFrame(V.run); V.run = 0; };
export const hold = (e) => e.type === 'sync.log' || (V.tab === 'mail' && document.activeElement?.id === 'm-body');
const TABS = [['mail', 'Emails'], ['test', 'Subject lines'], ['reply', 'Answers'], ['safe', 'Before it is sent']], LINES = ['Mesa Verde, one question', 'your building', 'Neil, 20 minutes next week?', 'Save 30% on maintenance today!!!'], RATES = [0.031, 0.044, 0.078, 0.008];
const list = () => db.leads.filter((l) => l.email && !['won', 'lost'].includes(l.stage));
const stopped = () => db.leads.filter((l) => l.stop).map((l) => l.id);

export function page() {
  X.header('Outreach', '<span class="muted">Cold emails, written for one company at a time</span>');
  const sent = db.leads.reduce((s, l) => s + l.touches, 0), ans = db.leads.filter((l) => ['replied', 'meeting', 'won'].includes(l.stage)).length, met = db.leads.filter((l) => ['meeting', 'won'].includes(l.stage)).length, wrote = db.leads.filter((l) => l.touches > 0).length;
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Emails sent</span><b>${sent}</b><small>to ${wrote} companies</small></div><div class="kpi"><span>Answered</span><b>${ans} / ${wrote}</b><small>companies wrote back</small></div><div class="kpi"><span>Meetings</span><b>${met}</b><small>booked in the calendar</small></div><div class="kpi"><span>Pressed "spam"</span><b>0.06%</b><small>Gmail's limit is 0.3%</small></div></div>
    <div class="chips tabs" role="tablist">${TABS.map(([k, l]) => `<button class="chip ${V.tab === k ? 'on' : ''}" role="tab" aria-selected="${V.tab === k}" data-tab="${k}">${l}</button>`).join('')}</div><div id="ob"></div></div>`;
  X.mb().querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { leave(); V.tab = b.dataset.tab; page(); }));
  ({ mail, test, reply, safe })[V.tab](X.mb().querySelector('#ob'));
}

// ---------- emails ----------
function mail(el) {
  const ls = list(), l = rec('leads', V.id) && ls.includes(rec('leads', V.id)) ? rec('leads', V.id) : ls[0]; if (!l) { el.innerHTML = '<div class="card"><div class="li muted">No lead with an email address yet. Find some on the Leads page.</div></div>'; return; } V.id = l.id;
  const key = `${l.id}-${V.step}`, m = V.draft[key] || write(l, V.step);
  el.innerHTML = `<div class="split"><div class="card">${ls.map((x) => `<button class="li ${x.id === l.id ? 'sel' : ''}" data-l="${x.id}"><span class="grow"><b style="font-weight:500">${esc(x.name)}</b><small class="muted" style="display:block">${esc(x.who)} · ${x.touches ? `${x.touches} sent` : 'nothing sent yet'}${x.stop ? ' · asked us to stop' : ''}</small></span></button>`).join('')}</div>
    <div class="card"><h3>To ${esc(l.who)}, ${esc(l.title)}<span class="sp"></span><span class="chips">${['First', 'After 3 days', 'Last one'].map((t, i) => `<button class="chip ${i === V.step ? 'on' : ''}" data-st="${i}">${t}</button>`).join('')}</span></h3>
      <div class="mform"><label>Subject<input id="m-sub" value="${esc(m.subject)}" maxlength="120"></label><label>Email<textarea id="m-body" rows="11" maxlength="2000">${esc(m.body)}</textarea></label><p class="muted" style="margin:0;font-size:12px">Written from one fact: ${esc(l.signal[0].toLowerCase() + l.signal.slice(1))}. This demo builds it from sentences we wrote. In a real one, a language model writes it and the same checks read it.</p></div>
      <div id="m-check"></div><div class="mform" style="padding-top:0"><div class="r"><button class="btn pri" id="m-send" ${l.stop ? 'disabled' : ''}>${ic('send')}${l.stop ? 'They asked us to stop' : 'Send'}</button><button class="btn" id="m-bad">Show a bad one</button><button class="btn" id="m-new">Start again</button></div></div></div></div>`;
  const $ = (q) => el.querySelector(q), read = () => ({ subject: $('#m-sub').value, body: $('#m-body').value });
  const show = () => { const c = check(read(), l); $('#m-check').innerHTML = `<div class="mcheck"><span class="score s${c.score >= 90 ? 2 : c.score >= 65 ? 1 : 0}">${c.score}</span><div class="rulesx">${c.rules.map(([ok, what, name]) => `<span class="${ok ? 'ok' : 'no'}" title="${esc(name)}">${ic(ok ? 'check' : 'eye')}${esc(what)}</span>`).join('')}</div></div>`; return c; };
  show(); $('#m-sub').oninput = $('#m-body').oninput = () => { V.draft[key] = read(); show(); };
  el.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { V.id = b.dataset.l; V.step = Math.min(2, rec('leads', V.id).touches); page(); })); el.querySelectorAll('[data-st]').forEach((b) => (b.onclick = () => { V.step = +b.dataset.st; page(); }));
  $('#m-new').onclick = () => { delete V.draft[key]; page(); };
  $('#m-bad').onclick = () => { V.draft[key] = { subject: 'Save 30% on World-Class maintenance SOLUTIONS!!!', body: 'I hope this email finds you well. We are a cutting-edge provider of innovative facility solutions that leverage synergy to streamline your operations, and we would love to reach out and touch base about how our seamless platform can help companies like yours achieve more in less time, guaranteed. Act now, this is a limited time discount. Do you have 45 minutes this week? Or next week? Who is the right person?' }; page(); };
  $('#m-send').onclick = () => {
    const c = check(read(), l), g = gate({ leads: [l], stopped: stopped() }), bad = g.find((x) => !x.ok && !x.wait); if (c.score < 65) return toast(`Not sent. It scores ${c.score}, and the outreach writer needs at least 65`); if (bad) return toast(`Not sent. ${bad.note}`);
    const r = propose('mail', { kind: 'send_emails', tool: 'send_email', what: `Email ${l.who} at ${l.name}`, why: `"${read().subject}", scores ${c.score}`, data: { leads: [l.id] }, conf: c.score / 100, ref: l.id });
    if (r.status === 'paused') return toast('The outreach writer is paused'); delete V.draft[key]; toast(r.status === 'waiting' ? 'Waiting for a yes on the AI team page' : `Sent to ${esc(l.who)}`, r.status === 'waiting' && { label: 'Open', run: () => X.route('ai') });
  };
}

// ---------- subject lines ----------
const COL = ['#3b5bfd', '#7c5cff', '#0d9488', '#d98a00'];
function test(el) {
  const b = (V.bandit ||= makeBandit(RATES, 11));
  el.innerHTML = `<div class="card"><h3>Which subject line gets answers?<span class="sp"></span><button class="btn sm pri" id="t-go">${V.run ? 'Stop' : b.n >= 800 ? 'Run it again' : b.n ? 'Go on' : 'Send 800 test emails'}</button></h3><svg id="t-svg" class="bandit" viewBox="0 0 760 210"></svg><div id="t-rows"></div><p class="muted note-r" id="t-note"></p></div>`;
  el.querySelector('#t-go').onclick = () => { if (V.run) { leave(); page(); return; } if (b.n >= 800) V.bandit = makeBandit(RATES, 11 + Math.floor(Math.random() * 1e4)); V.run = 1; page(); V.run = requestAnimationFrame(loop); };
  paint();
}
function loop() { const b = V.bandit; for (let i = 0; i < 4 && b.n < 800; i++) b.step(); if (!document.getElementById('t-svg')) { V.run = 0; return; } paint(); if (b.n < 800) V.run = requestAnimationFrame(loop); else { V.run = 0; trace('ai', `Subject line test: 800 simulated emails, "${LINES[b.arms.reduce((m, x, i, a) => (x.sent > a[m].sent ? i : m), 0)]}" won`); page(); } }
function paint() {
  const b = V.bandit, svg = document.getElementById('t-svg'); if (!svg) return; const best = b.best(), W = 760, H = 180, top = 0.15, X0 = 14, N = 150, LG = (z) => { let s = 0; while (z < 8) { s -= Math.log(z); z++; } return s + (z - 0.5) * Math.log(z) - z + 0.9189385 + 1 / (12 * z); };
  const curves = b.arms.map((a) => { const p = 1 + a.won, q = 30 + a.sent - a.won, c = LG(p + q) - LG(p) - LG(q); return Array.from({ length: N }, (_, i) => { const x = ((i + 0.5) / N) * top; return Math.exp(c + (p - 1) * Math.log(x) + (q - 1) * Math.log(1 - x)); }); }), mx = Math.max(...curves.flat());
  svg.innerHTML = `${[0, 0.05, 0.1, 0.15].map((t) => `<line x1="${X0 + (t / top) * (W - 28)}" x2="${X0 + (t / top) * (W - 28)}" y1="6" y2="${H}" stroke="#ececee"/><text x="${X0 + (t / top) * (W - 28)}" y="${H + 18}" text-anchor="${t === 0 ? 'start' : t === 0.15 ? 'end' : 'middle'}" font-size="11.5" fill="#7a7a80">${Math.round(t * 100)}%${t === 0.15 ? ' answer' : ''}</text>`).join('')}${curves.map((c, k) => { const pts = c.map((y, i) => `${(X0 + ((i + 0.5) / N) * (W - 28)).toFixed(1)} ${(H - (y / mx) * (H - 14)).toFixed(1)}`).join('L'); return `<path d="M${X0} ${H}L${pts}L${W - 14} ${H}Z" fill="${COL[k]}" opacity=".13"/><path d="M${pts}" fill="none" stroke="${COL[k]}" stroke-width="2"/>`; }).join('')}`;
  document.getElementById('t-rows').innerHTML = LINES.map((t, k) => `<div class="li"><i class="dotc" style="background:${COL[k]}"></i><span class="grow">${esc(t)}</span><span class="muted num">${b.arms[k].sent} sent, ${b.arms[k].won} answered</span><b class="num" style="width:96px;text-align:right;font-weight:500">${Math.round(best[k] * 100)}% best</b></div>`).join('');
  document.getElementById('t-note').innerHTML = `${b.n ? `After ${b.n} emails: <b>${b.won} answers</b>. Splitting them evenly would have given ${b.evenWon}. ` : ''}Each curve shows what we believe about one line: wide means unsure. For every email the system draws one guess from each curve and uses the highest, so good lines get used more while weak ones still get a chance. The people who answer are simulated.`;
}

// ---------- answers ----------
function read(r) {
  if (/take me off|unsubscribe|stop (writing|emailing)|remove me/i.test(r.text)) return { k: 'Wants us to stop', p: 1, act: 'stop', by: 'Rule', note: 'A rule reads this one, not the model, because it may never be missed.' };
  if (/out of office|on vacation|away until/i.test(r.text)) { const d = r.text.match(/until (\w+ \d+)/)?.[1]; return { k: 'Away', p: 1, act: 'later', by: 'Rule', note: `Writes again two days after ${d || 'they are back'}.` }; }
  const t = agentFor({}).turn(r.text); return { k: intentName(t.trace.intent), p: t.trace.p, act: 'answer', say: t.say, by: 'Model', ms: t.trace.ms.all };
}
function reply(el) {
  const rs = REPLIES.map((r) => ({ ...r, l: rec('leads', r.lead), a: read(r) }));
  el.innerHTML = `<div class="card">${rs.map((r, i) => `<div class="li wrap ans"><div class="grow"><b>${esc(r.l.who)}</b> <span class="muted">${esc(r.l.name)} · ${ago(r.l.at)}</span><p>${esc(r.text)}</p><div class="whys"><span class="up">${esc(r.a.k)}</span><span>${r.a.by === 'Rule' ? 'read by a rule' : `${Math.round(r.a.p * 100)}% sure, ${r.a.ms.toFixed(1)} ms`}</span></div>${r.a.say ? `<div class="mailbox" style="margin-top:8px"><div class="pre">${esc(`Hi ${r.l.who.split(' ')[0]},\n\n${r.a.say}\n\nRachel Brooks`)}</div></div>` : `<div class="muted" style="margin-top:6px">${esc(r.a.note)}</div>`}</div>${V.answers[i] || (r.a.act === 'stop' && r.l.stop) ? `<span class="pill st-done"><i></i>${V.answers[i] || 'Removed'}</span>` : `<button class="btn sm ${r.a.act === 'answer' ? 'pri' : ''}" data-an="${i}">${{ stop: 'Remove for good', later: 'Set the date', answer: 'Send this answer' }[r.a.act]}</button>`}</div>`).join('')}</div>`;
  el.querySelectorAll('[data-an]').forEach((b) => (b.onclick = () => {
    const i = +b.dataset.an, r = rs[i];
    if (r.a.act === 'stop') { V.answers[i] = 'Removed'; updateRec('leads', r.l.id, { stop: true, stage: 'lost' }, X.me().id, `took ${r.l.who} off every list`); } else if (r.a.act === 'later') { V.answers[i] = 'Jan 6'; updateRec('leads', r.l.id, { wakeAt: 'Jan 6' }, X.me().id, `will write to ${r.l.who} again on Jan 6`); } else { V.answers[i] = 'Sent'; updateRec('leads', r.l.id, { touches: r.l.touches + 1, stage: 'replied', at: new Date().toISOString() }, X.me().id, `answered ${r.l.who} at ${r.l.name}`); }
  }));
}
function safe(el) {
  const g = gate({ leads: list().filter((l) => !l.stop).slice(0, 6), stopped: stopped() });
  el.innerHTML = `<div class="card"><h3>${ic('shield')}Every email passes these, or it stays here</h3>${g.map((x) => `<div class="li"><span class="tick ${x.ok ? 'ok' : x.wait ? 'wait' : 'no'}">${ic(x.ok ? 'check' : 'clock')}</span><span class="grow"><b style="font-weight:500">${esc(x.name)}</b><span class="muted" style="display:block">${esc(x.note)}</span></span></div>`).join('')}<p class="muted note-r">Calls are stricter. In the US an AI voice may only call people who agreed to it first (FCC, February 2024), so Corva's assistant answers calls and never makes sales calls.</p></div>`;
}
export const outreachApi = { tab: (t) => { V.tab = t; page(); }, run: () => document.getElementById('t-go')?.click() };
