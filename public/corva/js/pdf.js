// Invoices as real PDF files, written from scratch in the browser: no library,
// no server. Photos from the job go in as JPEGs, so the client gets the invoice
// and the proof of work in one file.
import { IND, fmtMoney, customer, person, site } from './data.js';

const WIN = { '€': 128, '‚': 130, '„': 132, '…': 133, '•': 149, '–': 150, '—': 151, '‘': 145, '’': 146, '“': 147, '”': 148, '™': 153 };
const enc = (s) => [...String(s)].map((c) => { const n = c.charCodeAt(0); return n < 256 ? c : WIN[c] ? String.fromCharCode(WIN[c]) : '?'; }).join('').replace(/[\\()]/g, (m) => '\\' + m);

function jpeg(dataUrl) {
  if (!dataUrl || !dataUrl.startsWith('data:image/jpeg')) return null;
  const bin = atob(dataUrl.split(',')[1]);
  for (let i = 2; i < bin.length - 9;) {
    if (bin.charCodeAt(i) !== 0xff) return null;
    const m = bin.charCodeAt(i + 1), len = (bin.charCodeAt(i + 2) << 8) + bin.charCodeAt(i + 3);
    if (m >= 0xc0 && m <= 0xc3) return { bin, h: (bin.charCodeAt(i + 5) << 8) + bin.charCodeAt(i + 6), w: (bin.charCodeAt(i + 7) << 8) + bin.charCodeAt(i + 8), comps: bin.charCodeAt(i + 9) };
    i += 2 + len;
  }
  return null;
}

export function invoicePdf(j) {
  const c = customer(j.customerId), s = site(j), tech = person(j.techId);
  const issued = new Date(j.paidAt ? Math.min(new Date(j.paidAt), new Date(j.start).getTime() + 86400000) : new Date(j.start).getTime() + 86400000);
  const due = new Date(issued.getTime() + 15 * 86400000);
  const d = (x) => new Date(x).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const ops = [];
  const T = (x, y, size, str, { bold = false, color = '0 0 0', right = false } = {}) => {
    const w = right ? width(str, size, bold) : 0;
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg ${(x - w).toFixed(1)} ${y} Td (${enc(str)}) Tj ET`);
  };
  const rect = (x, y, w, h, color) => ops.push(`${color} rg ${x} ${y} ${w} ${h} re f`);
  const line = (x1, y1, x2, y2, color = '0.88 0.88 0.9') => ops.push(`${color} RG 0.8 w ${x1} ${y1} m ${x2} ${y2} l S`);
  const grey = '0.45 0.45 0.48';

  // header
  rect(48, 718, 30, 30, '0.04 0.04 0.05');
  T(56.5, 726, 17, IND.company[0], { bold: true, color: '1 1 1' });
  T(88, 736, 14, IND.company, { bold: true });
  T(88, 722, 8.5, '1200 Congress Ave, Suite 400, Austin, TX 78701  ·  (512) 555-0100', { color: grey });
  T(564, 734, 22, 'Invoice', { bold: true, right: true });
  T(564, 718, 9, j.invoiceNo || 'Draft', { color: grey, right: true });
  line(48, 700, 564, 700);

  // meta
  const col = (x, y, label, lines) => { T(x, y, 7.5, label.toUpperCase(), { color: grey, bold: true }); lines.forEach((l, i) => T(x, y - 14 - i * 12, 9.5, l, { bold: i === 0 })); };
  col(48, 680, 'Bill to', [c.name, ...(c.contact !== c.name ? [c.contact] : []), s.address, c.email]);
  col(250, 680, 'Service', [`${j.title}`, `${j.id}  ·  ${d(j.start)}`, `${tech ? IND.Worker + ': ' + tech.name : ''}`, `${s.name}`]);
  col(440, 680, 'Dates', [`Issued ${d(issued)}`, `Due ${d(due)}`, 'Terms: Net 15']);

  // lines
  let y = 590;
  rect(48, y - 6, 516, 20, '0.96 0.96 0.97');
  T(56, y, 8, 'DESCRIPTION', { bold: true, color: grey }); T(380, y, 8, 'QTY', { bold: true, color: grey, right: true }); T(470, y, 8, 'RATE', { bold: true, color: grey, right: true }); T(556, y, 8, 'AMOUNT', { bold: true, color: grey, right: true });
  const rate = Math.max(5, Math.round(j.price * 0.78 / j.hours / 5) * 5), labor = Math.min(j.price, rate * j.hours), parts = j.price - labor;
  const rows = [[`${j.title}, labor`, `${j.hours} h`, fmtMoney(rate), fmtMoney(labor)], ['Parts and materials', '1', fmtMoney(parts), fmtMoney(parts)]];
  rows.forEach((r) => { y -= 24; T(56, y, 9.5, r[0]); T(380, y, 9.5, r[1], { right: true }); T(470, y, 9.5, r[2], { right: true }); T(556, y, 9.5, r[3], { right: true }); line(48, y - 8, 564, y - 8); });
  y -= 28; T(470, y, 9.5, 'Subtotal', { right: true, color: grey }); T(556, y, 9.5, fmtMoney(j.price), { right: true });
  y -= 22; T(470, y, 12, 'Total', { right: true, bold: true }); T(556, y, 12, fmtMoney(j.price), { right: true, bold: true });
  if (j.status === 'paid') { rect(48, y - 6, 150, 22, '0.91 0.97 0.93'); T(56, y, 9.5, `Paid by card${j.paidAt ? ', ' + new Date(j.paidAt).toLocaleDateString('en-US') : ''}`, { bold: true, color: '0.08 0.5 0.28' }); }
  else T(48, y, 9.5, `Pay online at portal.${IND.company.split(' ')[0].toLowerCase()}.example`, { color: grey });

  // proof of work
  const imgs = [];
  y -= 50;
  if (j.checkin || j.photos.length || j.signature) {
    T(48, y, 7.5, 'WORK COMPLETED', { bold: true, color: grey }); y -= 16;
    if (j.checkin) { T(48, y, 9, `Checked in ${new Date(j.checkin.t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} at GPS ${j.checkin.lat.toFixed(5)}, ${j.checkin.lng.toFixed(5)}`); y -= 13; }
    (j.checklist || []).forEach((k) => { T(48, y, 9, `${k.done ? '[x]' : '[ ]'}  ${k.t}`, { color: '0.25 0.25 0.28' }); y -= 12; });
    const notes = (j.notes || '').split('\n').filter(Boolean).slice(0, 4);
    notes.forEach((n) => { T(48, y, 9, n.length > 110 ? n.slice(0, 107) + '...' : n, { color: '0.25 0.25 0.28' }); y -= 12; });
    y -= 6;
    const pics = j.photos.map(jpeg).filter(Boolean).slice(0, 3);
    pics.forEach((p, i) => { const w = 160, h = Math.round(w * p.h / p.w); imgs.push(p); ops.push(`q ${w} 0 0 ${h} ${48 + i * 172} ${y - h} cm /Im${imgs.length} Do Q`); });
    if (pics.length) y -= Math.round(160 * pics[0].h / pics[0].w) + 14;
    const sig = jpeg(j.signature);
    if (sig && y > 80) { imgs.push(sig); ops.push(`q 140 0 0 60 48 ${y - 60} cm /Im${imgs.length} Do Q`); line(48, y - 62, 200, y - 62, '0.6 0.6 0.62'); T(48, y - 74, 8, `Signed on site by ${c.contact}`, { color: grey }); }
  }
  line(48, 52, 564, 52);
  T(48, 38, 8, `${IND.company}  ·  Questions about this invoice? billing@${IND.company.split(' ')[0].toLowerCase()}.example`, { color: grey });
  T(564, 38, 8, 'Made with Fulcrum', { color: grey, right: true });

  // assemble
  const objs = [];
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  const xo = imgs.map((_, i) => `/Im${i + 1} ${6 + i} 0 R`).join(' ');
  objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << ${xo} >> >> /Contents ${6 + imgs.length} 0 R >>`);
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  imgs.forEach((p) => objs.push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /${p.comps === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bin.length} >>\nstream\n${p.bin}\nendstream`));
  const content = ops.join('\n');
  objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (${enc('Invoice ' + (j.invoiceNo || j.id))}) /Producer (Fulcrum) >> >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  return new Blob([bytes], { type: 'application/pdf' });
}

// Helvetica widths (per 1000 units) for right-aligned text.
const HW = { ' ': 278, '$': 556, ',': 278, '.': 278, '-': 333, ':': 278, '/': 278, '#': 556, '(': 333, ')': 333, I: 278, i: 222, l: 222, j: 222, t: 278, f: 278, r: 333, m: 833, w: 722, M: 833, W: 944, A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, J: 500, K: 667, L: 556, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, X: 667, Y: 667, Z: 611, a: 556, b: 556, c: 500, d: 556, e: 556, g: 556, h: 556, k: 500, n: 556, o: 556, p: 556, q: 556, s: 500, u: 556, v: 500, x: 500, y: 500, z: 500 };
const width = (s, size, bold) => [...String(s)].reduce((a, c) => a + (HW[c] ?? 556) * (bold ? 1.05 : 1), 0) * size / 1000;

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
