// The morning brief: what the owner needs to know, in the order it matters,
// written from the live data and read out loud by the device's own voice.

import { db, TODAY, sameDay, fmtMoney, fmtTime, esc } from '../data.js';
import { ic } from '../ui.js';
import { waiting } from './team.js';
import { top } from './watch.js';
import { plan } from './p-chase.js';
import { speak } from './player.js';

const n = (k, one, many = one + 's') => `${['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][k] || k} ${k === 1 ? one : many}`;
export function lines(X) {
  const money = X.role().money, today = db.jobs.filter((j) => sameDay(j.start, TODAY) && j.status !== 'cancelled'), left = today.filter((j) => ['new', 'scheduled', 'in_progress'].includes(j.status)), open = db.jobs.filter((j) => j.status === 'new').length, w = waiting(), out = [], h = new Date().getHours();
  const night = db.calls.filter((c) => c.ai && Date.now() - new Date(c.at) < 30 * 3600000), { fail, gone } = top(), late = money ? db.jobs.filter((j) => j.status === 'invoiced').map(plan).filter((p) => p.act === 'person') : [], bill = money ? db.bills.filter((b) => b.status === 'new').length : 0, duct = db.jobs.filter((j) => j.made && j.status !== 'cancelled').length;
  out.push([`${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, ${X.me().name.split(' ')[0]}. ${today.length ? `There are ${n(today.length, 'job')} today and ${left.length ? n(left.length, 'is', 'are') + ' still to do' : 'all are done'}` : 'No jobs are planned for today'}.`, 'schedule']);
  if (night.length) out.push([`${night[0].from} called at ${fmtTime(night[0].at)} when nobody was here. The receptionist picked up and booked the visit.`, 'desk']);
  if (w.length) out.push([`${w.length === 1 ? 'One thing needs' : `${n(w.length, 'thing')[0].toUpperCase() + n(w.length, 'thing').slice(1)} need`} your yes. The first: ${w[0].what[0].toLowerCase() + w[0].what.slice(1)}.`, 'ai']);
  if (gone && gone.gone > 0.15) out.push([`I would call ${gone.c.contact} at ${gone.c.name} today: ${gone.why[0]}.`, 'customers']);
  if (open) out.push([`${n(open, 'job')[0].toUpperCase() + n(open, 'job').slice(1)} ${open === 1 ? 'has' : 'have'} nobody assigned yet.`, 'jobs']);
  if (fail) out.push([`The ${fail.a.type.toLowerCase()} at ${fail.a.customer.name} has a ${Math.round(fail.p * 100)} percent chance to fail within 90 days.`, 'assets']);
  if (late.length) out.push([`${n(late.length, 'invoice')[0].toUpperCase() + n(late.length, 'invoice').slice(1)} worth ${fmtMoney(late.reduce((s, x) => s + x.j.price, 0))} should be a phone call now, not another message.`, 'chase']);
  if (bill) out.push([`${n(bill, 'supplier bill')[0].toUpperCase() + n(bill, 'supplier bill').slice(1)} came in. I can check them against the orders.`, 'bills']);
  out.push([`The workshop has ${n(duct, 'duct order')} for booked installs.`, 'shop']); return out;
}
let talk = null;
export const stopBrief = () => { talk?.stop(); talk = null; };
export function briefCard(X) { return `<div class="card brief"><h3>${ic('spark')}Your brief<span class="sp"></span><button class="btn sm pri" id="br-go">${ic('play')}Read it to me</button></h3><div class="br">${lines(X).map(([t, r], i) => `<button data-br="${i}" data-go2="${r}">${esc(t)}</button>`).join(' ')}</div></div>`; }
export function wireBrief(X) {
  const el = X.mb().querySelector('.brief'); if (!el) return; const ls = lines(X), b = el.querySelector('#br-go'), mark = (i) => el.querySelectorAll('[data-br]').forEach((x, k) => x.classList.toggle('on', k === i));
  el.querySelectorAll('[data-go2]').forEach((x) => (x.onclick = () => { stopBrief(); X.route(x.dataset.go2); }));
  const idle = () => { talk = null; if (!b.isConnected) return; b.innerHTML = `${ic('play')}Read it to me`; mark(-1); };
  b.onclick = () => { if (talk) { stopBrief(); return idle(); } const say = (i) => { if (i >= ls.length || !b.isConnected) return idle(); mark(i); talk = speak(ls[i][0], { onEnd: () => talk && say(i + 1) }); if (!talk) { idle(); b.textContent = 'This browser has no voice of its own'; b.disabled = true; } }; say(0); if (talk) b.innerHTML = `${ic('pause')}Stop`; };
}
