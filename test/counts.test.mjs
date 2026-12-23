// The visitor totals: what may be counted, who isn't a visitor, and the sums on
// the private page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { DEMOS, DEMO_STEPS } from '../public/js/kinds.js';
import { period, sums } from '../public/numbers/sums.js';

// src/ runs on Cloudflare, which brings this module itself.
registerHooks({ resolve: (name, ctx, next) => (name === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(name, ctx)) });
const { read, isBot } = await import('../src/counts.js');

test('only the few things we count are accepted', () => {
  assert.deepEqual(read('{"what":"corva","did":"end","who":"me"}'), { what: 'corva', did: 'end' });
  for (const id of Object.keys(DEMOS)) for (const did of DEMO_STEPS) assert.ok(read(JSON.stringify({ what: id, did })), `${id} ${did}`);
  for (const bad of ['', 'null', '[]', '{}', '{"what":"home","did":"sent"}', '{"what":"home","did":"end"}', '{"what":"constructor","did":"open"}', '{"what":"corva","did":"x"}', `{"what":"corva","did":"open","x":"${'y'.repeat(100)}"}`]) assert.equal(read(bad), null, bad);
});

test('search engines are not visitors', () => {
  for (const a of ['', null, 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'LinkedInBot/1.0', 'HeadlessChrome/140']) assert.ok(isBot(a), a);
  assert.ok(!isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1'));
});

test('sums keep to the period and fill the empty days', () => {
  const now = Date.parse('2026-12-23T15:00:00Z');
  const rows = [['2026-12-01', 'corva', 'open', 5], ['2026-12-17', 'corva', 'open', 2], ['2026-12-23', 'atlas', 'open', 3], ['2026-12-23', 'atlas', 'end', 1], ['2026-12-23', 'home', 'open', 9], ['2026-12-23', 'home', 'sent', 1]].map(([day, what, did, n]) => ({ day, what, did, n }));
  const week = period(rows, 7, now), s = sums(rows, week);
  assert.deepEqual([week.length, week[0], week.at(-1)], [7, '2026-12-17', '2026-12-23']);
  assert.deepEqual([s.visits, s.open, s.end, s.sent], [9, 5, 1, 1]);
  assert.deepEqual(s.days.map(([, n]) => n), [2, 0, 0, 0, 0, 0, 3]);
  assert.equal(period(rows, 0, now).length, 23);
  assert.equal(sums(rows, period(rows, 0, now)).open, 10);
  assert.equal(period([], 0, now).length, 1);
});

test('every demo with a guide is counted under its own name', () => {
  const where = { corva: 'corva/js/app.js', sentinel: 'sentinel/js/main.js', lineshaft: 'lineshaft/js/main.js', atlas: 'atlas/js/guide.js' };
  assert.deepEqual(Object.keys(where), Object.keys(DEMOS));
  for (const [id, file] of Object.entries(where)) {
    const at = new URL(`../public/${file}`, import.meta.url);
    assert.ok(existsSync(at) && readFileSync(at, 'utf8').includes(`id: '${id}'`), id);
  }
});
