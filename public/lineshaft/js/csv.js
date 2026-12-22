// Read someone's own order list, in their browser. The file is never uploaded:
// there is no code here, or anywhere in the demo, that sends it.
//
// Real files are messy: title rows, totals, odd column names, European numbers,
// three ways to write a date. Columns are found by their name and then checked
// against what is in them, so "Delivery address" is never taken for a date.
import { MODELS } from './data.js';

export const LIMITS = { bytes: 5 * 1024 * 1024, rows: 60 };

// ---------------------------------------------------------------- text to rows
export function decode(bytes) {
  const b = new Uint8Array(bytes);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

function split(text, sep, quotes) {
  const rows = []; let row = [], cell = '', q = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (quotes && c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === sep) endCell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; endCell(); rows.push(row); row = []; }
    else cell += c;
  }
  if (cell || row.length) { endCell(); rows.push(row); }
  return { rows: rows.filter((r) => r.some(Boolean)), open: q };
}

export function parseCSV(input) {
  let text = String(input).replace(/^\ufeff/, ''), sep = null;
  const told = /^"?sep=(.)"?\r?\n?/i.exec(text); // Excel's own hint
  if (told) { sep = told[1]; text = text.slice(told[0].length); }
  if (!sep) {
    // The separator that cuts the most lines into the same number of cells.
    const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim()).slice(0, 30).map((l) => l.replace(/"[^"]*"/g, ''));
    const score = (s) => { const n = lines.map((l) => l.split(s).length - 1).filter(Boolean), by = new Map(); n.forEach((k) => by.set(k, (by.get(k) || 0) + 1)); return Math.max(0, ...[...by].map(([k, c]) => c * 100 + k)); };
    sep = ['\t', ';', '|', ','].map((s) => [s, score(s)]).sort((a, b) => b[1] - a[1])[0][0];
  }
  let r = split(text, sep, true);
  if (r.open) r = split(text, sep, false); // a stray quote must not swallow the rest of the file
  return Object.assign(r.rows, { euro: sep === ';' });
}

// ---------------------------------------------------------------- numbers and dates
// "1,200", "$1.234,50", "5 pcs", "(300)". Cells from Excel are already numbers.
export function number(s, euro = false) {
  if (typeof s === 'number') return s;
  const text = String(s ?? '').trim(), m = /\d[\d.,'\u00a0\u202f ]*/.exec(text);
  if (!m) return NaN;
  let n = m[0].replace(/['\u00a0\u202f ]/g, '').replace(/[.,]+$/, '');
  const dot = n.lastIndexOf('.'), comma = n.lastIndexOf(',');
  const many = (c) => n.indexOf(c) !== n.lastIndexOf(c);
  let decimal = euro ? ',' : '.';
  if (dot >= 0 && comma >= 0) decimal = dot > comma ? '.' : ',';
  else if (dot >= 0) decimal = many('.') || (euro && /^\d{1,3}\.\d{3}$/.test(n)) ? ',' : '.';
  else if (comma >= 0) decimal = many(',') || (!euro && /^\d{1,3},\d{3}$/.test(n)) ? '.' : ',';
  n = n.split(decimal === '.' ? ',' : '.').join('').replace(',', '.');
  const before = text.slice(0, m.index);
  return parseFloat(n) * (/^[^\p{L}\d]*[-\u2212(][^\p{L}\d]*$/u.test(before) ? -1 : 1);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const day = (y, m, d) => { const t = Date.UTC(y < 100 ? 2000 + y : y, m - 1, d), x = new Date(t); return m >= 1 && m <= 12 && x.getUTCDate() === d && x.getUTCMonth() === m - 1 ? t : NaN; };
export function date(s, dayFirst = false) {
  if (typeof s === 'number') return s > 20000 && s < 80000 ? (Math.floor(s) - 25569) * 864e5 : NaN; // Excel counts days
  const text = String(s ?? '').trim().toLowerCase(); let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text))) return day(+m[1], +m[2], +m[3]);
  if ((m = /^(20\d\d)(\d\d)(\d\d)$/.exec(text))) return day(+m[1], +m[2], +m[3]);
  if (/^[2-7]\d{4}$/.test(text)) return date(Number(text));
  const year = new Date().getFullYear();
  if ((m = /(?:^|\s)(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?(?![\d.])/.exec(text))) return dayFirst ? day(+(m[3] ?? year), +m[2], +m[1]) : day(+(m[3] ?? year), +m[1], +m[2]);
  const month = MONTHS.findIndex((x) => new RegExp(`(^|[^a-z])${x}[a-z]*`).test(text)) + 1;
  if (!month) return NaN;
  const y = /\b(\d{4})\b/.exec(text), nums = text.replace(y?.[0] ?? ' ', ' ').match(/\d{1,2}/g);
  return nums ? day(y ? +y[1] : nums[1] != null ? +nums[1] : year, month, +nums[0]) : NaN;
}
// 13/02 can only be day first and 02/13 only month first. If nothing tells, assume US.
function dayFirst(cells, euro) {
  for (const c of cells) { const m = /(?:^|\s)(\d{1,2})([-/.])(\d{1,2})(?!\d)/.exec(String(c)); if (!m || /^\d{4}/.test(String(c))) continue; if (+m[1] > 12) return true; if (+m[3] > 12) return false; if (m[2] === '.') return true; }
  return euro;
}

// ---------------------------------------------------------------- which column is what
// Best names first. Each one is matched as whole words.
const NAMES = {
  qty: ['qty', 'quantity', 'order qty', 'units', 'pieces', 'pcs', 'ordered', 'count', 'no of units', 'cantidad', 'menge'],
  due: ['due', 'deadline', 'required', 'needed', 'promise', 'promised', 'delivery', 'deliver', 'ship', 'ship by', 'date'],
  customer: ['customer', 'client', 'buyer', 'account', 'company', 'sold to', 'ship to', 'name'],
  product: ['product', 'item', 'description', 'sku', 'part', 'model', 'article', 'material'],
  value: ['order value', 'total', 'amount', 'value', 'revenue', 'line total', 'net', 'unit price', 'price', 'each'],
};
const words = (h) => ' ' + String(h).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
const isTotal = (r) => /^(sub|grand)?\s*-?total\b/i.test(String(r.find((c) => c !== '') ?? ''));

function columns(head, body, euro) {
  const width = Math.max(head?.length || 0, ...body.map((r) => r.length)), at = (i) => body.map((r) => r[i]).filter((c) => c != null && c !== '');
  const share = (i, f) => { const c = at(i); return c.length ? c.filter(f).length / c.length : 0; };
  const isDate = (i) => { const f = dayFirst(at(i), euro); return share(i, (c) => Number.isFinite(date(c, f))) >= 0.5; };
  const isNumber = (i) => share(i, (c) => Number.isFinite(number(c, euro))) >= 0.5;
  const isText = (i) => share(i, (c) => /\p{L}/u.test(String(c))) >= 0.5;
  const fits = { qty: isNumber, due: isDate, value: isNumber, customer: (i) => at(i).length > 0, product: (i) => at(i).length > 0 };
  const col = {}, used = new Set(), take = (k, i) => { if (i >= 0) { col[k] = i; used.add(i); } };
  const free = (f) => { for (let i = 0; i < width; i++) if (!used.has(i) && f(i)) return i; return -1; };
  if (head) {
    const names = head.map(words);
    for (const [k, list] of Object.entries(NAMES)) for (const nm of list) {
      const i = names.findIndex((h, j) => !used.has(j) && h.includes(` ${nm} `) && fits[k](j) && !(k === 'due' && /order date|created|placed/.test(h)) && !(k === 'customer' && /\b(id|no|number|code)\b/.test(h)));
      if (i >= 0) { take(k, i); break; }
    }
    return col;
  }
  // No headings at all: go by what the cells look like.
  take('due', free(isDate)); take('customer', free(isText)); take('product', free(isText)); take('qty', free((i) => isNumber(i) && !isText(i)));
  return col;
}

// ---------------------------------------------------------------- rows to orders
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// What the list says, before it is fitted to the factory: { lines, products, skipped, over, names }.
export function readOrders(rows) {
  const euro = !!rows.euro;
  if (!rows.length) return { error: 'There is nothing in it.' };
  // Reports often start with a title. The headings are the row with the most names we know.
  let top = -1, col = null;
  rows.slice(0, 15).forEach((r, i) => {
    const c = columns(r, rows.slice(i + 1).filter((x) => !isTotal(x)), euro), n = Object.keys(c).length;
    if (c.qty != null && n > (col ? Object.keys(col).length : 0)) { col = c; top = i; }
  });
  if (!col) { const c = columns(null, rows, euro); if (c.qty != null && (c.customer != null || c.due != null)) { const typed = Number.isFinite(number(rows[0][c.qty], euro)); if (typed) col = c; } }
  if (!col) return { error: 'I couldn’t find a quantity column with numbers in it. Name one “Quantity”.' };

  const body = rows.slice(top + 1), first = dayFirst(body.map((r) => r[col.due] ?? ''), euro);
  const each = col.value != null && top >= 0 && / (each|unit price|price) /.test(words(rows[top][col.value])) && !/ total /.test(words(rows[top][col.value]));
  const lines = []; let skipped = 0;
  for (const r of body) {
    if (isTotal(r)) continue;
    const qty = number(r[col.qty], euro);
    if (!(qty > 0) || qty > 1e9) { skipped++; continue; }
    const money = col.value != null ? number(r[col.value], euro) : NaN;
    lines.push({ customer: clean(r[col.customer], 40) || `Order ${lines.length + 1}`, product: clean(r[col.product], 40) || 'Product', qty: Math.max(1, Math.round(qty)), t: col.due != null ? date(r[col.due], first) : NaN, value: each ? money * qty : money });
  }
  if (!lines.length) return { error: 'No row has a quantity above zero.' };
  // Too many for one week: keep the ones due first.
  const over = Math.max(0, lines.length - LIMITS.rows);
  if (over) { lines.sort((a, b) => (Number.isFinite(a.t) ? a.t : Infinity) - (Number.isFinite(b.t) ? b.t : Infinity) || 0); lines.length = LIMITS.rows; }
  const names = Object.fromEntries(Object.entries(col).sort((a, b) => a[1] - b[1]).map(([k, i]) => [k, top >= 0 ? clean(rows[top][i], 30) : `column ${i + 1}`]));
  return { lines, products: [...new Set(lines.map((l) => l.product))], skipped, over, names };
}

// Turn lines into orders for the week whose Monday begins at `from` (clock
// minutes, midnight). `size` is how many pumps the whole list may add up to, and
// the first and last due dates land on working days `days[0]` and `days[1]`.
export function toOrders(read, from, size, days) {
  const { lines, products } = read, total = lines.reduce((s, l) => s + l.qty, 0), scale = Math.min(1, size / total);
  const ts = lines.map((l) => l.t).filter(Number.isFinite), lo = Math.min(...ts), hi = Math.max(...ts);
  return lines.map((l, i) => {
    // Dates keep their order and spacing.
    const f = !Number.isFinite(l.t) ? (i + 1) / lines.length : hi > lo ? (l.t - lo) / (hi - lo) : 1;
    const work = days[0] + Math.round(f * (days[1] - days[0])), d = work + 2 * Math.floor(work / 5);
    const value = l.value > 0 ? l.value : l.qty * 180;
    return {
      id: 'YO-' + (1001 + i), customer: l.customer, city: l.product, product: l.product, asked: l.qty, model: products.indexOf(l.product) % MODELS.length,
      qty: Math.max(1, Math.min(60, Math.round(l.qty * scale))), due: from + d * 1440 + 17 * 60, pen: Math.max(150, Math.min(20000, value * 0.03)), release: from + 360,
    };
  });
}

export const SAMPLE = `Customer,Product,Quantity,Due date,Order value
Hartwell Hospital,Valve kit A,40,2026-01-12,$18400
Junction Brewery,Valve kit B,25,2026-01-12,$9900
City of Mesa,Large valve,18,2026-01-13,$31500
Orchard Foods,Valve kit A,60,2026-01-13,$27600
Delta Paper,Valve kit B,35,2026-01-14,$13800
Bayline Shipping,Large valve,22,2026-01-14,$38500
Hartwell Hospital,Valve kit B,30,2026-01-15,$11900
Copper State Mining,Large valve,28,2026-01-15,$49000
Juniper Schools,Valve kit A,20,2026-01-16,$9200
Orchard Foods,Valve kit B,45,2026-01-16,$17800
`;
