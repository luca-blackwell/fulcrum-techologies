import test from 'node:test';
import assert from 'node:assert/strict';
import { part } from '../src/range.js';

const ask = (range, more = {}) => part(new Request('https://x.test/a.mp4', { headers: { ...(range && { range }), ...more } }), new Response('0123456789', { headers: { etag: '"a"', 'content-type': 'video/mp4' } }));

test('a clip is served in parts when the browser asks', async () => {
  for (const [range, status, body, where] of [['bytes=0-', 206, '0123456789', 'bytes 0-9/10'], ['bytes=2-4', 206, '234', 'bytes 2-4/10'], ['bytes=-3', 206, '789', 'bytes 7-9/10'], ['bytes=8-99', 206, '89', 'bytes 8-9/10'], ['bytes=10-', 416, '', 'bytes */10'], [null, 200, '0123456789', null], ['bytes=-', 200, '0123456789', null], ['bytes=0-1,4-5', 200, '0123456789', null]]) {
    const r = await ask(range); assert.equal(r.status, status, range); assert.equal(await r.text(), body); assert.equal(r.headers.get('content-range'), where); assert.equal(r.headers.get('content-type'), 'video/mp4');
  }
  assert.equal((await ask('bytes=0-1', { 'if-range': '"old"' })).status, 200);
});
