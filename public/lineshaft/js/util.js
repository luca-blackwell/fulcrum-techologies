// Small helpers shared by every Lineshaft module.

// Seeded random numbers (mulberry32), so every run is reproducible.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
export const num = (n) => Math.round(n).toLocaleString('en-US');
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// “the grinder”, but “lathe 2”.
export const the = (name) => (/\d$/.test(name) ? name.toLowerCase() : 'the ' + name.toLowerCase());
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Wall minutes are counted from Monday 00:00 of the first week we keep records for.
export const dayName = (wall) => DAYS[((Math.floor(wall / 1440) % 7) + 7) % 7];
export function clock(wall) {
  const m = ((Math.floor(wall) % 1440) + 1440) % 1440, h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const when = (wall) => `${dayName(wall)} ${clock(wall)}`;
// The same, for dates that may be past this Sunday.
export function soon(wall, now) {
  const w = Math.floor(wall / 10080) - Math.floor(now / 10080);
  return (w === 1 ? 'next ' : w > 1 ? `in ${w} weeks, ` : '') + when(wall);
}
export function span(minutes) {
  const h = minutes / 60;
  if (h < 1) return `${Math.max(1, Math.round(minutes))} min`;
  if (h < 36) return `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`;
  return `${(h / 24).toFixed(1).replace('.0', '')} days`;
}
// The small layout: phones either way up, and tablets held upright. Same rule as in lineshaft.css.
export const compact = () => matchMedia('(max-width:900px),(max-height:500px)').matches;
