// On the floor: what each person sees on the screen at their machine.
import { GROUPS, MACHINES, MODELS, ROUTE, SEATS, SKILLS } from './data.js';
import { NM } from './engine.js';
import { app, actions, nowWall } from './state.js';
import { personAt } from './trace.js';
import { tested } from './events.js';
import { calendarFile, save } from './export.js';
import { head } from './panels.js';
import { esc, soon, clamp } from './util.js';

// What to do at each kind of machine, one short step at a time.
const STEPS = {
  saw: ['Scan the steel batch', 'Set the stop to the shaft length', 'Cut one and measure it', 'Cut the rest'],
  lathe: ['Load the program for this pump', 'Clamp the first bar', 'Turn one and measure it', 'Run the batch'],
  grind: ['Check the wheel for cracks', 'Grind one shaft', 'Measure it: 32.00 mm, give or take 0.01', 'Run the batch'],
  mill: ['Scan the casting batch', 'Clamp the housing on the fixture', 'Machine one and check the bore', 'Run the batch'],
  drill: ['Fit the drill plate', 'Drill and tap one housing', 'Try a bolt in every hole', 'Run the batch'],
  wash: ['Load the basket', 'Run the hot wash', 'Check for metal chips', 'Blow the holes dry'],
  mill5: ['Scan the bronze batch', 'Load the program for this blade', 'Cut one and check it on the gauge', 'Run the batch'],
  bal: ['Mount the impeller', 'Spin it up', 'Grind where the screen shows', 'Stamp it when the light turns green'],
  asm: ['Collect motors and seal kits', 'Press in the seal', 'Fit the shaft and impeller', 'Tighten the bolts in a cross, 45 Nm', 'Turn it by hand: it must spin freely'],
  test: ['Connect the hoses', 'Fill it and let the air out', 'Hold 10 bar for five minutes', 'Write down any leak'],
  paint: ['Tape over the name plate', 'Prime', 'Paint', 'Let it dry before you touch it'],
  pack: ['Match the serial number to the order', 'Put the manual in the crate', 'Strap the pump down', 'Stick on the label'],
};

export function show(el, _, here) {
  const st0 = app.st; let seat = -1; const ticked = new Map();
  const jobsOf = (s) => { const { st, plan } = app; return st.ops.map((_, i) => i).filter((i) => plan.seat[i] === s && plan.mach[i] < NM && plan.end[i] > app.t && plan.end[i] > plan.start[i]).sort((a, b) => app.plan.start[a] - app.plan.start[b]); };
  const away = (s) => { const u = app.away.get(s); return !!u && app.t >= u[0] && app.t < u[1]; };
  // Only touch the page when something changed, so a click never lands on a row that is being replaced.
  let drawn = ''; const put = (html) => { if (html !== drawn) el.innerHTML = drawn = html; };
  const list = () => {
    seat = -1; const now = nowWall();
    put(head('On the floor', 'Everyone has their own list. Pick a person to see their screen.') + `<ul class="msgs ppl">${SEATS.map((p) => { const n = personAt(p.i, now), i = jobsOf(p.i)[0], on = i != null && app.plan.start[i] <= app.t; return `<li><button data-seat="${p.i}"><i>${n.split(' ').map((w) => w[0]).join('')}</i><span><b>${esc(n)}</b><small>${SKILLS[p.skill]}</small><em>${away(p.i) ? 'Out sick' : i == null ? 'Nothing planned' : on ? esc(MACHINES[app.plan.mach[i]].name) : `Next: ${esc(MACHINES[app.plan.mach[i]].name.toLowerCase())}, ${soon(app.st.cal.wall(app.plan.start[i]), now)}`}</em></span></button></li>`; }).join('')}</ul>`);
  };
  const person = () => {
    const { st, plan } = app, now = nowWall(), who = personAt(seat, now), all = jobsOf(seat), i = all[0], on = i != null && plan.start[i] <= app.t;
    let body = `<div class="ph-n"><small>${away(seat) ? 'Out sick' : 'Nothing planned'}</small><h3>Rest up.</h3></div>`;
    if (i != null && !away(seat)) {
      const o = st.ops[i], od = st.orders[o.order], g = GROUPS[o.g], m = plan.mach[i], done = on ? clamp(Math.floor(o.qty * (app.t - plan.start[i]) / (plan.end[i] - plan.start[i])), 0, o.qty) : 0, set = ticked.get(i) || new Set();
      const bad = g.id === 'test' && done > 0 ? st.orders.findIndex((_, k) => k === o.order && tested(st, plan, k, 2, app.t)) : -1;
      body = `<div class="ph-n"><small>${on ? 'Now' : `Next, ${soon(st.cal.wall(plan.start[i]), now)}`} · ${esc(MACHINES[m].name)}</small><h3>${o.qty} ${ROUTE[o.step].part.toLowerCase()}${o.qty === 1 ? '' : 's'}</h3><p>${esc(od.product || MODELS[od.model].name)} for ${esc(od.customer)}</p>${on ? `<div class="bar"><i style="width:${done / o.qty * 100}%"></i></div><small>${done} of ${o.qty} done · finishes ${soon(st.cal.end(plan.end[i]), now)}</small>` : ''}</div>
        <ol class="ph-s">${STEPS[g.id].map((s, k) => `<li><button data-tick="${k}" class="${set.has(k) ? 'on' : ''}" aria-pressed="${set.has(k)}"><i></i>${s}</button></li>`).join('')}</ol>
        <div class="ph-t"><small>Something wrong?</small><button data-stop="${m}">My machine stopped</button>${bad >= 0 ? `<button data-fail="${bad}">Two pumps failed the test</button>` : ''}<button data-ill>I’m not well</button></div>
        ${all.length > 1 ? `<div class="ph-u"><small>Up next</small>${all.slice(1, 4).map((j) => `<p><b>${soon(st.cal.wall(plan.start[j]), now)}</b> ${esc(MACHINES[plan.mach[j]].name)}, ${st.ops[j].qty} for ${esc(st.orders[st.ops[j].order].customer)}</p>`).join('')}</div>` : ''}`;
    }
    put(`<button class="x" data-x aria-label="Close">×</button><h2>On the floor</h2><p class="m">What ${esc(who.split(' ')[0])} sees at the machine. Report a problem and the week replans itself.</p><div class="ph"><div class="ph-h"><b>${esc(who)}</b><span>${soon(now, now)}</span></div>${body}</div>
      <div class="row"><button class="btn light" data-back>Everyone</button>${all.length ? '<button class="btn light" data-ics>Add to calendar</button>' : ''}</div>`);
  };
  el.onclick = (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    const who = seat >= 0 ? personAt(seat, nowWall()) : '', tell = (hit) => { actions.closePanel(); actions.disrupt(hit, { from: who }); };
    if (d.seat) { seat = Number(d.seat); actions.setPlay(false); person(); el.scrollTop = 0; }
    else if (d.back != null) { list(); el.scrollTop = 0; }
    else if (d.tick) { const i = jobsOf(seat)[0], s = ticked.get(i) || new Set(), k = Number(d.tick); if (!s.delete(k)) s.add(k); ticked.set(i, s); person(); }
    else if (d.stop) tell({ kind: 'machine', m: Number(d.stop) });
    else if (d.fail) tell({ kind: 'scrap', order: Number(d.fail), qty: 2 });
    else if (d.ill != null) tell({ kind: 'person', s: seat });
    else if (d.ics != null) save('my-week.ics', calendarFile(app.st, app.plan, jobsOf(seat).slice(0, 20), who), 'text/calendar');
  };
  list();
  // While the clock runs, the screens follow it.
  const timer = setInterval(() => { if (!here()) return; if (app.st !== st0 || app.playing) { if (seat < 0) list(); else person(); } }, 2000);
  return () => clearInterval(timer);
}
