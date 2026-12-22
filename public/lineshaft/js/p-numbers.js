// The week in numbers, and the plan as a file.
import { MACHINES, T0, WEEK } from './data.js';
import { app, shown, nowWall } from './state.js';
import { machineTime, tightest, totals } from './numbers.js';
import { weekCSV, save } from './export.js';
import { head } from './panels.js';
import { esc, money, num } from './util.js';

export function show(el) {
  const { st, plan } = shown(), end = st.cal.work((14 + 4) * 1440 + 1320), a = T0, b = Math.max(T0 + WEEK, end);
  const down = [...app.down].filter(([m, u]) => !st.windows.some((w) => w.m === m && w.a === u[0])).map(([m, u]) => [m, u[0], u[1]]);
  const n = totals(st, plan, a, b), tight = tightest(st, plan, a, b, down), top = tight[0], rows = machineTime(st, plan, a, b, down), w = (x) => (x / (b - a) * 100).toFixed(1);
  const days = (m) => { const d = m / 960; return d < 1.05 ? 'about a day' : `${d.toFixed(1).replace('.0', '')} working days`; };
  const people = top.kind === 'people';
  el.innerHTML = head('Numbers', 'This week, added up from the plan.') + `<div class="big3"><div><b>${num(n.pumps)}</b><small>pumps made</small></div><div><b>${n.sales >= 1e6 ? `$${(n.sales / 1e6).toFixed(2)}M` : `${money(n.sales / 1000)}k`}</b><small>of sales</small></div><div><b class="${n.onTime < n.due ? 'red' : ''}">${n.onTime}/${n.due}</b><small>orders on time</small></div></div>
    <p class="say"><b>${esc(top.name)} hold${people ? '' : 's'} the factory back.</b> ${people ? 'They are' : 'It is'} busy ${Math.round(top.used * 100)}% of the week, more than anything else.</p>
    <h3>Where machine time goes</h3><ul class="mt">${rows.map((r) => `<li><b>${esc(MACHINES[r.m].name)}</b><u title="Running ${w(r.run)}%, changeover ${w(r.setup)}%, repair ${w(r.down)}%"><i class="a" style="width:${w(r.run)}%"></i><i class="b" style="width:${w(r.setup)}%"></i><i class="c" style="width:${w(r.down)}%"></i></u><em>${Math.round(r.run / (b - a) * 100)}%</em></li>`).join('')}</ul>
    <p class="fine"><i class="dot k"></i>Running &nbsp;<i class="dot s"></i>Changing over &nbsp;<i class="dot r"></i>Being repaired &nbsp;<i class="dot l"></i>Waiting</p>
    <p class="m">An order spends ${days(n.lead)} in the building. For ${Math.round(n.touch * 100)}% of that time, somebody is working on it.</p>
    <button class="btn light w" data-csv>Download the plan for Excel</button>`;
  el.querySelector('[data-csv]').onclick = () => save('lineshaft-plan.csv', weekCSV(st, plan, st.cal.work(nowWall())), 'text/csv');
  return null;
}
