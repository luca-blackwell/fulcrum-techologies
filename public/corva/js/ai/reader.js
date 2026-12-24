// Reads a supplier invoice the way a person does: find the row with the column
// titles, see which numbers stand under which title, and check the sums. It
// gets words with positions, which is what a scanner (OCR) gives, and it does
// not know in advance how any supplier lays out the page.

import { CATALOG, fmtDate } from '../data.js';

const money = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), round = (n) => Math.round(n * 100) / 100;
// Three suppliers, three layouts. Only used to draw the paper.
const LAYOUT = {
  'Johnstone Supply': { cols: [['Item', 40, 'sku'], ['Description', 130, 'name'], ['Qty', 352, 'q'], ['Unit price', 402, 'p'], ['Amount', 486, 'x']], no: 'Invoice no.', po: 'Your order', top: 40 },
  Graybar: { cols: [['Shipped', 40, 'q'], ['Catalog no.', 112, 'sku'], ['Product', 210, 'name'], ['Ext.', 400, 'x'], ['Net each', 482, 'p']], no: 'INV #', po: 'PO', top: 300 },
  Ferguson: { cols: [['Part', 40, 'sku'], ['Units', 142, 'q'], ['Each', 206, 'p'], ['Total', 280, 'x'], ['What', 370, 'name']], no: 'Document', po: 'Customer PO', top: 180 },
};
const jit = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return ((h >>> 3) % 5) - 2; };
export function paper(b) {
  const L = LAYOUT[b.supplier], out = [], put = (t, x, y, o = {}) => out.push({ t: String(t), x, y: y + jit(`${t}${x}`) * 0.5, w: String(t).length * (o.s || 11) * 0.56, s: 11, ...o });
  put(b.supplier, L.top === 40 ? 40 : L.top, 46, { s: 19, b: 1 }); put(L.no, 40, 88, { g: 1 }); put(b.no, 130, 88, { b: 1 }); put('Date', 40, 106, { g: 1 }); put(fmtDate(b.date), 130, 106); put(L.po, 300, 88, { g: 1 }); put(b.po, 400, 88, { b: 1 }); put('Bill to', 300, 106, { g: 1 }); put('Corva Facilities', 400, 106);
  L.cols.forEach(([t, x]) => put(t, x, 150, { b: 1 })); let y = 176, sub = 0;
  for (const l of b.lines) { const c = CATALOG.find((k) => k.sku === l.sku), ext = round(l.q * l.p); sub += ext; for (const [, x, k] of L.cols) put(k === 'sku' ? l.sku.replace('0', b.supplier === 'Ferguson' ? 'O' : '0') : k === 'name' ? c.name.split(',')[0].slice(0, 26) : k === 'q' ? l.q : k === 'p' ? money(l.p) : money(ext), x, y); y += 24; }
  y += 14; const line = (n, v, o) => { put(n, 330, y, { g: 1 }); put(money(v), 486, y, o); y += 20; }; const tax = round((sub + b.freight) * b.taxRate); line('Subtotal', sub); if (b.freight) line('Freight', b.freight); line('Sales tax 8.25%', tax); line('Total due', sub + b.freight + tax, { b: 1 });
  return { words: out, h: y + 20 };
}

const HEAD = { sku: /^(item|catalog no\.?|part|sku|code)$/i, name: /^(description|product|what|details)$/i, q: /^(qty|quantity|shipped|units|pcs)$/i, p: /^(unit price|net each|each|price|rate)$/i, x: /^(amount|ext\.?|extended|total|line total)$/i };
const num = (t) => (/^\$?[\d,]+(\.\d+)?$/.test(t) ? +t.replace(/[$,]/g, '') : null);
export function dist(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
export function read(words) {
  const t0 = performance.now(), rows = []; for (const w of words.slice().sort((a, b) => a.y - b.y)) { const r = rows.at(-1); if (r && Math.abs(r.y - w.y) < 6) { r.w.push(w); r.y = (r.y * (r.w.length - 1) + w.y) / r.w.length; } else rows.push({ y: w.y, w: [w] }); }
  const tag = (w, as, note) => ({ ...w, as, note }), boxes = [], next = (r, w) => r.w.filter((o) => o.x > w.x).sort((a, b) => a.x - b.x)[0], out = { lines: [], fixes: [] };
  const head = rows.map((r) => ({ r, k: Object.entries(HEAD).map(([k, re]) => [k, r.w.find((w) => re.test(w.t.trim()))]).filter((x) => x[1]) })).sort((a, b) => b.k.length - a.k.length)[0], at = rows.indexOf(head.r), left = Object.fromEntries(head.k.map(([k, w]) => [k, w.x]));
  boxes.push(...head.k.map(([k, w]) => tag(w, 'head', k)));
  for (const r of rows.slice(0, at)) for (const w of r.w) { const v = next(r, w); if (!v) continue; if (/^(invoice|inv|document)/i.test(w.t) && !out.no) { out.no = v.t; boxes.push(tag(v, 'no')); } if (/^(your order|po$|customer po|purchase)/i.test(w.t) && !out.po) { out.po = v.t; boxes.push(tag(v, 'po')); } }
  out.supplier = words.reduce((a, w) => (w.s > (a?.s || 0) ? w : a), null)?.t; let foot = false;
  for (const r of rows.slice(at + 1)) {
    const lab = r.w.find((w) => /subtotal|freight|shipping|tax|total/i.test(w.t));
    if (lab) { foot = true; const v = next(r, lab), k = /sub/i.test(lab.t) ? 'sub' : /freight|ship/i.test(lab.t) ? 'freight' : /tax/i.test(lab.t) ? 'tax' : 'total'; if (v) { out[k] = num(v.t); boxes.push(tag(v, k)); } continue; }
    if (foot) continue; const l = {}; for (const w of r.w) { const k = Object.entries(left).sort((a, b) => Math.abs(a[1] - w.x) - Math.abs(b[1] - w.x))[0][0]; l[k] = k === 'sku' || k === 'name' ? w.t : num(w.t); boxes.push({ ...tag(w, k), line: out.lines.length }); }
    const best = CATALOG.map((c) => [dist(c.sku, l.sku || ''), c]).sort((a, b) => a[0] - b[0])[0]; if (best[0] && best[0] <= 2) out.fixes.push(`${l.sku} read as ${best[1].sku}`); l.raw = l.sku; l.sku = best[0] <= 2 ? best[1].sku : null; l.ok = Math.abs(l.q * l.p - l.x) < 0.02; out.lines.push(l);
  }
  out.freight ||= 0; const s = round(out.lines.reduce((a, l) => a + l.x, 0)); out.sums = [[out.lines.every((l) => l.ok), 'quantity times price gives every line total'], [Math.abs(s - out.sub) < 0.02, 'the lines add up to the subtotal'], [Math.abs(out.sub + out.freight + out.tax - out.total) < 0.02, 'subtotal, freight and tax give the total']];
  const good = out.sums.filter((x) => x[0]).length; out.conf = Math.max(0.3, 0.55 + 0.145 * good - out.fixes.length * 0.01); out.boxes = boxes; out.ms = performance.now() - t0; return out;
}

// Order, delivery and price list against the invoice. A line is only paid when
// all of them agree.
export const FREE_FREIGHT = { 'Johnstone Supply': 500 };
export function match(r, bill, db) {
  const po = db.pos.find((p) => p.id === r.po), issues = [], rows = r.lines.map((l) => {
    const c = CATALOG.find((k) => k.sku === l.sku), got = po?.lines.find((k) => k.sku === l.sku)?.qty ?? 0, list = c?.cost ?? 0, over = round(Math.max(0, l.p - list)), short = Math.max(0, l.q - got);
    if (over > 0.01) issues.push({ k: 'price', text: `${c.name}: ${money(l.p)} each, the agreed price is ${money(list)}`, usd: round(over * Math.min(l.q, got || l.q)) }); if (short) issues.push({ k: 'short', text: `${c.name}: billed ${l.q}, ${got} arrived`, usd: round(short * l.p) }); return { ...l, name: c?.name, got, list, bad: over > 0.01 ? 'p' : short ? 'q' : '' };
  });
  if (r.freight && r.sub >= (FREE_FREIGHT[r.supplier] ?? Infinity)) issues.push({ k: 'freight', text: `Freight of $${money(r.freight)}, but delivery is free above $${FREE_FREIGHT[r.supplier]}`, usd: r.freight });
  const same = db.bills.find((b) => b.id !== bill.id && b.supplier === r.supplier && ['paid', 'cleared'].includes(b.status) && b.po === r.po && JSON.stringify(b.lines.map((l) => [l.sku, l.q])) === JSON.stringify(r.lines.map((l) => [l.sku, l.q])));
  if (same) return { po, rows, same, issues: [{ k: 'twice', text: `Same order and same items as ${same.no}, which is already paid. Only the number is different`, usd: r.total }], claim: r.total };
  if (!po) issues.push({ k: 'po', text: `No order ${r.po} on record`, usd: r.total }); const net = issues.reduce((s, i) => s + i.usd, 0); return { po, rows, issues, claim: round(net * (1 + bill.taxRate)) };
}
export function letter(r, m) {
  const list = m.issues.map((i) => `- ${i.text}.`).join('\n');
  if (m.same) return `Hello,\n\nYour invoice ${r.no} looks like a second copy of ${m.same.no}, which we have already paid. Both are for ${r.po} with the same items.\n\nCould you cancel it, or tell us what it is for?\n\nDan Fischer\nCorva Facilities`;
  return `Hello,\n\nThank you for invoice ${r.no}. We compared it with ${r.po} and found this:\n\n${list}\n\nWith tax that is $${money(m.claim)}. Could you send a corrected invoice? We will pay the rest, $${money(r.total - m.claim)}, on the due date.\n\nDan Fischer\nCorva Facilities`;
}
export { money };
