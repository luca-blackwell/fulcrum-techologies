// Luca's private numbers. The key arrives after the # in the emailed link, which
// browsers never send to a server by themselves, and then stays in this browser.
import { asked, isOff, setOff } from '/js/tally.js';
import { period, sums } from './sums.js';

const $ = (id) => document.getElementById(id);
const store = (v) => { try { if (v === undefined) return localStorage.getItem('numbers-key'); if (v) localStorage.setItem('numbers-key', v); else localStorage.removeItem('numbers-key'); } catch { /* no storage here */ } return null; };
const num = (n) => n.toLocaleString('en-US');
const date = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

let rows = [], days = 30;

async function open() {
  const given = location.hash.slice(1);
  if (given) history.replaceState(null, '', location.pathname);
  const key = given || store();
  if (!key) return gate();
  let r; try { r = await fetch('/api/numbers', { headers: { authorization: `Bearer ${key}` } }); } catch { return gate('The numbers did not load. Check your connection and reload the page.'); }
  if (r.status === 403) { if (!given) store(''); return gate("That link doesn't work. Ask for a new one."); }
  if (!r.ok) return gate('The numbers did not load. Try again in a few minutes.');
  store(key);
  rows = await r.json();
  $('gate').hidden = true; $('board').hidden = false;
  draw();
}

function gate(why) { $('gate').hidden = false; $('board').hidden = true; if (why) $('why').textContent = why; }
$('ask').onclick = async () => {
  const b = $('ask'); b.disabled = true;
  let r = null; try { r = await fetch('/api/numbers/link', { method: 'POST' }); } catch { /* offline */ }
  $('why').textContent = r?.ok ? "Sent. Open the link in the email, and this browser remembers it." : r?.status === 429 ? 'Too many tries. Wait an hour and try again.' : 'The email could not be sent. Try again in a few minutes.';
  b.disabled = false; b.hidden = !!r?.ok;
};
addEventListener('hashchange', open);

function draw() {
  for (const b of $('span').children) b.setAttribute('aria-pressed', Number(b.dataset.days) === days);
  const list = period(rows, days), s = sums(rows, list);

  $('tiles').replaceChildren(...[['Home page visits', s.visits], ['Demos opened', s.open], ['Tours finished', s.end], ['Messages sent', s.sent]].map(([name, n]) => {
    const d = el('div'); d.append(el('dt', '', name), el('dd', '', num(n))); return d;
  }));

  // One scale for all four, so the demos can be compared.
  const top = Math.max(1, ...s.demos.flatMap((d) => [d.open, d.tour, d.end]));
  $('demos').replaceChildren(...s.demos.map((d) => {
    const box = el('article'); box.append(el('h3', '', d.name));
    for (const [name, n] of [['Opened', d.open], ['Started the tour', d.tour], ['Finished it', d.end]]) {
      const row = el('div', 'row'), track = el('span', 'track'), fill = el('i');
      fill.style.width = `${(n / top) * 100}%`; track.append(fill);
      row.append(el('span', '', name), track, el('b', '', num(n))); box.append(row);
    }
    box.append(el('p', 'also', `Explored alone ${num(d.alone)} · Clicked Talk to Luca ${num(d.talk)}`));
    return box;
  }));

  const most = Math.max(1, ...s.days.map(([, n]) => n)), chart = $('days');
  const tip = el('div', 'tip'); tip.hidden = true;
  chart.replaceChildren(...s.days.map(([d, n]) => {
    const c = el('div', 'day'), bar = el('i'); bar.style.height = `${(n / most) * 100}%`; c.append(bar);
    c.onpointerenter = () => {
      tip.replaceChildren(el('b', '', `${num(n)} opened`), el('span', '', date(d))); tip.hidden = false;
      const x = c.offsetLeft + c.offsetWidth / 2, half = tip.offsetWidth / 2;
      tip.style.left = `${Math.max(half, Math.min(chart.clientWidth - half, x))}px`;
    };
    return c;
  }), el('span', 'to', list.length > 1 ? 'Today' : ''), tip);
  chart.onpointerleave = () => { tip.hidden = true; };
  chart.dataset.from = date(list[0]); chart.dataset.top = num(most);
  chart.setAttribute('role', 'img'); chart.setAttribute('aria-label', `Demos opened each day since ${date(list[0])}, at most ${num(most)} in a day`);

  const table = el('table'), head = el('tr'); head.append(el('th', '', 'Day'), el('th', '', 'Demos opened')); table.append(head);
  for (const [d, n] of [...s.days].reverse()) { const r = el('tr'); r.append(el('td', '', date(d)), el('td', '', num(n))); table.append(r); }
  $('table').replaceChildren(table);

  $('me').hidden = asked();
  $('me').textContent = isOff() ? 'Your own visits in this browser are left out. Count them' : 'Leave out my own visits in this browser';
}
$('span').onclick = (e) => { const b = e.target.closest('button'); if (b) { days = Number(b.dataset.days); draw(); } };
$('me').onclick = () => { setOff(!isOff()); draw(); };

open();
