// Read someone's own order list, in their browser. The file is never uploaded:
// there is no code here, or anywhere in the demo, that sends it.
import { MODELS } from './data.js';

export const LIMITS = { bytes: 512 * 1024, rows: 60 };
const NAMES = {
  customer: ['customer', 'client', 'account', 'company', 'buyer', 'ship to', 'name'],
  product: ['product', 'item', 'sku', 'part', 'model', 'description'],
  qty: ['qty', 'quantity', 'units', 'pieces', 'pcs', 'count'],
  due: ['due', 'delivery', 'deliver', 'ship', 'deadline', 'needed', 'date'],
  value: ['value', 'total', 'amount', 'price', 'revenue'],
};

export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  const first = text.slice(0, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n'));
  const sep = ['\t', ';', ','].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
const number = (s) => { const n = parseFloat(String(s ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : NaN; };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

// Turn rows into orders for the week whose Monday begins at `from` (clock minutes, midnight).
export function toOrders(rows, from) {
  if (rows.length < 2) return { error: 'I need a header row and at least one order.' };
  const head = rows[0].map((h) => h.toLowerCase()), col = {}, used = new Set();
  for (const [k, names] of Object.entries(NAMES)) {
    for (const nm of names) { const i = head.findIndex((h, j) => !used.has(j) && h.includes(nm)); if (i >= 0) { col[k] = i; used.add(i); break; } }
  }
  if (col.qty == null) return { error: 'I couldn’t find a quantity column. Name one “quantity”.' };
  const body = rows.slice(1), products = [];
  let skipped = 0;
  const parsed = [];
  for (const r of body) {
    const qty = Math.round(number(r[col.qty]));
    if (!(qty > 0)) { skipped++; continue; }
    if (parsed.length >= LIMITS.rows) { skipped++; continue; }
    const product = clean(r[col.product], 40) || 'Product';
    if (!products.includes(product)) products.push(product);
    const t = col.due != null ? Date.parse(r[col.due]) : NaN;
    parsed.push({ customer: clean(r[col.customer], 40) || `Order ${parsed.length + 1}`, product, qty, t, value: col.value != null ? number(r[col.value]) : NaN });
  }
  if (!parsed.length) return { error: 'No rows had a quantity above zero.' };
  // Keep the shape of the list but fit it to this factory: total work and dates are scaled to a full week.
  const total = parsed.reduce((s, p) => s + p.qty, 0), scale = Math.min(1, 330 / total);
  const ts = parsed.map((p) => p.t).filter(Number.isFinite), lo = Math.min(...ts), hi = Math.max(...ts);
  const orders = parsed.map((p, i) => {
    const f = Number.isFinite(p.t) && hi > lo ? (p.t - lo) / (hi - lo) : (i + 1) / parsed.length;
    const day = 3 + Math.round(f * 6), d = day + 2 * Math.floor(day / 5); // working days from Thursday on
    const value = Number.isFinite(p.value) && p.value > 0 ? p.value : p.qty * 180;
    return {
      id: 'YO-' + (1001 + i), customer: p.customer, city: p.product, product: p.product, model: products.indexOf(p.product) % MODELS.length,
      qty: Math.max(2, Math.min(60, Math.round(p.qty * scale))), due: from + d * 1440 + 17 * 60, pen: Math.max(150, Math.min(20000, value * 0.03)), release: from + 360,
    };
  });
  return { orders, products, skipped, scaled: scale < 1, columns: Object.fromEntries(Object.entries(col).map(([k, i]) => [k, rows[0][i]])) };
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
