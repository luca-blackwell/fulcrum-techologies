// The sums behind the numbers page. Rows are { day, what, did, n }, days are "2026-12-23".
import { DEMOS } from '../js/kinds.js';

const DAY = 86400000;
export const iso = (t) => new Date(t).toISOString().slice(0, 10);

/** Every day of the period, today last. `days` 0 means since the first count. */
export function period(rows, days, now = Date.now()) {
  const today = Date.parse(iso(now));
  const from = days ? today - (days - 1) * DAY : rows.length ? Math.min(today, Date.parse(rows[0].day)) : today;
  return Array.from({ length: (today - from) / DAY + 1 }, (_, i) => iso(from + i * DAY));
}

export function sums(rows, list) {
  const inside = rows.filter((r) => r.day >= list[0] && r.day <= list.at(-1));
  const add = (test) => inside.reduce((s, r) => s + (test(r) ? r.n : 0), 0);
  const of = (what, did) => add((r) => r.what === what && r.did === did);
  const all = (did) => add((r) => r.what in DEMOS && r.did === did);
  const demos = Object.keys(DEMOS).map((id) => ({ id, name: DEMOS[id], open: of(id, 'open'), tour: of(id, 'tour'), end: of(id, 'end'), alone: of(id, 'alone'), talk: of(id, 'talk') }));
  const perDay = new Map(list.map((d) => [d, 0]));
  for (const r of inside) if (r.what in DEMOS && r.did === 'open') perDay.set(r.day, perDay.get(r.day) + r.n);
  return { visits: of('home', 'open'), sent: of('home', 'sent'), open: all('open'), end: all('end'), demos, days: [...perDay] };
}
