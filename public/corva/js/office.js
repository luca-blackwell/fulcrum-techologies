import { db, TODAY, DAY, IND, STATUSES, STATUS_LABEL, SERVICES, updateJob, createJob, undo, logSync, on, fmtMoney, fmtDate, fmtTime, ago, esc, customer, person, site, sameDay } from './data.js';
import { safeImg } from './guard.js';
import { ic, avatar, toast, palette, openOverlay, closeOverlay } from './ui.js';
import { invoicePdf, downloadBlob } from './pdf.js';
import { trace } from './trace.js';
import * as ops from './ops.js';
import * as grow from './grow.js';
import { reviews, ratingOf } from './smart.js';
import { churnCard, wireChurn } from './ai/watch.js';
import { briefCard, wireBrief, stopBrief } from './ai/brief.js';

const ROLES = {
  owner: { user: 'u1', label: 'Owner', routes: '*', assign: true, money: true },
  dispatcher: { user: 'u2', label: 'Dispatcher', routes: ['dash', 'ask', 'quotes', 'jobs', 'schedule', 'contracts', 'customers', 'team', 'stock', 'assets', 'timesheets', 'automations', 'reviews', 'ai', 'desk', 'shop', 'leads', 'outreach', 'content'], assign: true, money: false },
  finance: { user: 'u4', label: 'Finance', routes: ['dash', 'ask', 'quotes', 'jobs', 'contracts', 'customers', 'stock', 'assets', 'invoices', 'profit', 'timesheets', 'reports', 'automations', 'reviews', 'ai', 'shop', 'bills', 'chase', 'audit', 'integrations'], assign: false, money: true },
};
const NAV = [
  ['dash', 'Dashboard', 'home'], ['ask', 'Ask Corva', 'spark'],
  ['-', 'AI'], ['ai', 'AI team', 'team'], ['desk', 'Receptionist', 'phone'],
  ['-', 'Work'], ['quotes', 'Quotes', 'doc'], ['jobs', 'Jobs', 'jobs'], ['schedule', 'Schedule & map', 'cal'], ['contracts', 'Contracts', 'repeat'], ['customers', IND.customersLabel, 'bld'], ['team', 'Team', 'users'], ['stock', 'Stock', 'box'], ['assets', 'Equipment', 'tool'], ['shop', 'Workshop', 'factory'],
  ['-', 'Sales'], ['leads', 'Leads', 'target'], ['outreach', 'Outreach', 'msg'], ['content', 'Content & video', 'film'],
  ['-', 'Finance'], ['invoices', 'Invoices', 'inv'], ['chase', 'Get paid', 'clock'], ['bills', 'Supplier bills', 'doc'], ['profit', 'Profit & cash', 'trend'], ['timesheets', 'Timesheets & payroll', 'clock'], ['reports', 'Reports', 'chart'],
  ['-', 'Growth'], ['automations', 'Automations', 'gear'], ['reviews', 'Reviews', 'star'],
  ['-', 'Admin'], ['audit', 'Audit log', 'hist'], ['integrations', 'Integrations', 'plug'],
];

export const S = { role: 'owner', route: 'dash', sel: null, filter: 'all', q: '', stress: null, day: 0, sched: 'timeline' };
let root, mbody;
const role = () => ROLES[S.role];
const me = () => person(role().user);
const can = (r) => role().routes === '*' || role().routes.includes(r);
// The newer screens are loaded the first time someone opens them, so the demo
// starts as fast as it did without them.
const CTX = {};
const LAZY = { ai: () => import('./ai/p-team.js'), desk: () => import('./ai/p-desk.js'), shop: () => import('./shop/p-shop.js'), leads: () => import('./sales/p-leads.js'), outreach: () => import('./sales/p-outreach.js'), content: () => import('./sales/p-content.js'), bills: () => import('./ai/p-bills.js'), chase: () => import('./ai/p-chase.js') };
const loaded = {};
export async function openPage(r) {
  if (!loaded[r]) { const m = await LAZY[r](); m.bind(CTX); loaded[r] = m; }
  return loaded[r];
}
function lazy(r) {
  if (loaded[r]) return loaded[r].page();
  header(NAV.find((n) => n[0] === r)[1]);
  mbody.innerHTML = '<div class="lockpage">Loading…</div>';
  openPage(r).then(() => S.route === r && can(r) && loaded[r].page(), () => { if (S.route === r) mbody.innerHTML = '<div class="lockpage"><b>This page did not load</b>Check your connection and open it again.</div>'; });
}
export const actorName = (a) => (a?.startsWith('client:') ? customer(a.slice(7)).contact + ' (client)' : person(a)?.name || 'Corva');

export function mountOffice(el) {
  root = el;
  ops.bind({ header, mb: () => mbody, role, me, openJob, route });
  grow.bind({ header, mb: () => mbody, role, me, openJob, route, openQuote: ops.openQuote, S });
  Object.assign(CTX, { header, mb: () => mbody, role, me, openJob, route, openQuote: ops.openQuote, S, actorName });
  shell();
  route(S.route);
  on((e) => {
    if (e.type === 'sync.log' && S.route !== 'integrations') return;
    const keep = mbody?.scrollTop;
    if (loaded[S.route]?.hold?.(e)) { drawNav(); return; }
    drawMain();
    if (mbody && keep) mbody.scrollTop = keep;
    if (e.jobId) flashJob(e.jobId);
    if (e.actor && root.offsetParent && !Object.values(ROLES).some((r) => r.user === e.actor) && e.type !== 'sync.log' && !(e.actor === 'system' && loaded[S.route])) {
      const go = e.coll === 'quotes' ? () => { route('quotes'); ops.openQuote(e.recId); } : e.coll === 'pos' ? () => route('stock') : e.coll === 'acts' ? () => route('ai') : e.jobId ? () => openJob(e.jobId) : null;
      toast(`${esc(actorName(e.actor))} ${esc(e.label)}${e.jobId && !e.label.includes(e.jobId) ? ' · ' + e.jobId : ''}`, go && { label: 'Open', run: go });
    }
    document.querySelectorAll('.kpi').forEach((k) => { k.classList.remove('flash'); void k.offsetWidth; k.classList.add('flash'); });
  });
  document.addEventListener('keydown', keys);
}

function shell() {
  root.innerHTML = `
  <aside class="side">
    <div class="org"><span class="lg">C</span><div><b>${esc(IND.company)}</b><small>${esc(IND.size)}</small></div></div>
    <button class="srch" id="ok">${ic('search')}Search…<kbd>⌘K</kbd></button>
    <nav id="nav"></nav>
    <div class="me"><label for="role">Viewing as</label>
      <select id="role">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}">${esc(person(r.user).name)} · ${r.label}</option>`).join('')}</select>
    </div>
  </aside>
  <div class="main"><div class="mh" id="mh"></div><div class="mbody" id="mb"></div></div>`;
  mbody = root.querySelector('#mb');
  root.querySelector('#ok').onclick = openPalette;
  root.querySelector('#role').onchange = (e) => setRole(e.target.value);
  root.querySelector('#nav').onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) route(b.dataset.r); };
}

export function setRole(r) {
  S.role = r; root.querySelector('#role').value = r;
  toast(`Now viewing as ${esc(me().name)}, ${role().label}. ${r === 'dispatcher' ? 'Prices and finance are hidden.' : r === 'finance' ? 'Scheduling is read-only.' : 'Full access.'}`);
  drawNav(); drawMain();
}

function drawNav() {
  const unassigned = db.jobs.filter((j) => j.status === 'new').length;
  const unpaid = db.jobs.filter((j) => j.status === 'invoiced').length;
  root.querySelector('#nav').innerHTML = NAV.map(([r, label, icon]) => {
    if (r === '-') return `<div class="sect">${label}</div>`;
    const lock = !can(r);
    const ct = r === 'jobs' ? unassigned : r === 'ai' && !lock ? db.acts.filter((x) => x.status === 'waiting').length || '' : r === 'invoices' && !lock ? unpaid : '';
    return `<button class="nav ${S.route === r ? 'on' : ''} ${lock ? 'locked' : ''}" data-r="${r}">${ic(icon)}${label}${lock ? ic('lock', 'lock') : ct ? `<span class="ct">${ct}</span>` : ''}</button>`;
  }).join('');
}

export function route(r) { stopBrief(); S.route = r; S.sel = r === 'jobs' ? S.sel : null; drawNav(); drawMain(); mbody.scrollTop = 0; }

function header(title, extra = '') {
  root.querySelector('#mh').innerHTML = `<h1>${title}</h1>${extra}<span class="sp"></span>${bell()}<span class="live"><i></i>Live</span>${role().assign ? `<button class="btn pri" id="nj">${ic('plus')}New job <kbd style="background:transparent;color:#bbb;border-color:#444">C</kbd></button>` : ''}`;
  const nj = root.querySelector('#nj'); if (nj) nj.onclick = newJob;
  const bl = root.querySelector('#bell'); if (bl) bl.onclick = grow.openAlerts;
}
function bell() { const n = grow.alertCount(); return `<button class="bell" id="bell" title="Needs attention" aria-label="${n} alerts">${ic('bell')}${n ? `<span>${n}</span>` : ''}</button>`; }

function drawMain() {
  drawNav();
  root.querySelectorAll('.drawer').forEach((d) => d.remove());
  if (!can(S.route)) {
    header(NAV.find((n) => n[0] === S.route)[1]);
    mbody.innerHTML = `<div class="lockpage">${ic('lock')}<b>${esc(me().name)} can't see this page</b>${role().label} accounts don't have access to ${NAV.find((n) => n[0] === S.route)[1].toLowerCase()}. Switch to the owner in the bottom left to see it.</div>`;
    return;
  }
  if (S.route !== 'schedule' || S.sched !== 'map') ops.stopMap();
  for (const [r, m] of Object.entries(loaded)) if (r !== S.route) m.leave?.();
  if (LAZY[S.route]) return lazy(S.route);
  ({ dash, jobs, schedule, customers, team, invoices, reports, audit, integrations, quotes: ops.quotes, contracts: ops.contracts, stock: ops.stock, timesheets: ops.timesheets, profit: ops.profit, assets: grow.assets, automations: grow.automations, reviews: grow.reviewsPage, ask: grow.askPage })[S.route]();
}

// ---------- dashboard ----------
function dash() {
  header('Dashboard', `<span class="muted">${TODAY.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}</span>`);
  const today = db.jobs.filter((j) => sameDay(j.start, TODAY) && j.status !== 'cancelled');
  const done = today.filter((j) => ['done', 'invoiced', 'paid'].includes(j.status)).length;
  const month = db.jobs.filter((j) => { const d = new Date(j.start); return d.getMonth() === TODAY.getMonth() && d.getFullYear() === TODAY.getFullYear() && ['done', 'invoiced', 'paid'].includes(j.status); });
  const rev = month.reduce((s, j) => s + j.price, 0);
  const lastM = db.jobs.filter((j) => { const d = new Date(j.start); const lm = new Date(TODAY.getFullYear(), TODAY.getMonth() - 1, 1); return d.getMonth() === lm.getMonth() && d.getFullYear() === lm.getFullYear() && d.getDate() <= TODAY.getDate() && ['done', 'invoiced', 'paid'].includes(j.status); }).reduce((s, j) => s + j.price, 0);
  const delta = lastM ? Math.round(((rev - lastM) / lastM) * 100) : 0;
  const unpaid = db.jobs.filter((j) => j.status === 'invoiced');
  const inField = new Set(today.filter((j) => j.status === 'in_progress').map((j) => j.techId)).size;
  const unassigned = db.jobs.filter((j) => j.status === 'new').length;
  const m = role().money;
  mbody.innerHTML = `<div class="dash">
    ${briefCard(CTX)}
    <div class="kpis">
      <div class="kpi"><span>Jobs today</span><b>${done} / ${today.length}</b><small>${today.length - done} still to do</small></div>
      ${m ? `<div class="kpi"><span>Revenue this month</span><b>${fmtMoney(rev)}</b><small class="${delta < 0 ? 'dn' : ''}">${delta >= 0 ? '+' : ''}${delta}% vs same point last month</small></div>` : `<div class="kpi"><span>Unassigned jobs</span><b>${unassigned}</b><small class="${unassigned ? 'dn' : ''}">${unassigned ? 'Need a ' + IND.worker : 'All assigned'}</small></div>`}
      ${m ? `<div class="kpi"><span>Unpaid invoices</span><b>${fmtMoney(unpaid.reduce((s, j) => s + j.price, 0))}</b><small class="dn">${unpaid.length} invoices</small></div>` : `<div class="kpi"><span>Upcoming this week</span><b>${db.jobs.filter((j) => { const d = (new Date(j.start) - TODAY) / DAY; return d >= 1 && d < 7; }).length}</b><small>scheduled</small></div>`}
      <div class="kpi"><span>${IND.Workers} on a job</span><b>${inField} / ${IND.staffCount}</b><small>right now</small></div>
    </div>
    <div class="grid2">
      <div class="card"><h3>${m ? 'Revenue, last 6 months' : 'Jobs completed per week'}<span class="sp"></span><span class="muted" style="font-weight:400">${m ? 'Paid and invoiced' : 'Last 12 weeks'}</span></h3><div class="chart">${m ? revenueChart() : weeklyChart()}</div></div>
      <div class="card"><h3>Activity<span class="sp"></span><span class="live"><i></i>Live</span></h3><div class="feed">${feed()}</div></div>
    </div>
    ${reviewStrip()}
    <div class="card"><h3>In the field now</h3>${today.filter((j) => j.status === 'in_progress' || (j.techId === 't1' && j.status !== 'paid')).slice(0, 8).map(rowMini).join('') || '<div class="li muted">Nobody is on a job right now.</div>'}</div>
  </div>`;
  mbody.querySelectorAll('[data-job]').forEach((el) => (el.onclick = () => openJob(el.dataset.job)));
  mbody.querySelector('[data-go]').onclick = () => route('reviews');
  wireBrief(CTX);
}

function reviewStrip() {
  const all = reviews(), d30 = all.filter((r) => (Date.now() - new Date(r.at)) / DAY < 30);
  const r = all[0];
  return `<div class="card rvs" data-go="reviews"><span class="big">${ratingOf(all).toFixed(2)} <i>★</i></span><div><b>Customer rating</b><div class="muted">${all.length} reviews · ${d30.length} in the last 30 days · ${ratingOf(d30).toFixed(1)} ★ lately</div></div>${r ? `<div class="last muted">“${esc(r.text)}” <span>${esc(customer(r.customerId).name)}, ${ago(r.at)}</span></div>` : ''}</div>`;
}

function rowMini(j) {
  const t = person(j.techId);
  return `<div class="li" data-job="${j.id}" style="cursor:pointer">${t ? avatar(t.name) : ''}<div><b style="font-weight:500">${esc(j.title)}</b> <span class="muted">· ${esc(customer(j.customerId).name)}, ${esc(site(j).name)}</span></div><span class="sp"></span><span class="muted">${fmtTime(j.start)}</span>${pill(j.status)}</div>`;
}

function feed() {
  const own = db.events.filter((e) => e.jobId).slice(0, 12).map((e) => ({ t: e.t, who: actorName(e.actor), what: `${e.label} · ${e.jobId}`, id: e.jobId, fresh: Date.now() - new Date(e.t) < 4000 }));
  const seeded = db.jobs.filter((j) => sameDay(j.start, TODAY) && ['done', 'in_progress'].includes(j.status) && !db.events.some((e) => e.jobId === j.id))
    .slice(0, 10).map((j) => ({ t: new Date(new Date(j.start).getTime() + (j.status === 'done' ? j.hours * 3600000 : 600000)).toISOString(), who: person(j.techId).name, what: `${j.status === 'done' ? 'completed' : 'checked in at'} ${j.title} · ${customer(j.customerId).name}`, id: j.id }))
    .filter((x) => new Date(x.t) < Date.now());
  return [...own, ...seeded].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 16)
    .map((x) => `<div class="fi ${x.fresh ? 'new' : ''}" data-job="${x.id}" style="cursor:pointer">${avatar(x.who)}<div><b style="font-weight:500">${esc(x.who)}</b> <span class="muted">${esc(x.what)}</span></div><span class="t">${ago(x.t)}</span></div>`).join('') || '<div class="fi muted">Nothing yet today.</div>';
}

function bars(vals, labels, fmt) {
  const max = Math.max(...vals) * 1.15 || 1, w = 600, h = 170, bw = w / vals.length;
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img">
    ${[0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${w}" y1="${(h - 22) * f}" y2="${(h - 22) * f}" stroke="#f0f0f2"/>`).join('')}
    ${vals.map((v, i) => { const bh = (v / max) * (h - 26); const last = i === vals.length - 1; return `<rect x="${i * bw + bw * 0.22}" y="${h - 22 - bh}" width="${bw * 0.56}" height="${bh}" rx="4" fill="${last ? '#0b0b0c' : '#d9d9dd'}"><title>${labels[i]}: ${fmt(v)}</title></rect><text x="${i * bw + bw / 2}" y="${h - 6}" text-anchor="middle" font-size="11" fill="#7a7a80">${labels[i]}</text>${last ? `<text x="${i * bw + bw / 2}" y="${h - 28 - bh}" text-anchor="middle" font-size="11" font-weight="600" fill="#0b0b0c">${fmt(v)}</text>` : ''}`; }).join('')}
  </svg>`;
}
function revenueChart() {
  const vals = [], labels = [];
  for (let k = 5; k >= 0; k--) {
    const d = new Date(TODAY.getFullYear(), TODAY.getMonth() - k, 1);
    labels.push(d.toLocaleDateString('en-US', { month: 'short' }));
    vals.push(db.jobs.filter((j) => { const x = new Date(j.start); return x.getMonth() === d.getMonth() && x.getFullYear() === d.getFullYear() && ['done', 'invoiced', 'paid'].includes(j.status); }).reduce((s, j) => s + j.price, 0));
  }
  return bars(vals, labels, (v) => '$' + Math.round(v / 1000) + 'k');
}
function weeklyChart() {
  const vals = [], labels = [];
  for (let k = 11; k >= 0; k--) {
    const a = TODAY.getTime() - (k + 1) * 7 * DAY, b = a + 7 * DAY;
    labels.push('W' + (12 - k));
    vals.push(db.jobs.filter((j) => { const t = new Date(j.start).getTime(); return t >= a && t < b && ['done', 'invoiced', 'paid'].includes(j.status); }).length);
  }
  return bars(vals, labels, (v) => v);
}

// ---------- jobs ----------
const pill = (s) => `<span class="pill st-${s}"><i></i>${STATUS_LABEL[s]}</span>`;
const FILTERS = { all: 'All', today: 'Today', unassigned: 'Unassigned', in_progress: 'In progress', unpaid: 'Unpaid' };

function jobRows() {
  if (S.stress) return S.stress;
  const q = S.q.toLowerCase();
  let rows = db.jobs;
  if (S.filter === 'today') rows = rows.filter((j) => sameDay(j.start, TODAY));
  if (S.filter === 'unassigned') rows = rows.filter((j) => j.status === 'new');
  if (S.filter === 'in_progress') rows = rows.filter((j) => j.status === 'in_progress');
  if (S.filter === 'unpaid') rows = rows.filter((j) => j.status === 'invoiced');
  if (q) rows = rows.filter((j) => (j.id + ' ' + j.title + ' ' + customer(j.customerId).name + ' ' + (person(j.techId)?.name || '')).toLowerCase().includes(q));
  return rows.slice().sort((a, b) => b.start.localeCompare(a.start));
}

function jobs() {
  header('Jobs');
  const rows = jobRows();
  mbody.innerHTML = `<div class="tbar"><input id="q" placeholder="Filter by job, customer or ${IND.worker}" value="${esc(S.q)}" aria-label="Filter jobs">
    <div class="chips">${Object.entries(FILTERS).map(([k, v]) => `<button class="chip ${S.filter === k && !S.stress ? 'on' : ''}" data-f="${k}">${v}</button>`).join('')}</div>
    <span class="ct">${rows.length.toLocaleString('en-US')} jobs</span>
    <button class="btn sm" id="csv" title="Download these rows as a spreadsheet">${ic('down')}Export CSV</button>
    <button class="btn sm" id="stress" title="Shows that the table stays fast at scale">${S.stress ? 'Back to real data' : 'Load 50,000 jobs'}</button></div>
    <div class="thead"><span>ID</span><span>Job</span><span>Customer</span><span>${IND.Worker}</span><span>Status</span><span>Date</span><span style="text-align:right">${role().money ? 'Value' : ''}</span></div>
    <div class="vlist" id="vl" style="height:${rows.length * 38}px"></div>`;
  const q = mbody.querySelector('#q');
  q.oninput = () => { S.q = q.value; const pos = q.selectionStart; jobs(); const n = mbody.querySelector('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  mbody.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { S.filter = b.dataset.f; S.stress = null; jobs(); }));
  mbody.querySelector('#stress').onclick = toggleStress;
  mbody.querySelector('#csv').onclick = () => exportCsv(rows);
  const vl = mbody.querySelector('#vl');
  const paint = () => {
    const top = Math.max(0, Math.floor((mbody.scrollTop - 80) / 38) - 10);
    const n = Math.ceil(mbody.clientHeight / 38) + 20;
    vl.innerHTML = rows.slice(top, top + n).map((j, i) => rowHtml(j, top + i)).join('');
  };
  paint();
  mbody.onscroll = S.route === 'jobs' ? paint : null;
  vl.onclick = (e) => { const r = e.target.closest('.row'); if (r && !S.stress) openJob(r.dataset.id); };
  root.querySelectorAll('.drawer').forEach((d) => d.remove());
  if (S.sel) drawer(S.sel);
}

function rowHtml(j, i) {
  const t = person(j.techId);
  const c = customer(j.customerId);
  return `<div class="row ${S.sel === j.id ? 'sel' : ''}" data-id="${j.id}" style="position:absolute;left:0;right:0;top:${i * 38}px">
    <span class="id">${j.id}</span><span class="ttl">${esc(j.title)}</span><span class="sub">${esc(c ? c.name : j.cust)}</span>
    <span class="who">${t ? avatar(t.name, 18) + esc(t.name) : j.tech ? avatar(j.tech, 18) + esc(j.tech) : '<span class="muted">Unassigned</span>'}</span>
    <span>${pill(j.status)}</span><span class="muted">${fmtDate(j.start)}</span><span class="num">${role().money ? fmtMoney(j.price) : ''}</span></div>`;
}

function exportCsv(rows) {
  const t0 = performance.now();
  const m = role().money;
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const head = ['Job ID', 'Job', IND.customersLabel.replace(/s$/, ''), 'Address', IND.Worker, 'Status', 'Date', 'Time', ...(m ? ['Value (USD)', 'Invoice'] : [])];
  const lines = [head.join(',')];
  for (const j of rows) {
    const c = customer(j.customerId), d = new Date(j.start);
    lines.push([j.id, j.title, c ? c.name : j.cust, c ? site(j).address : '', person(j.techId)?.name || j.tech || '', STATUS_LABEL[j.status], d.toLocaleDateString('en-US'), fmtTime(j.start), ...(m ? [j.price, j.invoiceNo || ''] : [])].map(q).join(','));
  }
  downloadBlob(new Blob([lines.join('\r\n')], { type: 'text/csv' }), `${IND.company.toLowerCase().replace(/\s+/g, '-')}-jobs-${TODAY.toISOString().slice(0, 10)}.csv`);
  const ms = Math.round(performance.now() - t0);
  trace('event', `Exported ${rows.length.toLocaleString('en-US')} rows to CSV in ${ms} ms${m ? '' : ' (prices left out for this role)'}`);
  toast(`Exported ${rows.length.toLocaleString('en-US')} jobs${m ? '' : ', without prices for this role'}`);
}

function toggleStress() {
  if (S.stress) { S.stress = null; jobs(); return; }
  const t0 = performance.now();
  const names = db.staff.filter((s) => s.role === 'technician').map((s) => s.name);
  const cs = db.customers.map((c) => c.name);
  const out = new Array(50000);
  for (let i = 0; i < 50000; i++) {
    const svc = SERVICES[i % SERVICES.length];
    out[i] = { id: 'J-' + (100000 + i), title: svc.name, cust: cs[i % cs.length], tech: names[(i * 7) % names.length], status: STATUSES[(i * 13) % 6], start: new Date(TODAY - (i % 900) * DAY).toISOString(), price: svc.price[0] + ((i * 37) % (svc.price[1] - svc.price[0])) };
  }
  S.stress = out;
  jobs();
  toast(`Loaded and rendered 50,000 jobs in ${Math.round(performance.now() - t0)} ms. Scroll it.`);
}

function flashJob(id) {
  const r = mbody.querySelector(`.row[data-id="${id}"]`);
  if (r) { r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash'); }
}

export function openJob(id) {
  if (S.route !== 'jobs') { S.route = 'jobs'; S.filter = 'all'; S.q = ''; S.stress = null; }
  S.sel = id;
  drawNav(); jobs();
  const idx = jobRows().findIndex((j) => j.id === id);
  if (idx > -1) mbody.scrollTop = Math.max(0, idx * 38 - 120);
}

function drawer(id) {
  const j = db.byId.get(id); if (!j) return;
  const c = customer(j.customerId);
  const techs = db.staff.filter((s) => s.role === 'technician');
  const hist = db.events.filter((e) => e.jobId === id);
  const d = document.createElement('div');
  d.className = 'drawer';
  d.innerHTML = `<div class="dh"><div><span class="id">${j.id}</span><h2>${esc(j.title)}</h2><div style="margin-top:6px">${pill(j.status)}</div></div><button class="x" aria-label="Close">×</button></div>
  <div class="db">
    <dl class="props">
      <dt>Customer</dt><dd>${esc(c.name)}</dd>
      <dt>Site</dt><dd>${esc(site(j).name)} <span class="muted">· ${esc(site(j).address)}</span></dd>
      <dt>${IND.Worker}</dt><dd class="techdd"><select id="tech" ${role().assign ? '' : 'disabled'}><option value="">Unassigned</option>${techs.map((t) => `<option value="${t.id}" ${t.id === j.techId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>${role().assign && ['new', 'scheduled'].includes(j.status) ? `<button class="btn sm" id="sug" title="Rank the team for this job">${ic('spark')}Suggest</button>` : ''}</dd>
      <dt>Status</dt><dd><select id="stat" ${role().assign ? '' : 'disabled'}>${[...STATUSES, 'cancelled'].map((s) => `<option value="${s}" ${s === j.status ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}</select></dd>
      <dt>When</dt><dd>${new Date(j.start).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}, ${fmtTime(j.start)} · ${j.hours}h</dd>
      ${role().money ? `<dt>Value</dt><dd>${fmtMoney(j.price)}${j.invoiceNo ? ` <span class="muted mono">${j.invoiceNo}</span>` : ''}</dd>` : ''}
      <dt>Client approval</dt><dd>${j.approved ? '<span style="color:var(--green)">Approved</span>' : '<span class="muted">Waiting for client</span>'}</dd>
    </dl>
    ${j.quoteId || j.contractId ? `<div class="note">${j.quoteId ? `${ic('doc')} From quote <a href="#" data-qo="${j.quoteId}">${j.quoteId}</a>, signed by ${esc(c.contact)}` : `${ic('repeat')} Booked automatically from contract ${j.contractId}`}</div>` : ''}
    ${j.made ? `<div class="note">${ic('factory')} ${j.made.qty} pieces from our workshop, order <a href="#" data-so="${j.made.id}">${j.made.id}</a></div>` : ''}
    ${ops.costing(j)}
    ${grow.assetCard(site(j))}
    <div><div class="lbl">Notes</div><textarea class="note" id="notes" ${role().assign ? '' : 'readonly'}>${esc(j.notes)}</textarea></div>
    ${j.enRoute && !j.checkin ? `<div><div class="lbl">On the way</div><div class="note">${ic('car')} Left at ${fmtTime(j.enRoute.t)}, arriving around ${fmtTime(j.enRoute.eta)}. ${esc(c.contact)} got a text.</div></div>` : ''}
    ${j.checkin ? `<div><div class="lbl">Check-in</div><div class="note">${ic('pin')} ${j.checkin.lat.toFixed(5)}, ${j.checkin.lng.toFixed(5)} · ${fmtTime(j.checkin.t)} · ${j.checkin.real ? `real GPS from the phone, accurate to ${j.checkin.acc} m` : `within ${j.checkin.acc} m of the site`}</div></div>` : ''}
    ${j.checklist ? `<div><div class="lbl">Checklist</div><div class="note">${j.checklist.map((c) => `${c.done ? '✓' : '○'} ${esc(c.t)}`).join('<br>')}</div></div>` : ''}
    ${j.photos.length ? `<div><div class="lbl">Photos from site</div><div class="photos">${j.photos.map((p) => `<img src="${safeImg(p)}" alt="Site photo">`).join('')}</div></div>` : ''}
    ${j.signature ? `<div><div class="lbl">Customer signature</div><div class="sig"><img src="${safeImg(j.signature)}" alt="Signature"></div></div>` : ''}
    <div><div class="lbl">History</div><div class="tl">${hist.map((e) => `<div class="tli"><i></i><div><b>${esc(actorName(e.actor))}</b> ${esc(e.label)}<small>${ago(e.t)}${e.offline ? ' · made offline, synced later' : ''}</small></div></div>`).join('')}<div class="tli"><i></i><div><b>Jake Turner</b> created this job<small>${fmtDate(new Date(new Date(j.start) - 3 * DAY).toISOString())}</small></div></div></div></div>
  </div>
  <div class="da">${actions(j)}</div>`;
  root.querySelector('.main').appendChild(d);
  d.querySelector('.x').onclick = () => { S.sel = null; d.remove(); mbody.querySelector('.row.sel')?.classList.remove('sel'); };
  const tech = d.querySelector('#tech');
  tech.onchange = () => { const t = person(tech.value); const e = updateJob(j.id, { techId: tech.value || null, status: tech.value && j.status === 'new' ? 'scheduled' : j.status }, me().id, t ? `assigned ${t.name}` : 'unassigned the job'); undoToast(e, t ? `Assigned ${t.name}` : 'Unassigned'); };
  const sug = d.querySelector('#sug'); if (sug) sug.onclick = () => grow.suggest(j.id);
  const st = d.querySelector('#stat');
  st.onchange = () => { const e = updateJob(j.id, { status: st.value }, me().id, `set status to ${STATUS_LABEL[st.value]}`); undoToast(e, `Status set to ${STATUS_LABEL[st.value]}`); };
  const notes = d.querySelector('#notes');
  notes.onchange = () => { const e = updateJob(j.id, { notes: notes.value }, me().id, 'edited the notes'); undoToast(e, 'Notes saved'); };
  d.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => act(j, b.dataset.act)));
  d.querySelectorAll('[data-qo]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); ops.openQuote(a.dataset.qo); }));
  d.querySelectorAll('[data-so]').forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); route('shop'); }));
}

function actions(j) {
  const a = [];
  if (role().money && j.status === 'done') a.push(`<button class="btn pri" data-act="invoice">Create invoice</button>`);
  if (role().money && j.status === 'invoiced') a.push(`<button class="btn pri" data-act="paid">Mark as paid</button>`);
  if (role().assign && j.status === 'new' && !j.approved) a.push(`<button class="btn" data-act="remind">Remind client to approve</button>`);
  if (role().money && j.invoiceNo) a.push(`<button class="btn" data-act="pdf">${ic('down')}Invoice PDF</button>`);
  a.push(`<button class="btn" data-act="copy">Copy link</button>`);
  return a.join('');
}

function act(j, what) {
  if (what === 'invoice') {
    const no = 'INV-' + (41000 + Math.floor(Math.random() * 900));
    const e = updateJob(j.id, { status: 'invoiced', invoiceNo: no }, me().id, `created invoice ${no}`);
    setTimeout(() => logSync('QuickBooks', `Invoice ${no} created for ${customer(j.customerId).name}, ${fmtMoney(j.price)}`), 700);
    undoToast(e, `Invoice ${no} created and sent to QuickBooks`);
  }
  if (what === 'paid') {
    const e = updateJob(j.id, { status: 'paid', paidAt: new Date().toISOString() }, me().id, 'marked the invoice as paid');
    setTimeout(() => logSync('QuickBooks', `Invoice ${j.invoiceNo} marked paid`), 600);
    undoToast(e, 'Marked as paid');
  }
  if (what === 'remind') toast(`Reminder sent to ${esc(customer(j.customerId).contact)} (demo: no email is actually sent)`);
  if (what === 'pdf') { downloadBlob(invoicePdf(j), `${j.invoiceNo}.pdf`); trace('event', `Generated ${j.invoiceNo}.pdf in the browser${j.photos.length ? `, with ${j.photos.length} photo${j.photos.length > 1 ? 's' : ''} and the signature` : ''}`); }
  if (what === 'copy') { navigator.clipboard?.writeText(location.origin + '/corva/#job=' + j.id); toast('Link copied'); }
}

function undoToast(e, msg) { toast(esc(msg), { label: 'Undo', run: () => { undo(e.id, me().id); toast('Undone'); } }); }

// ---------- new job ----------
export function newJob(prefill = {}) {
  if (!role().assign) return toast(`${role().label} accounts can't create jobs`);
  const o = openOverlay(`<form class="modal" id="nf"><h2>New job</h2>
    <label>Customer<select name="c">${db.customers.map((c) => `<option value="${c.id}" ${prefill.c === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label>Work<select name="s">${SERVICES.map((s, i) => `<option value="${i}" ${prefill.s === i ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
    <label>${IND.Worker}<select name="t"><option value="">Assign later</option>${db.staff.filter((s) => s.role === 'technician').map((t) => `<option value="${t.id}" ${prefill.t === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    <label>Notes<textarea name="n" rows="2">${esc(prefill.n || '')}</textarea></label>
    <div class="acts"><button type="button" class="btn" id="cx">Cancel</button><button class="btn pri">Create job</button></div></form>`);
  o.querySelector('#cx').onclick = closeOverlay;
  const f = o.querySelector('#nf');
  f.onsubmit = (ev) => {
    ev.preventDefault();
    const c = customer(f.c.value), svc = SERVICES[+f.s.value];
    const start = new Date(Date.now() + 2 * 3600000); start.setMinutes(start.getMinutes() < 30 ? 30 : 60, 0, 0);
    const e = createJob({ customerId: c.id, siteId: c.sites[0].id, title: svc.name, techId: f.t.value || null, status: f.t.value ? 'scheduled' : 'new', start: start.toISOString(), hours: svc.hrs, price: Math.round((svc.price[0] + svc.price[1]) / 10) * 5, notes: f.n.value, photos: [], signature: null, checkin: null, checklist: null, approved: true, invoiceNo: null, paidAt: null }, me().id);
    closeOverlay();
    toast(`${e.jobId} created${f.t.value ? ` and sent to ${esc(person(f.t.value).name)}'s phone` : ''}`);
    openJob(e.jobId);
  };
  f.c.focus();
}

// ---------- schedule ----------
function schedule() {
  const day = new Date(TODAY.getTime() + S.day * DAY);
  const tg = `<div class="chips seg"><button class="chip ${S.sched === 'timeline' ? 'on' : ''}" data-sv="timeline">Timeline</button><button class="chip ${S.sched === 'map' ? 'on' : ''}" data-sv="map">${ic('pin')}Live map</button></div>`;
  if (S.sched === 'map') {
    header('Schedule', tg);
    root.querySelectorAll('[data-sv]').forEach((b) => (b.onclick = () => { S.sched = b.dataset.sv; ops.stopMap(); schedule(); }));
    mbody.innerHTML = '<div id="mapbox"></div>';
    ops.map(mbody.querySelector('#mapbox'));
    return;
  }
  header('Schedule', `${tg}${role().assign ? `<button class="btn sm" id="opt" title="Put each route in the shortest order">${ic('route')}Optimize routes</button>` : ''}<button class="btn sm" id="dp">‹</button><button class="btn sm" id="dt">Today</button><button class="btn sm" id="dn">›</button><span class="muted">${day.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}</span>`);
  root.querySelectorAll('[data-sv]').forEach((b) => (b.onclick = () => { S.sched = b.dataset.sv; schedule(); }));
  root.querySelector('#dp').onclick = () => { S.day--; schedule(); };
  root.querySelector('#dn').onclick = () => { S.day++; schedule(); };
  root.querySelector('#dt').onclick = () => { S.day = 0; schedule(); };
  const opt = root.querySelector('#opt'); if (opt) opt.onclick = () => grow.optimise(S.day);
  const techs = db.staff.filter((s) => s.role === 'technician');
  const dayJobs = db.jobs.filter((j) => sameDay(j.start, day) && j.status !== 'cancelled');
  const un = db.jobs.filter((j) => j.status === 'new');
  const pos = (j) => { const d = new Date(j.start); const h = d.getHours() + d.getMinutes() / 60; return { left: ((h - 7) / 16) * 100, width: (Math.min(j.hours, 23 - h) / 16) * 100 }; };
  const blk = (j, abs = true) => { const p = pos(j); return `<div class="blk st-${j.status}" draggable="${role().assign}" data-id="${j.id}" style="${abs ? `left:${p.left}%;width:${p.width}%` : ''}" title="${esc(j.title)} · ${esc(customer(j.customerId).name)}"><b>${esc(j.title)}</b> · ${esc(customer(j.customerId).name)}</div>`; };
  const now = new Date(); const nowH = now.getHours() + now.getMinutes() / 60;
  mbody.innerHTML = `<div class="unassigned"><span class="muted">Unassigned (${un.length})${role().assign ? ', drag onto a ' + IND.worker + ':' : ''}</span>${un.slice(0, 8).map((j) => blk(j, false)).join('')}${role().assign && un.length ? `<span class="sp" style="flex:1"></span><button class="btn pri sm" id="aa">${ic('spark')}Auto-assign ${un.length}</button>` : ''}</div>
  <div class="board"><div class="corner"></div><div class="hours">${Array.from({ length: 16 }, (_, i) => `<span>${(7 + i) % 12 || 12} ${7 + i < 12 ? 'AM' : 'PM'}</span>`).join('')}</div>
  ${techs.map((t) => `<div class="tname">${avatar(t.name)}<span>${esc(t.name)}</span></div><div class="lane" data-tech="${t.id}">${S.day === 0 && nowH > 7 && nowH < 23 ? `<div class="nowline" style="left:${((nowH - 7) / 16) * 100}%"></div>` : ''}${dayJobs.filter((j) => j.techId === t.id).map((j) => blk(j)).join('')}</div>`).join('')}</div>`;
  const aa = mbody.querySelector('#aa'); if (aa) aa.onclick = grow.autoAssign;
  let dragId = null;
  mbody.querySelectorAll('.blk').forEach((b) => {
    b.ondragstart = (e) => { dragId = b.dataset.id; b.classList.add('dragging'); e.dataTransfer.setData('text/plain', dragId); };
    b.ondragend = () => b.classList.remove('dragging');
    b.ondblclick = () => openJob(b.dataset.id);
    b.onclick = (e) => { if (e.detail === 1) setTimeout(() => {}, 0); };
  });
  mbody.querySelectorAll('.lane').forEach((l) => {
    l.ondragover = (e) => { if (role().assign) { e.preventDefault(); l.classList.add('over'); } };
    l.ondragleave = () => l.classList.remove('over');
    l.ondrop = (e) => {
      e.preventDefault(); l.classList.remove('over');
      const j = db.byId.get(dragId); if (!j) return;
      const r = l.getBoundingClientRect();
      const h = 7 + Math.round(((e.clientX - r.left) / r.width) * 16 * 2) / 2;
      const st = new Date(day); st.setHours(Math.floor(h), (h % 1) * 60, 0, 0);
      const t = person(l.dataset.tech);
      const ev = updateJob(j.id, { techId: t.id, start: st.toISOString(), status: j.status === 'new' ? 'scheduled' : j.status }, me().id, `moved to ${t.name} at ${fmtTime(st.toISOString())}`);
      undoToast(ev, `${j.id} moved to ${t.name}, ${fmtTime(st.toISOString())}`);
    };
  });
  if (S.day === 0 && nowH > 7 && nowH < 23) { const w = mbody.querySelector('.board'); mbody.scrollLeft = Math.max(0, ((w.scrollWidth - 150) * (nowH - 10)) / 16); }
}

// ---------- other pages ----------
function customers() {
  header('Customers');
  const m = role().money;
  mbody.innerHTML = `<div class="dash" style="padding-bottom:0">${churnCard(CTX)}</div><div class="list">${db.customers.map((c) => {
    const js = db.jobs.filter((j) => j.customerId === c.id);
    const open = js.filter((j) => ['new', 'scheduled', 'in_progress'].includes(j.status)).length;
    const rev = js.filter((j) => ['invoiced', 'paid', 'done'].includes(j.status)).reduce((s, j) => s + j.price, 0);
    return `<div class="li">${avatar(c.name, 28)}<div><b style="font-weight:500">${esc(c.name)}</b><div class="muted">${esc(c.kind)} · ${c.sites.length} site${c.sites.length > 1 ? 's' : ''} · ${esc(c.contact)}</div></div><span class="sp"></span><span class="muted">${open} open · ${js.length} total</span>${m ? `<b style="width:90px;text-align:right;font-weight:500">${fmtMoney(rev)}</b>` : ''}</div>`;
  }).join('')}</div>`;
  wireChurn(CTX, customers);
}

function team() {
  header('Team');
  const today = db.jobs.filter((j) => sameDay(j.start, TODAY));
  mbody.innerHTML = `<div class="list">${db.staff.map((s) => {
    const mine = today.filter((j) => j.techId === s.id);
    const now = mine.find((j) => j.status === 'in_progress');
    return `<div class="li">${avatar(s.name, 28)}<div><b style="font-weight:500">${esc(s.name)}</b><div class="muted">${esc(s.title)}${s.skills ? ' · ' + esc(s.skills) : ''}</div></div><span class="sp"></span>${s.role === 'technician' ? `<span class="muted">${mine.length} jobs today</span>${now ? `<span class="pill st-in_progress"><i></i>On a job</span>` : `<span class="pill st-done"><i></i>Available</span>`}` : `<span class="pill">${s.role === 'owner' ? 'Owner' : s.role === 'finance' ? 'Finance' : 'Dispatcher'}</span>`}</div>`;
  }).join('')}</div>`;
}

function invoices() {
  header('Invoices');
  const list = db.jobs.filter((j) => ['invoiced', 'paid'].includes(j.status)).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 300);
  const unpaid = list.filter((j) => j.status === 'invoiced');
  mbody.innerHTML = `<div class="kpis" style="padding:18px 18px 4px"><div class="kpi"><span>Outstanding</span><b>${fmtMoney(unpaid.reduce((s, j) => s + j.price, 0))}</b><small class="dn">${unpaid.length} unpaid</small></div><div class="kpi"><span>Paid, last 30 days</span><b>${fmtMoney(db.jobs.filter((j) => j.paidAt && Date.now() - new Date(j.paidAt) < 30 * DAY).reduce((s, j) => s + j.price, 0))}</b><small>synced to QuickBooks</small></div>${(() => { const a = payStats(0), b = payStats(90); const d = a.avg - b.avg; return `<div class="kpi"><span>Average days to pay</span><b>${a.avg.toFixed(1)}</b><small class="${d > 0 ? 'dn' : ''}">${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(1)} vs the 90 days before</small></div><div class="kpi"><span>Paid within 14 days</span><b>${Math.round(a.fast * 100)}%</b><small>of ${a.n} invoices paid in 90 days</small></div>`; })()}</div>
  <div class="list">${list.map((j) => `<div class="li" data-job="${j.id}" style="cursor:pointer"><span class="mono muted" style="width:76px">${j.invoiceNo}</span><div><b style="font-weight:500">${esc(customer(j.customerId).name)}</b> <span class="muted">· ${esc(j.title)}</span></div><span class="sp"></span><span class="muted">${fmtDate(j.start)}</span>${pill(j.status)}<b style="width:80px;text-align:right;font-weight:500">${fmtMoney(j.price)}</b></div>`).join('')}</div>`;
  mbody.querySelectorAll('[data-job]').forEach((el) => (el.onclick = () => openJob(el.dataset.job)));
}

// From invoice to payment, for invoices paid in a 90-day window that ends
// `back` days ago.
function payStats(back) {
  const a = Date.now() - (back + 90) * DAY, b = Date.now() - back * DAY;
  const ps = db.jobs.filter((j) => j.paidAt && new Date(j.paidAt) >= a && new Date(j.paidAt) < b);
  const days = ps.map((j) => (new Date(j.paidAt) - new Date(j.start)) / DAY);
  return { n: ps.length, avg: days.length ? days.reduce((s, x) => s + x, 0) / days.length : 0, fast: days.length ? days.filter((x) => x <= 14).length / days.length : 0 };
}

function reports() {
  header('Reports');
  const win = (a, b) => db.jobs.filter((j) => { const d = (TODAY - new Date(j.start)) / DAY; return d >= a && d < b && new Date(j.start) <= Date.now() && ['done', 'invoiced', 'paid'].includes(j.status); });
  const last90 = win(-1, 90), prev90 = win(90, 180);
  const sum = (l) => l.reduce((s, j) => s + j.price, 0);
  const revD = sum(prev90) ? (sum(last90) - sum(prev90)) / sum(prev90) : 0;
  const avgD = (last90.length ? sum(last90) / last90.length : 0) - (prev90.length ? sum(prev90) / prev90.length : 0);
  const cnt = {}; last90.forEach((j) => (cnt[j.customerId] = (cnt[j.customerId] || 0) + 1));
  const repeat = sum(last90.filter((j) => cnt[j.customerId] > 1)) / Math.max(1, sum(last90));
  const sgn = (v, f) => (v >= 0 ? '+' : '−') + f(Math.abs(v));
  const by = {};
  last90.forEach((j) => { by[j.title] = (by[j.title] || 0) + j.price; });
  const svc = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const max = svc[0]?.[1] || 1;
  const cust = {};
  last90.forEach((j) => { cust[j.customerId] = (cust[j.customerId] || 0) + j.price; });
  const top = Object.entries(cust).sort((a, b) => b[1] - a[1]).slice(0, 6);
  mbody.innerHTML = `<div class="dash"><div class="kpis"><div class="kpi"><span>Revenue, 90 days</span><b>${fmtMoney(last90.reduce((s, j) => s + j.price, 0))}</b><small class="${revD < 0 ? 'dn' : ''}">${sgn(revD, (v) => Math.round(v * 100) + '%')} vs the 90 days before</small></div><div class="kpi"><span>Jobs completed</span><b>${last90.length.toLocaleString('en-US')}</b><small>in 90 days</small></div><div class="kpi"><span>Average job value</span><b>${fmtMoney(last90.reduce((s, j) => s + j.price, 0) / last90.length)}</b><small class="${avgD < 0 ? 'dn' : ''}">${sgn(avgD, (v) => fmtMoney(v))} vs the 90 days before</small></div><div class="kpi"><span>Revenue from repeat customers</span><b>${Math.round(repeat * 100)}%</b><small>customers with 2 or more jobs in 90 days</small></div></div>
  <div class="grid2"><div class="card"><h3>Revenue by service, 90 days</h3><div style="padding:10px 14px 14px;display:grid;gap:8px">${svc.map(([n, v]) => `<div style="display:grid;grid-template-columns:150px 1fr 70px;gap:10px;align-items:center"><span>${n}</span><span style="height:8px;border-radius:4px;background:#0b0b0c;width:${(v / max) * 100}%"></span><span class="muted" style="text-align:right">${fmtMoney(v)}</span></div>`).join('')}</div></div>
  <div class="card"><h3>Top customers, 90 days</h3>${top.map(([id, v]) => `<div class="li">${avatar(customer(id).name)}<span>${esc(customer(id).name)}</span><span class="sp"></span><b style="font-weight:500">${fmtMoney(v)}</b></div>`).join('')}</div></div>
  <div class="card"><h3>Revenue, last 6 months</h3><div class="chart">${revenueChart()}</div></div></div>`;
}

function audit() {
  header('Audit log', '<span class="muted">Every change, who made it and when. Nothing is ever silently overwritten.</span>');
  const ev = db.events.filter((e) => e.jobId || e.recId);
  mbody.innerHTML = ev.length ? `<div class="list">${ev.map((e) => `<div class="li">${avatar(actorName(e.actor))}<div><b style="font-weight:500">${esc(actorName(e.actor))}</b> <span class="muted">${esc(e.label)}</span> <span class="mono muted">${e.jobId || e.recId}</span>${e.offline ? ' <span class="pill st-in_progress"><i></i>made offline</span>' : ''}<div class="muted mono" style="font-size:11px;margin-top:2px">${esc(diff(e))}</div></div><span class="sp"></span><span class="muted">${ago(e.t)}</span>${e.type === 'job.update' && role().assign ? `<button class="btn sm" data-u="${e.id}">${ic('undo')}Undo</button>` : ''}</div>`).join('')}</div>`
    : `<div class="lockpage">${ic('hist')}<b>No changes yet</b>Edit a job, move something on the schedule or complete a job on the phone, and every change shows up here with who did it.</div>`;
  mbody.querySelectorAll('[data-u]').forEach((b) => (b.onclick = () => { undo(b.dataset.u, me().id); toast('Change undone. The undo is logged too.'); }));
}
function diff(e) {
  if (e.type === 'rec.create') return `+ new ${{ quotes: 'quote', contracts: 'contract', pos: 'purchase order', tsok: 'timesheet approval', autos: 'automation setting', runs: 'automation run', reviews: 'review', customers: 'customer', acts: 'AI action', agents: 'AI setting', calls: 'call', leads: 'lead', posts: 'post', bills: 'supplier bill', shop: 'workshop change' }[e.coll]}`;
  if (e.type === 'rec.update') return Object.keys(e.patch).filter((k) => !['lines', 'signature'].includes(k)).map((k) => `${k}: ${short(e.prev?.[k])} → ${short(e.patch[k])}`).join('   ') || Object.keys(e.patch).join(', ') + ' updated';
  if (e.type === 'job.create') return `+ ${e.job.title} for ${customer(e.job.customerId).name}`;
  return Object.keys(e.patch).filter((k) => !['photos', 'signature', 'checklist'].includes(k)).map((k) => `${k}: ${short(e.prev?.[k])} → ${short(e.patch[k])}`).join('   ') || Object.keys(e.patch).join(', ') + ' updated';
}
const short = (v) => (v == null || v === '' ? '∅' : Array.isArray(v) ? v.length + ' items' : typeof v === 'object' ? (v.lat ? 'GPS' : '…') : String(v).length > 28 ? String(v).slice(0, 28) + '…' : String(v));

function integrations() {
  header('Integrations');
  const card = (name, color, letter, desc) => `<div class="int"><div style="display:flex;align-items:center;gap:10px"><span class="lg" style="background:${color}">${letter}</span><b>${name}</b><span class="sp" style="flex:1"></span><span class="sb">Demo mode</span></div><span class="muted">${desc}</span><span class="ok">${ic('check')}Connected · last sync ${ago(db.sync.find((s) => s.app === name)?.t || new Date(Date.now() - 600000).toISOString())}</span></div>`;
  mbody.innerHTML = `<div class="ints">${card('Stripe', '#635bff', 'S', 'Clients pay invoices by card in the portal. Payouts reconcile automatically.')}${card('QuickBooks', '#2ca01c', 'Q', 'Invoices and payments sync both ways, so nobody types them twice.')}${card('Xero', '#13b5ea', 'X', 'Alternative to QuickBooks for companies that use Xero.')}${card('Gusto', '#f45d48', 'G', 'Approved timesheets become payroll, with overtime worked out.')}${card('Twilio', '#e22d45', 'T', 'Texts to clients when a ' + IND.worker + ' is on the way, arrives or finishes.')}${card('Composio', '#111827', 'C', 'Connects the AI team to Gmail, LinkedIn, calendars and 1,000 other apps, each with its own permission.')}${card('Gmail', '#ea4335', 'G', 'Sends outreach and questions to suppliers from the company\'s own address.')}${card('LinkedIn', '#0a66c2', 'in', 'Posts go out from the company page after a person says yes.')}${card('Google Calendar', '#4285f4', 'C', 'The receptionist only offers times that are really free.')}${card('Higgsfield', '#0f766e', 'H', 'Turns the written shots into real-looking video.')}${card('Google Maps', '#34a853', 'M', 'Live positions, drive times and arrival estimates for the map.')}</div>
  <div class="card" style="margin:0 18px 18px"><h3>Sync log<span class="sp"></span><span class="muted" style="font-weight:400">In this demo the sync runs in your browser. In a client build these are live API connections.</span></h3>${db.sync.slice(0, 30).map((s) => `<div class="li"><span class="pill ${s.ok ? 'st-done' : 'st-cancelled'}"><i></i>${s.ok ? 'OK' : 'Failed'}</span><b style="font-weight:500;width:90px">${s.app}</b><span>${esc(s.msg)}</span><span class="sp"></span><span class="muted">${ago(s.t)}</span></div>`).join('')}</div>`;
}

// ---------- keyboard ----------
let gMode = false;
function keys(e) {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (typing || document.getElementById('overlay').className) return;
  if (!root.offsetParent) return;
  if (e.key === 'c') { e.preventDefault(); newJob(); }
  if (e.key === '/') { e.preventDefault(); route('jobs'); mbody.querySelector('#q')?.focus(); }
  if (gMode) { const map = { d: 'dash', j: 'jobs', s: 'schedule', i: 'invoices', r: 'reports', a: 'audit', c: 'customers', q: 'quotes', p: 'profit', t: 'timesheets', k: 'stock' }; if (map[e.key]) route(map[e.key]); gMode = false; return; }
  if (e.key === 'g') { gMode = true; setTimeout(() => (gMode = false), 900); }
  if (e.key === 'Escape' && S.sel) { S.sel = null; jobs(); }
}

function openPalette() {
  palette((q) => {
    const items = [
      { group: 'Actions', icon: 'plus', label: 'Create a new job', hint: 'C', run: newJob },
      ...NAV.filter((n) => n[0] !== '-').map(([r, l, icn]) => ({ group: 'Go to', icon: icn, label: l, hint: can(r) ? '' : 'No access', run: () => route(r) })),
      ...Object.keys(ROLES).map((r) => ({ group: 'Switch role', icon: 'users', label: `View as ${person(ROLES[r].user).name} (${ROLES[r].label})`, run: () => setRole(r) })),
    ].filter((it) => !q || it.label.toLowerCase().includes(q));
    if (q.length > 1) {
      items.unshift(...db.staff.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 5).map((s) => ({ group: 'People', icon: 'users', label: `${s.name} · ${s.title}`, run: () => { route('jobs'); S.q = s.name; jobs(); } })));
      items.unshift(...db.customers.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 5).map((c) => ({ group: 'Customers', icon: 'bld', label: c.name, hint: 'Show their jobs', run: () => { route('jobs'); S.q = c.name; jobs(); } })));
      const rank = (j) => (['new', 'scheduled', 'in_progress'].includes(j.status) ? 0 : 1);
      items.push(...db.jobs.filter((j) => (j.id + ' ' + j.title + ' ' + customer(j.customerId).name).toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b) || b.start.localeCompare(a.start)).slice(0, 8).map((j) => ({ group: 'Jobs', icon: 'jobs', label: `${j.id} · ${j.title} · ${customer(j.customerId).name}`, hint: `${STATUS_LABEL[j.status]} · ${fmtDate(j.start)}`, run: () => openJob(j.id) })));
    }
    return items;
  });
}
