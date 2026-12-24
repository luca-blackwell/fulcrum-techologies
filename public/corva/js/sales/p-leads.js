// Leads: the pipeline, and the search that fills it.

import { db, rec, createRec, updateRec, nextId, fmtMoney, ago, esc, logSync } from '../data.js';
import { ic, toast, openOverlay, closeOverlay } from '../ui.js';
import { trace } from '../trace.js';
import { propose } from '../ai/team.js';
import { ready } from '../ai/actions.js';
import { UNIVERSE, readAsk, askText, search, scoreCompany, enrich, chance } from './finder.js';
import { mailTo } from './p-outreach.js';

let X; const V = { ask: '', res: null, got: {}, busy: null };
export const bind = (c) => { X = c; ready(); };
export const hold = () => !!V.busy;
const STAGES = [['new', 'New'], ['contacted', 'Contacted'], ['replied', 'Replied'], ['meeting', 'Meeting'], ['won', 'Won']];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const withScore = (l) => ({ ...l, score: scoreCompany({ kind: '', heat: 20, ...l }).score });

export function page() {
  const money = X.role().money || X.S.role !== 'finance', live = db.leads.filter((l) => !['won', 'lost'].includes(l.stage)).map(withScore), exp = live.reduce((s, l) => s + l.value * chance(l), 0), total = live.reduce((s, l) => s + l.value, 0);
  X.header('Leads', '<span class="muted">Companies that may become customers</span>');
  X.mb().innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Open leads</span><b>${live.length}</b><small>${live.filter((l) => l.stage === 'replied').length} answered, waiting for us</small></div><div class="kpi"><span>If all said yes</span><b>${fmtMoney(total)}</b><small>a year</small></div><div class="kpi"><span>Likely</span><b>${fmtMoney(exp)}</b><small>each one times its chance</small></div><div class="kpi"><span>Found by AI</span><b>${db.leads.filter((l) => l.found).length + 9} / ${db.leads.length}</b><small>the rest came by phone</small></div></div>
    <div class="card"><h3>${ic('target')}Find new companies<span class="sp"></span><span class="muted" style="font-weight:400">Made-up companies, simulated data providers</span></h3>
      <form id="lf" class="askf"><input id="lf-in" value="${esc(V.ask)}" placeholder="Hotels with more than 50 people" autocomplete="off" aria-label="Describe who you are looking for"><button class="btn pri">Find</button></form>
      <div class="chips" style="padding:0 14px 12px">${['Hotels with more than 50 people', 'Schools that failed a fire inspection', 'Restaurants in Round Rock', 'Anyone hiring a maintenance manager'].map((t) => `<button class="chip" data-ask="${esc(t)}">${esc(t)}</button>`).join('')}</div>${V.res ? found() : ''}</div>
    <div class="pipe">${STAGES.map(([k, n]) => { const ls = db.leads.filter((l) => l.stage === k).map(withScore).sort((a, b) => b.value * chance(b) - a.value * chance(a)); return `<div class="pcol" data-stage="${k}"><h4>${n}<span>${ls.length ? `${ls.length} · ${fmtMoney(ls.reduce((s, l) => s + l.value, 0))}` : ''}</span></h4>${ls.map((l) => `<button class="lead ${V.fresh === l.id ? 'fresh' : ''}" draggable="true" data-ld="${l.id}"><b>${esc(l.name)}</b><small>${esc(l.kind)} · ${esc(l.city)}</small><span class="lsig">${esc(l.signal)}</span><span class="lbot"><span>${fmtMoney(l.value)}</span><span class="lch" title="Chance to win">${Math.round(chance(l) * 100)}%</span></span></button>`).join('') || '<div class="muted pempty">Nobody here</div>'}</div>`; }).join('')}</div></div>`;
  const $ = (q) => X.mb().querySelector(q), all = (q) => X.mb().querySelectorAll(q);
  $('#lf').onsubmit = (e) => { e.preventDefault(); ask($('#lf-in').value); };
  all('[data-ask]').forEach((b) => (b.onclick = () => ask(b.dataset.ask)));
  all('[data-ld]').forEach((b) => { b.onclick = () => openLead(b.dataset.ld); b.ondragstart = (e) => e.dataTransfer.setData('text/plain', b.dataset.ld); });
  all('.pcol').forEach((c) => { c.ondragover = (e) => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over'); c.ondrop = (e) => { e.preventDefault(); move(e.dataTransfer.getData('text/plain'), c.dataset.stage); }; });
  all('[data-en]').forEach((b) => (b.onclick = () => look(b.dataset.en)));
  const top = $('#en-all'); if (top) top.onclick = async () => { for (const c of V.res.list.slice(0, 5)) { if (X.S.route !== 'leads') return; if (!V.got[c.key]) await look(c.key, true); } };
}
function move(id, stage) { const l = rec('leads', id); if (l && l.stage !== stage) updateRec('leads', id, { stage, at: new Date().toISOString() }, X.me().id, `moved ${l.name} to "${STAGES.find((s) => s[0] === stage)?.[1] || stage}"`); }

export function ask(text) {
  V.ask = text; const t0 = performance.now(), f = readAsk(text); V.res = { ...search(f), f }; V.res.ms = performance.now() - t0; V.got = {};
  trace('ai', `Lead researcher read "${text}" as ${askText(f).join(', ')} and scored ${V.res.list.length} companies`, { ms: V.res.ms }); page();
}
function found() {
  const r = V.res; if (!r.list.length) return '<p class="muted note-r">Nobody fits that. Try fewer conditions.</p>';
  return `<div class="funnel">${r.steps.map(([t, n], i) => `<div><b>${n}</b><span>${esc(t)}</span></div>${i < r.steps.length - 1 ? '<i>›</i>' : ''}`).join('')}</div>
    <div class="li muted">Best ${Math.min(5, r.list.length)} first.<span class="sp"></span><button class="btn sm pri" id="en-all">Find their emails and phones</button></div>
    ${r.list.slice(0, 5).map((c) => { const g = V.got[c.key]; return `<div class="li wrap ldr"><span class="score s${c.score >= 65 ? 2 : c.score >= 45 ? 1 : 0}">${c.score}</span><div class="grow"><b>${esc(c.name)}</b> <span class="muted">${esc(c.kind)}, ${esc(c.city)}</span><div class="whys">${c.parts.slice(0, 4).map(([v, t]) => `<span class="${v >= 12 ? 'up' : ''}">${esc(t)} +${v}</span>`).join('')}</div></div>${g?.done ? '' : `<button class="btn sm" data-en="${c.key}" ${V.busy ? 'disabled' : ''}>${V.busy === c.key ? 'Looking…' : 'Find who to ask'}</button>`}${g ? `<div class="enr">${g.steps.slice(0, g.n).map((s) => `<div class="${s.ok === false ? 'no' : s.ok ? 'ok' : ''}"><b>${esc(s.tool)}</b><span>${esc(s.got)}</span><i>${s.cost ? `${s.cost} credit${s.cost === 1 ? '' : 's'}` : 'free'}</i></div>`).join('')}${g.done ? `<div class="res"><b>${esc(c.who)}</b><span>${esc(c.title)} · ${esc(g.email || 'no email')} ${g.email ? `<em class="${g.risky ? 'risk' : ''}">${g.risky ? 'risky' : 'checked'}, ${Math.round(g.sure * 100)}%</em>` : ''} · ${esc(g.phone || 'no phone')}</span><i>${g.credits} of ${g.all} credits</i></div>` : ''}</div>` : ''}</div>`; }).join('')}`;
}
async function look(key) {
  const c = V.res.list.find((x) => x.key === key); if (!c || V.busy) return; const t0 = performance.now(), g = enrich(c), ms = performance.now() - t0; V.busy = key; V.got[key] = { ...g, n: 0, done: false };
  const draw = () => { if (X.S.route === 'leads') { const y = X.mb().scrollTop; page(); X.mb().scrollTop = y; } };
  for (let i = 1; i <= g.steps.length; i++) { V.got[key].n = i; draw(); await wait(260); }
  V.got[key].done = true; const id = nextId('leads', 'LD-'); V.fresh = id;
  createRec('leads', id, { name: c.name, kind: c.kind, city: c.city, people: c.people, sites: c.sites, signal: c.signal, who: c.who, title: c.title, stage: 'new', value: Math.round((c.people * 95 + c.sites * 2200) / 100) * 100, email: g.email || '', phone: g.phone || '', web: c.web, touches: 0, found: true, risky: g.risky, at: new Date().toISOString() }, 'system', `Lead researcher added ${c.name}`);
  propose('lead', { kind: 'note', tool: 'find_email', what: `Found ${c.who} at ${c.name}`, why: `Scored ${c.score}. ${g.email ? `Email checked, ${Math.round(g.sure * 100)}% sure` : 'No email found'}. ${g.credits} credits instead of ${g.all} for asking everyone`, value: 0, conf: g.sure || null, ms, ref: id }); logSync('Composio', `Looked up ${c.name}`);
  V.busy = null; draw(); if (X.S.route !== 'leads') toast(`${esc(c.name)} added to leads`);
}
export function openLead(id) {
  const l = withScore(rec('leads', id)), s = scoreCompany({ kind: '', heat: 20, ...l });
  const o = openOverlay(`<div class="modal wide"><h2>${esc(l.name)}</h2><p class="muted" style="margin:0">${esc(l.kind)}, ${esc(l.city)}. ${l.people} people, ${l.sites} building${l.sites > 1 ? 's' : ''}.</p>
    <div class="pl3" style="padding:0"><div><span>Worth a year</span><b>${fmtMoney(l.value)}</b></div><div><span>Chance to win</span><b>${Math.round(chance(l) * 100)}%</b></div><div><span>Fit</span><b>${s.score}</b><small>out of 100</small></div></div>
    <div class="whys">${s.parts.map(([v, t]) => `<span class="${v >= 12 ? 'up' : ''}">${esc(t)} +${v}</span>`).join('')}</div>
    <dl class="props"><dt>Talk to</dt><dd>${esc(l.who)}, ${esc(l.title)}</dd><dt>Email</dt><dd>${l.email ? esc(l.email) : 'not found yet'}</dd><dt>Phone</dt><dd>${l.phone ? esc(l.phone) : 'not found yet'}</dd><dt>Why now</dt><dd>${esc(l.signal)}</dd><dt>So far</dt><dd>${l.touches} email${l.touches === 1 ? '' : 's'}, last change ${ago(l.at)}</dd></dl>
    <label>Where it stands<select id="ls">${[...STAGES, ['lost', 'Lost']].map(([k, n]) => `<option value="${k}" ${k === l.stage ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <div class="acts"><button class="btn" id="cx">Close</button><span style="flex:1"></span>${l.email ? '' : '<button class="btn" id="lk">Find email and phone</button>'}<button class="btn pri" id="wr" ${l.email ? '' : 'disabled'}>Write to ${esc(l.who.split(' ')[0])}</button></div></div>`);
  o.querySelector('#cx').onclick = closeOverlay; o.querySelector('#ls').onchange = (e) => { move(id, e.target.value); closeOverlay(); };
  o.querySelector('#wr').onclick = () => { closeOverlay(); mailTo(id); X.route('outreach'); };
  const k = o.querySelector('#lk'); if (k) k.onclick = () => { const g = enrich(l); updateRec('leads', id, { email: g.email || '', phone: g.phone || '', risky: g.risky }, 'system', `Lead researcher found ${l.who} at ${l.name}`); closeOverlay(); openLead(id); };
}
export const leadsApi = { ask, look: () => look(V.res.list[0].key), size: UNIVERSE.length };
