// "Use your own orders": messy lists, the way they really arrive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { number, date, decode, SAMPLE } from '../../public/lineshaft/js/csv.js';
import { fromText, fromFile, ownWeek } from '../../public/lineshaft/js/own.js';
import { audit } from '../../public/lineshaft/js/audit.js';

const show = (r) => { assert.equal(r.error, undefined); return r.lines.map((l) => [l.customer, l.product, l.qty]); };
const days = (r) => r.lines.map((l) => (Number.isFinite(l.t) ? new Date(l.t).toISOString().slice(0, 10) : null));

test('numbers', () => {
  for (const [s, euro, n] of [['1,200', false, 1200], ['$1,234.50', false, 1234.5], ['1.234,50 €', true, 1234.5], ['1.200', true, 1200], ['12.125', false, 12.125], ['5 pcs', false, 5], ['x5', false, 5], ['No. 5', false, 5], ['5,5', false, 5.5], ['1 200', false, 1200], ['1,200,000', false, 1200000], ['-5', false, -5], ['(5)', false, -5], ['SO-12', false, 12], [7, false, 7]]) assert.equal(number(s, euro), n, String(s));
  for (const s of ['', 'abc', null, undefined, '-']) assert.ok(Number.isNaN(number(s)), String(s));
});

test('dates', () => {
  const y = new Date().getFullYear(), iso = (s, f) => { const t = date(s, f); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };
  for (const [s, f, d] of [['2026-01-12', false, '2026-01-12'], ['2026-01-12T10:00:00Z', false, '2026-01-12'], ['1/12/2026', false, '2026-01-12'], ['13/2/26', true, '2026-02-13'], ['12.02.2026', true, '2026-02-12'], ['Jan 12, 2026', false, '2026-01-12'], ['12-Jan-26', false, '2026-01-12'], ['Mon 12 January 2026', false, '2026-01-12'], ['20260112', false, '2026-01-12'], ['46034', false, '2026-01-12'], [46034.5, false, '2026-01-12'], ['1/12', false, `${y}-01-12`], ['31/31/2026', false, null], ['12 Main St', false, null], ['soon', false, null], ['', false, null]]) assert.equal(iso(s, f), d, String(s));
});

test('lists as people have them', () => {
  assert.deepEqual(show(fromText('Open orders\nPrinted 01/12/2026\n\nCustomer,Item,Qty,Due\nA,x,5,1/12/2026\nB,y,6,1/14/2026\nTotal,,11,')), [['A', 'x', 5], ['B', 'y', 6]], 'title and total rows');
  assert.deepEqual(show(fromText('sep=;\nCustomer;Qty\nA;5')), [['A', 'Product', 5]]);
  const eu = fromText('Customer;Quantity;Due\nA;1.200;13/02/2026\nB;300;02/03/2026'); assert.deepEqual(show(eu), [['A', 'Product', 1200], ['B', 'Product', 300]]); assert.deepEqual(days(eu), ['2026-02-13', '2026-03-02']);
  assert.equal(show(fromText('Customer,Product,Qty\nA,12" pipe,5\nB,"6"" valve",7\nC,"open,8\nD,z,9')).length, 4, 'a stray quote does not swallow the rest');
  assert.deepEqual(show(fromText('Client,Discount,Ordered\nA,10%,5\nB,0,6')), [['A', 'Product', 5], ['B', 'Product', 6]]);
  assert.deepEqual(days(fromText('Customer,Delivery address,Qty,Ship date\nA,12 Main St,5,2026-01-12')), ['2026-01-12']);
  assert.deepEqual(days(fromText('Order date,Customer,Qty,Due\n2025-12-01,A,5,2026-01-12')), ['2026-01-12']);
  assert.equal(fromText('Customer,Qty,Unit price\nA,100,$20').lines[0].value, 2000);
  assert.equal(fromText('Customer,Qty,Total price\nA,100,$20').lines[0].value, 20);
  assert.deepEqual(show(fromText('Customer, Product, Qty\n"Smith, Bob", "a, b", 5')), [['Smith, Bob', 'a, b', 5]]);
  assert.deepEqual(show(fromText('Customer|Qty\nA|5')), [['A', 'Product', 5]]);
  assert.deepEqual(show(fromText('Customer\tQty\rA\t5\rB\t6')), [['A', 'Product', 5], ['B', 'Product', 6]]);
  assert.deepEqual(show(fromText('orderQty,customerName\n5,A')), [['A', 'Product', 5]]);
  assert.deepEqual(show(fromText('Acme,Valve,5,2026-01-12\nBolt,Pump,6,2026-01-13')), [['Acme', 'Valve', 5], ['Bolt', 'Pump', 6]], 'no headings');
  assert.equal(fromText('Customer,Qty\nA,-5\nB,0\nC,abc\nD,4').skipped, 3);
  assert.deepEqual(show(fromText('constructor,Qty\n__proto__,5')), [['Order 1', 'Product', 5]]);
  for (const bad of ['', '   ', '\n\n', 'hello', 'a,b\n1,2', 'Customer,Qty', 'Customer,Qty\nA,0', '{"a":1}', '"""']) assert.ok(fromText(bad).error, JSON.stringify(bad));
  const many = fromText('Customer,Qty,Due\n' + Array.from({ length: 200 }, (_, i) => `C${i},5,2026-${i % 2 ? '03' : '01'}-${10 + (i % 18)}`).join('\n')); assert.equal(many.lines.length, 60); assert.equal(many.over, 140); assert.ok(days(many).every((d) => d < '2026-02'), 'the earliest are kept');
});

test('encodings and files that are not lists', async () => {
  assert.equal(decode(new Uint8Array([0x4d, 0xfc, 0x6c])), 'Mül'); assert.equal(decode(new TextEncoder().encode('\ufeffMül')).replace('\ufeff', ''), 'Mül');
  const file = (parts) => new Blob(parts);
  for (const f of [file([]), file(['PK\x03\x04junk']), file([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])]), file(['%PDF-1.7']), file([new Uint8Array([137, 80, 78, 71, 0, 0, 1])]), file([new Uint8Array(6e6)])]) assert.ok((await fromFile(f)).error);
});

test('every week starts on time and obeys the factory’s rules', () => {
  const lists = [SAMPLE, 'Customer,Qty\nA,1', 'Customer,Qty\nA,5000000', 'Customer,Qty,Due\n' + Array.from({ length: 60 }, (_, i) => `C${i},900,2026-01-12`).join('\n')];
  for (let s = 1; s <= 24; s++) lists.push('Customer,Product,Qty,Due\n' + Array.from({ length: 1 + (s * 7) % 60 }, (_, i) => `C${i},P${(i * s) % 7},${1 + (i * 31 + s * 17) % (s % 3 ? 400 : 12)},2026-01-${String(5 + (i * 13 + s) % 20).padStart(2, '0')}`).join('\n'));
  lists.forEach((l, i) => { const s = ownWeek(fromText(l)); assert.ok(s.plan.fees < 1, `list ${i} starts late: ${s.plan.fees}`); assert.deepEqual(audit(s.st, s.plan).bad, [], `list ${i}`); });
});
