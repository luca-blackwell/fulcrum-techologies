// AI team: who works here, what each one may do alone, what it did, and what
// is waiting for a person.

import { db, rec, fmtMoney, ago, esc } from '../data.js';
import { ic, toast, openOverlay, closeOverlay } from '../ui.js';
import { AGENTS, LEVELS, agent, setting, configure, decide, waiting } from './team.js';
import { ready } from './actions.js';

let X; const V = { f: 'all', open: null };
export const bind = (c) => { X = c; };
const money = () => X.role().money;
const ST = { done: ['st-done', 'Done alone'], waiting: ['st-in_progress', 'Waiting for you'], approved: ['st-paid', 'Approved'], declined: ['st-cancelled', 'Declined'] };

export function page() {
  ready();
  X.header('AI team', '<span class="muted">What each one did, what it may do, and when it asked</span>');
  const all = db.acts.slice().sort((a, b) => b.at.localeCompare(a.at)), w = waiting(), alone = all.filter((x) => x.status === 'done').length, asked = all.length - alone, no = all.filter((x) => x.status === 'declined').length;
  const rows = V.f === 'all' ? all : all.filter((x) => x.agent === V.f);
  X.mb().innerHTML = `<div class="dash">
    <div class="kpis"><div class="kpi"><span>Actions on record</span><b>${all.length}</b><small>every one can be opened</small></div><div class="kpi"><span>Done alone</span><b>${alone}</b><small>inside the limits you set</small></div><div class="kpi"><span>Asked a person</span><b>${asked}</b><small>${no} declined</small></div><div class="kpi"><span>Waiting now</span><b>${w.length}</b><small class="${w.length ? 'dn' : ''}">${w.length ? 'need a yes or no' : 'all answered'}</small></div></div>
    ${w.length ? `<div class="card ask-q" id="aiq"><h3>${ic('shield')}Waiting for a person</h3>${w.map((x) => `<div class="li wrap"><div class="grow"><b>${esc(x.what)}</b><div class="muted">${esc(x.reason)}.${x.why ? ` ${esc(x.why)}${/[.!?"]$/.test(x.why) ? '' : '.'}` : ''}</div></div>${x.value && money() ? `<b class="num">${fmtMoney(x.value)}</b>` : ''}<button class="btn sm" data-no="${x.id}">Decline</button><button class="btn sm pri" data-ok="${x.id}">Approve</button></div>`).join('')}</div>` : ''}
    <div class="agents">${AGENTS.map((a) => { const s = setting(a), mine = all.filter((x) => x.agent === a.id); return `<button class="card agent ${s.on ? '' : 'off'}" data-ag="${a.id}"><span class="aic">${ic(a.icon)}</span><span class="grow"><b>${esc(a.name)}</b><small>${esc(a.does)}</small></span><span class="lv l${s.on ? s.level : 'x'}">${s.on ? LEVELS[s.level] : 'Paused'}</span><small class="cnt">${mine.length ? `${mine.length} action${mine.length > 1 ? 's' : ''}, last ${ago(mine[0].at)}` : 'Nothing yet'}</small></button>`; }).join('')}</div>
    <div class="card"><h3>What they did<span class="sp"></span><select class="mini-sel" id="aif" aria-label="Filter by team member"><option value="all">Everyone</option>${AGENTS.map((a) => `<option value="${a.id}" ${V.f === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></h3>
      ${rows.slice(0, 60).map((x) => { const [c, l] = ST[x.status]; return `<button class="li act" data-ac="${x.id}"><span class="aic sm">${ic(agent(x.agent).icon)}</span><span class="grow"><b>${esc(x.what)}</b><small class="muted">${esc(agent(x.agent).name)} · ${ago(x.at)}</small></span><span class="pill ${c}"><i></i>${l}</span></button>${V.open === x.id ? detail(x) : ''}`; }).join('') || '<div class="li muted">Nothing here yet.</div>'}</div></div>`;
  const $ = (s) => X.mb().querySelectorAll(s);
  $('[data-ok]').forEach((b) => (b.onclick = () => answer(b.dataset.ok, true)));
  $('[data-no]').forEach((b) => (b.onclick = () => answer(b.dataset.no, false)));
  $('[data-ag]').forEach((b) => (b.onclick = () => sheet(agent(b.dataset.ag))));
  $('[data-ac]').forEach((b) => (b.onclick = () => { V.open = V.open === b.dataset.ac ? null : b.dataset.ac; page(); }));
  X.mb().querySelector('#aif').onchange = (e) => { V.f = e.target.value; page(); };
}
function answer(id, ok) { const x = rec('acts', id); decide(id, ok, X.me().id); toast(`${ok ? 'Approved' : 'Declined'}: ${esc(x.what)}`); }
function detail(x) {
  const rows = [['Why', x.why], ['Tool', `<span class="mono">${esc(x.tool)}</span>`, 1], x.conf != null && ['How sure', `${Math.round(x.conf * 100)}%`], x.value && money() && ['Worth', fmtMoney(x.value)], ['Stopped because', x.reason], x.by && ['Answered by', X.actorName(x.by)]].filter((r) => r && r[1]);
  return `<div class="trace-d"><dl class="props">${rows.map(([k, v, raw]) => `<dt>${k}</dt><dd>${raw ? v : esc(v)}</dd>`).join('')}</dl>${Object.keys(x.data || {}).length ? `<pre class="code">${esc(JSON.stringify(x.data, null, 1).slice(0, 700))}</pre>` : ''}</div>`;
}
function sheet(a) {
  const s = setting(a), edit = X.S.role === 'owner';
  const o = openOverlay(`<div class="modal"><h2>${esc(a.name)}</h2><p class="muted" style="margin:0">${esc(a.does)}.</p>
    <fieldset class="lvls" ${edit ? '' : 'disabled'}><legend>What it may do</legend>${LEVELS.map((l, i) => `<label><input type="radio" name="lv" value="${i}" ${s.level === i ? 'checked' : ''}><span><b>${l}</b><small>${['Shows its advice. Nothing is changed or sent.', 'Prepares everything. A person presses approve.', a.limitText ? 'Goes ahead below the limit. Above it, a person decides.' : 'Goes ahead, and writes down what it did.'][i]}</small></span></label>`).join('')}</fieldset>
    ${a.limitText ? `<label>${esc(a.limitText)}<input type="number" id="lim" min="0" step="50" value="${s.limit}" ${edit ? '' : 'disabled'}></label>` : ''}
    <div><div class="lbl">Tools it can use, and nothing else</div><div class="tools">${a.tools.map((t) => `<code>${t}</code>`).join('')}</div></div>
    ${edit ? '' : '<p class="muted" style="margin:0">Only the owner can change this.</p>'}
    <div class="acts">${edit ? `<button class="btn" id="pz">${s.on ? 'Pause' : 'Turn on'}</button>` : ''}<span style="flex:1"></span><button class="btn" id="cx">Close</button>${edit ? '<button class="btn pri" id="sv">Save</button>' : ''}</div></div>`);
  o.querySelector('#cx').onclick = closeOverlay; if (!edit) return;
  o.querySelector('#pz').onclick = () => { configure(a, { on: !s.on }, X.me().id); closeOverlay(); toast(`${a.name} ${s.on ? 'is paused' : 'is back on'}`); };
  o.querySelector('#sv').onclick = () => { const level = +o.querySelector('[name=lv]:checked').value, l = o.querySelector('#lim'), patch = {}; if (level !== s.level) patch.level = level; if (l && +l.value !== s.limit) patch.limit = Math.max(0, +l.value || 0); if (Object.keys(patch).length) { configure(a, patch, X.me().id); toast('Saved'); } closeOverlay(); };
}
