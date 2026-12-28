import { esc, initials } from './data.js';

const P = {
  home: '<path d="M2.5 7 8 2.5 13.5 7v6.5h-4v-4h-3v4h-4z"/>',
  jobs: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 6h6M5 8.5h6M5 11h3.5"/>',
  cal: '<rect x="2.5" y="3.5" width="11" height="10" rx="2"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/>',
  users: '<circle cx="6" cy="5.5" r="2.5"/><path d="M1.5 13.5c.6-2.4 2.4-3.6 4.5-3.6s3.9 1.2 4.5 3.6M11 3.2a2.4 2.4 0 0 1 0 4.6M12.4 9.9c1 .5 1.7 1.6 2.1 3.6"/>',
  bld: '<path d="M3 13.5v-11h6v11M9 6h4v7.5M2 13.5h12M5 5h2M5 7.5h2M5 10h2"/>',
  inv: '<path d="M4 1.8h8v12.4l-2-1.2-2 1.2-2-1.2-2 1.2z"/><path d="M6 5h4M6 7.5h4M6 10h2"/>',
  chart: '<path d="M2.5 13.5h11M4.5 11V7.5M7.5 11V4M10.5 11V8.5M13.5 11V5.5"/>',
  hist: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v2.6h2.6M8 5v3.2l2 1.3"/>',
  plug: '<path d="M6 1.8v3M10 1.8v3M4 4.8h8v2.7a4 4 0 0 1-8 0zM8 11.5v2.7"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  undo: '<path d="M5.5 4 2.5 7l3 3"/><path d="M2.5 7h7a4 4 0 0 1 0 8H7"/>',
  check: '<path d="m3 8.5 3 3 7-7"/>',
  pin: '<path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z"/><circle cx="8" cy="6.5" r="1.6"/>',
  cam: '<path d="M2 5.5h2.5L6 3.5h4l1.5 2H14v7.5H2z"/><circle cx="8" cy="9" r="2.3"/>',
  pen: '<path d="M10.5 2.5 13.5 5.5 6 13H3v-3z"/>',
  wifi: '<path d="M1.5 6a9.5 9.5 0 0 1 13 0M3.8 8.4a6.3 6.3 0 0 1 8.4 0M6.1 10.8a3 3 0 0 1 3.8 0"/><circle cx="8" cy="13" r=".8" fill="currentColor"/>',
  off: '<path d="M2 2l12 12M1.5 6a9.5 9.5 0 0 1 4-2.3M10 3.9a9.5 9.5 0 0 1 4.5 2.1M3.8 8.4a6.3 6.3 0 0 1 2.6-1.4M6.1 10.8a3 3 0 0 1 3.8 0"/>',
  bolt: '<path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z"/>',
  chev: '<path d="m6 3.5 4.5 4.5L6 12.5"/>',
  back: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
  car: '<path d="M2.5 10.5V8l1.4-3.2a1.5 1.5 0 0 1 1.4-.9h5.4a1.5 1.5 0 0 1 1.4.9L13.5 8v2.5h-11zM2.5 8h11"/><circle cx="5" cy="11.5" r="1.2"/><circle cx="11" cy="11.5" r="1.2"/>',
  phone: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.6"/><path d="M7 12.5h2"/>',
  code: '<path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5l3.5 3.5-3.5 3.5"/>',
  down: '<path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/>',
  msg: '<path d="M2.5 3.5h11v7.5H7l-3 2.5v-2.5H2.5z"/>',
  repeat: '<path d="M3 6.5a4.5 4.5 0 0 1 8-2.6M13 9.5a4.5 4.5 0 0 1-8 2.6"/><path d="M11.5 1.8v2.4H9.1M4.5 14.2v-2.4h2.4"/>',
  turn: '<rect x="2" y="7" width="12" height="7" rx="1.5"/><path d="M4 4.5A4.5 4.5 0 0 1 12 4M12.3 1.5V4H9.8"/>', close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  box: '<path d="M2.5 5 8 2.2 13.5 5v6L8 13.8 2.5 11z"/><path d="M2.5 5 8 7.8 13.5 5M8 7.8v6"/>',
  clock: '<circle cx="8" cy="8" r="5.8"/><path d="M8 4.6V8l2.3 1.5"/>',
  trend: '<path d="M2 12.5 6 8.5l2.5 2.5L14 5.5"/><path d="M10.5 5.5H14V9"/>',
  bell: '<path d="M4 11.5V7.2a4 4 0 0 1 8 0v4.3l1.3 1.3H2.7z"/><path d="M6.6 14a1.5 1.5 0 0 0 2.8 0"/>',
  spark: '<path d="M8 1.8 9.4 6.6 14.2 8 9.4 9.4 8 14.2 6.6 9.4 1.8 8 6.6 6.6z"/>',
  star: '<path d="m8 2 1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5z"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M3.6 12.4 5 11M11 5l1.4-1.4"/>',
  route: '<circle cx="3.5" cy="12.5" r="1.5"/><circle cx="12.5" cy="3.5" r="1.5"/><path d="M5 12.5h5a2.5 2.5 0 0 0 0-5H6a2.5 2.5 0 0 1 0-5h5"/>',
  tool: '<path d="M10.5 2a3 3 0 0 0-2.8 4L2.5 11.2l2.3 2.3L10 8.3a3 3 0 0 0 4-2.8l-1.8 1.8-1.9-.4-.4-1.9z"/>',
  mic: '<rect x="5.8" y="1.8" width="4.4" height="7.6" rx="2.2"/><path d="M3.4 7.6a4.6 4.6 0 0 0 9.2 0M8 12.2v2"/>',
  play: '<path d="M5 3v10l8-5z"/>',
  pause: '<path d="M5.5 3v10M10.5 3v10"/>',
  send: '<path d="M2.5 8 13.5 2.8 10.6 13.4 7.7 9z"/><path d="m7.7 9 5.8-6.2"/>',
  film: '<rect x="2" y="3" width="12" height="10" rx="1.6"/><path d="M5 3v10M11 3v10M2 6.3h3M2 9.7h3M11 6.3h3M11 9.7h3"/>',
  eye: '<path d="M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.9"/>',
  swap: '<path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13"/>',
  target: '<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.6"/>',
  shield: '<path d="M8 1.8 13 3.6v4c0 3.2-2 5.4-5 6.6-3-1.2-5-3.4-5-6.6v-4z"/><path d="m5.8 7.8 1.6 1.6 2.9-3"/>',
  factory: '<path d="M2 13.5v-7l3.6 2.2V6.5l3.6 2.2V6.5L12.8 9H14v4.5z"/><path d="M5 11.2h.1M8 11.2h.1M11 11.2h.1"/>',
  team: '<circle cx="8" cy="4" r="2"/><circle cx="3.4" cy="11.6" r="1.8"/><circle cx="12.6" cy="11.6" r="1.8"/><path d="M7 5.8 4.3 10M9 5.8l2.7 4.2M5.2 11.6h5.6"/>',
  temp: '<path d="M6.300 9.200V3.500a1.700 1.700 0 0 1 3.400 0v5.700a3 3 0 1 1-3.400 0z"/><path d="M8 6.500v5"/>',
  snow: '<path d="M8 1.8v12.4M2.6 4.9l10.8 6.2M13.4 4.9 2.6 11.1M6.3 2.8 8 4.4l1.7-1.6M6.3 13.2 8 11.6l1.7 1.6"/>',
  fan: '<circle cx="8" cy="8" r="1.3"/><path d="M8 6.7C6 4.6 6.6 2 8.4 2c1.9 0 2.2 2.6.6 4.9M9.1 8.7c2.8-.7 4.8 1.1 3.9 2.7-1 1.6-3.3.6-4.5-2M6.9 8.7c-.8 2.8-3.4 3.6-4.3 2-1-1.6 1-3.1 3.9-3"/>',
  leaf: '<path d="M3 13c0-6 3-9.500 10-10 .3 7-3 10-8 9.200"/><path d="M3 13.500 8.500 7.500"/>',
  air: '<path d="M2 5.500h7.500a1.800 1.800 0 1 0-1.700-2.400M2 8.200h10a1.800 1.800 0 1 1-1.700 2.400M2 10.900h4.800a1.500 1.500 0 1 1-1.400 2"/>',
  power: '<path d="M8 2v5.500M4.700 4.200a5 5 0 1 0 6.600 0"/>',
  doc: '<path d="M4 1.8h5.5L12.5 5v9.2H4z"/><path d="M9.5 1.8V5h3M6 8h4.5M6 10.5h4.5"/>',
};
export const ic = (n, cls = '') => `<svg class="${cls}" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;

const COLORS = ['#3b5bfd', '#14a05a', '#d98a00', '#7c5cff', '#e0433b', '#0e7490', '#be185d', '#4d7c0f', '#9a3412', '#334155'];
export const avatar = (name, size = 22) => {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="av" style="background:${COLORS[h % COLORS.length]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc(initials(name))}</span>`;
};

export function toast(msg, action) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${msg}</span>` + (action ? `<button>${action.label}</button>` : '');
  if (action) el.querySelector('button').onclick = () => { action.run(); el.remove(); };
  box.appendChild(el);
  setTimeout(() => el.remove(), action ? 6000 : 3200);
  while (box.children.length > 3) box.firstChild.remove();
}

const overlay = () => document.getElementById('overlay');
export function closeOverlay() { const o = overlay(); o.className = ''; o.innerHTML = ''; }
export function openOverlay(html) {
  const o = overlay();
  o.innerHTML = html; o.className = 'on';
  o.onclick = (e) => { if (e.target === o) closeOverlay(); };
  return o;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && overlay().className) closeOverlay(); });

// ⌘K command palette. items: [{group,label,hint,run}]
export function palette(getItems) {
  const o = openOverlay(`<div class="pal" role="dialog" aria-label="Command menu"><input placeholder="Type a command or search jobs, customers, people…" aria-label="Search"><ul></ul></div>`);
  const input = o.querySelector('input');
  const ul = o.querySelector('ul');
  let sel = 0, items = [];
  const draw = () => {
    items = getItems(input.value.trim().toLowerCase()).slice(0, 40);
    let g = '';
    ul.innerHTML = items.map((it, i) => {
      const head = it.group !== g ? `<div class="grp">${(g = it.group)}</div>` : '';
      return head + `<li data-i="${i}" class="${i === sel ? 'on' : ''}">${it.icon ? ic(it.icon) : ''}<span>${esc(it.label)}</span><small>${esc(it.hint || '')}</small></li>`;
    }).join('') || '<div class="grp">No results</div>';
  };
  input.oninput = () => { sel = 0; draw(); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && items[sel]) { closeOverlay(); items[sel].run(); }
    ul.querySelector('li.on')?.scrollIntoView({ block: 'nearest' });
  };
  ul.onclick = (e) => { const li = e.target.closest('li'); if (li) { closeOverlay(); items[+li.dataset.i].run(); } };
  draw();
  input.focus();
}
