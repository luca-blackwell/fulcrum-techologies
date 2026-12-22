// Just enough of the Excel format to read cell values. An .xlsx file is a zip of
// XML files, and browsers can already unzip. Loaded only when someone drops one.
const MAX = 40 * 1024 * 1024, MAX_ROWS = 5000, MAX_COLS = 200; // a tiny zip can unpack into something huge

async function inflate(bytes) {
  const out = [], reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > MAX) { reader.cancel(); throw new Error('too big'); } out.push(value); }
  return new Uint8Array(await new Blob(out).arrayBuffer());
}

function unzip(buffer) {
  const v = new DataView(buffer), b = new Uint8Array(buffer), files = new Map();
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('damaged');
    const size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    files.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), { method: v.getUint16(p + 10, true), size, at });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name); if (!f) return '';
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), data = b.subarray(from, from + f.size);
    return new TextDecoder().decode(f.method === 8 ? await inflate(data) : data);
  };
}

const plain = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h || d ? String.fromCodePoint(Math.min(0x10ffff, parseInt(h || d, h ? 16 : 10))) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n] ?? m));
const attr = (tag, name) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? plain(m[1]) : ''; };
const texts = (xml) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => plain(m[1])).join('');
const column = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function sheet(xml, shared) {
  const rows = [];
  for (const [, inner] of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?<!\/)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const row = [];
    for (const [, tag, body = ''] of inner.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(tag || '', 'r'), i = ref ? column(ref) : row.length, type = attr(tag || '', 't');
      if (i < 0 || i >= MAX_COLS) continue;
      const raw = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
      let val = '';
      if (type === 's') val = shared[Number(raw)] ?? ''; else if (type === 'inlineStr') val = texts(body);
      else if (raw != null && type !== 'e') val = type === 'str' || type === 'd' ? plain(raw) : Number(raw);
      row[i] = typeof val === 'string' ? val.trim() : val;
    }
    const full = Array.from(row, (c) => c ?? '');
    if (full.some((c) => c !== '')) rows.push(full);
    if (rows.length >= MAX_ROWS) break;
  }
  return rows;
}

// Every visible sheet, in order, as rows of text and numbers.
export async function readXLSX(buffer) {
  const file = unzip(buffer), book = await file('xl/workbook.xml'), rels = await file('xl/_rels/workbook.xml.rels');
  const shared = [...(await file('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]));
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(([t]) => [attr(t, 'Id'), attr(t, 'Target')])), out = [];
  for (const [tag] of book.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)) {
    if (/hidden/i.test(attr(tag, 'state'))) continue;
    const to = target.get(attr(tag, '\\w+:id')) || ''; if (!to) continue;
    out.push(sheet(await file(to.startsWith('/') ? to.slice(1) : 'xl/' + to), shared));
  }
  if (!out.length) throw new Error('no sheets');
  return out;
}
