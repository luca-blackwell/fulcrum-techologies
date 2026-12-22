// The worst week: five problems, one after another. Nothing here is recorded.
// It uses the same steps as a visitor: something breaks, the planner looks for
// ways out, Dana asks for the cheapest one and Robert signs when he has to.
import { T0, ITEMS } from './data.js';
import { app, actions, $, costOf, lateCount, machineAt } from './state.js';
import { ask, sign, closeSheet } from './sheet.js';
import { solveAll } from './plan-pool.js';
import { esc, money, when, plural } from './util.js';

const PROBLEMS = [
  { at: T0 + 1220, hit: { kind: 'machine', m: machineAt('GR') } },
  { at: T0 + 1450, hit: { kind: 'delivery', item: ITEMS.findIndex((i) => i.id === 'blank') } },
  { at: T0 + 1700, hit: { kind: 'machine', m: machineAt('M2') } },
  { at: T0 + 2100, hit: { kind: 'person', s: 8 } },
  { at: T0 + 2500, hit: { kind: 'machine', m: machineAt('T2') } },
];
// A visitor's own week starts on Monday and all its parts are already in, so the
// problems come sooner and a drill breaks in place of the late truck.
const OWN = PROBLEMS.map((p, k) => ({ at: T0 + 100 + k * 160, hit: p.hit.kind === 'delivery' ? { kind: 'machine', m: machineAt('DR') } : p.hit }));
const FAST = 420; // open minutes per second between problems
const el = $('#sheet');
let rows = [];

function draw(doing) {
  const s = app.s, over = doing === 'over', left = PROBLEMS.length - rows.length;
  el.hidden = false; el.className = 'sheet glass storm';
  el.innerHTML = `<div class="sh"><div><h2>${over ? 'Five problems, one week' : 'The worst week'}</h2><p>${over ? 'Same factory, same bad luck, two ways to run it.' : 'Five problems, one after another.'}</p></div></div>
    <div class="versus"><div><small>Without Lineshaft</small><b class="red">${money(s.alt.plan.fees)}</b><span>${plural(lateCount(s.alt.st, s.alt.plan), 'order')} late</span></div>
    <div><small>With Lineshaft</small><b class="${over ? 'good' : ''}">${doing === 'plan' ? '…' : money(costOf(s))}</b><span>${doing === 'plan' ? 'Planning' : plural(lateCount(s.st, s.plan), 'order') + ' late'}</span></div></div>
    <ol class="five">${rows.map((r) => `<li class="${r.fix ? 'ok' : 'now'}"><i></i><span><b>${esc(r.title)}</b><small>${esc(r.when)}${r.fix ? ' · ' + esc(r.fix) : ''}</small></span></li>`).join('')}${left > 0 ? `<li class="todo"><i></i><span><small>${left} more to come</small></span></li>` : ''}</ol>
    ${over ? '<div class="row"><button class="btn dark" data-storm="compare">See the week without it</button><button class="btn light" data-storm="done">Close</button></div>' : '<button class="lk" data-storm="stop">Stop</button>'}`;
}

export async function storm() {
  const list = app.own ? OWN : PROBLEMS;
  actions.reset(app.own); app.storm = true; rows = [];
  const job = app.job, live = () => app.storm && app.job === job;
  actions.setPlay(true); draw();
  for (const p of list) {
    app.rush = FAST; actions.setPlay(true);
    while (live() && app.t < p.at) await new Promise((r) => setTimeout(r, 40));
    if (!live()) return;
    app.rush = 0; app.t = p.at; actions.setPlay(false);
    const now = app.st.cal.wall(app.t);
    const hit = p.hit.kind === 'delivery' ? { kind: 'delivery', lot: app.st.lots.findIndex((l) => l.item === p.hit.item && l.wall > now) } : p.hit;
    const title = actions.land(hit), row = { title, when: when(now) };
    rows.push(row); draw('plan');
    const res = await solveAll(app.st, app.s.before, hit, { budget: 900, committed: app.s.committed });
    await new Promise((r) => setTimeout(r, Math.max(0, 1300 - res.ms)));
    if (!live()) return;
    app.pending = { title, nothing: app.plan, hit, ...res };
    row.fix = res.options[0].name;
    if (!ask(0)) sign('robert');
    draw();
    await new Promise((r) => setTimeout(r, 900));
  }
  if (!live()) return;
  actions.setPlay(false); draw('over');
}

export function stormAction(what) {
  app.storm = false; app.rush = 0; closeSheet();
  if (what === 'compare') actions.setAB('without');
  if (what === 'stop') actions.setPlay(true);
}
