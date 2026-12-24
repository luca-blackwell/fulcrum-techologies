// The example conversations: each one must run to its end on the live schedule,
// book what it says it books, and never name an amount without a source.
import './page.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../../public/corva/js/data.js';
import { agentFor } from '../../public/corva/js/ai/brain.js';
import { DOCS } from '../../public/corva/js/ai/kb.js';
import { TALKS } from '../../public/corva/js/ai/talks.js';
import { playLine, fits } from '../../public/corva/js/ai/chat-ui.js';

D.load();
const agent = (kind) => agentFor({ who: kind === 'client' ? 'c1' : null, phone: kind === 'phone' });
const all = Object.entries(TALKS).flatMap(([kind, list]) => list.map((t) => [kind, t]));

test('every example conversation runs to its end, with a source for every amount', () => {
  for (const [kind, t] of all) D.sandbox(() => {
    const a = agent(kind), known = [DOCS.map((d) => d.text), D.db.jobs.map((j) => j.price), D.db.quotes.map((q) => q.total)];
    let last; for (const l of t.lines) { assert.ok(fits(a, l), `${t.title}: ran out of times at "${l.me}"`); last = playLine(a, l); known.push(last.trace.tools.map((x) => x.raw), last.trace.facts || []); assert.ok(last.say.length > 20 && !/undefined|null|NaN/.test(last.say), last.say);
      const facts = JSON.stringify(known).replace(/,(?=\d{3})/g, ''); for (const m of last.say.match(/\$[\d,]+/g) || []) assert.ok(facts.includes(m.slice(1).replace(/,/g, '')), `${t.title}: ${m}`); }
  });
});

test('the visit it books is the time it said it was holding', () => {
  for (const [kind, id] of [['visitor', 'warm'], ['visitor', 'have'], ['phone', 'friday']]) D.sandbox(() => {
    const a = agent(kind), said = TALKS[kind].find((t) => t.id === id).lines.map((l) => playLine(a, l)), time = /\w+day at [\d:]+ [AP]M/;
    assert.ok(said.at(-1).card.job); assert.equal(said.at(-1).say.match(time)[0], said.at(-2).say.match(time)[0]);
  });
});

test('nobody can type to an assistant', () => {
  for (const f of ['ai/chat-ui.js', 'ai/field-help.js', 'ai/p-desk.js', 'portal-chat.js', 'sales/p-leads.js']) assert.doesNotMatch(readFileSync(new URL(`../../public/corva/js/${f}`, import.meta.url), 'utf8'), /<(input|textarea|form)/, f);
});
