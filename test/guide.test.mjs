// The guide's scripts: the same six steps in every demo, lines that fit two
// rows of subtitles, and a recording that matches the words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const STEPS = ['what', 'problem', 'does', 'decide', 'result', 'yours'];
// Sentinel is a longer story in chapters of its own (cfg.steps in main.js).
// It is the demo for engineers: she says the technical part, so it has no "Under the hood".
const OWN = { sentinel: ['what', 'find', 'track', 'pilot', 'heat', 'wind', 'spread', 'decide', 'update', 'radio', 'notice', 'face', 'proof', 'end'] };
const VOICE = 'bf_isabella:0.6+af_nicole:0.4@0.92'; // the same as VOICE in tools/guide-voice/record.py
const root = new URL('../public/', import.meta.url);
const demos = readdirSync(root).filter((d) => existsSync(new URL(`${d}/guide/script.json`, root)));

test('at least one demo has a guide', () => assert.ok(demos.length));

for (const demo of demos) {
  const dir = new URL(`${demo}/guide/`, root);
  const { steps } = JSON.parse(readFileSync(new URL('script.json', dir)));
  const order = OWN[demo] || STEPS;
  const lines = order.flatMap((s) => (steps[s]?.lines || []).map((text, i) => [`${s}-${i + 1}`, text]));

  test(`${demo}: its steps, short lines, a note for engineers`, () => {
    assert.deepEqual(Object.keys(steps), order);
    for (const s of order) assert.ok(steps[s].lines.length && (OWN[demo] || steps[s].hood), s);
    for (const [k, t] of lines) assert.ok(t.length <= 78, `${k} is ${t.length} characters`);
    const words = lines.reduce((n, [, t]) => n + t.split(' ').length, 0);
    const most = OWN[demo] ? 1700 : 420;
    assert.ok(words <= most, `${words} words is more than ${most}`);
  });

  for (const name of readdirSync(dir).filter((f) => statSync(new URL(f, dir)).isDirectory())) {
    test(`${demo}: ${name} was recorded from the current script`, () => {
      const v = JSON.parse(readFileSync(new URL(`${name}/voice.json`, dir))).lines;
      assert.deepEqual(Object.keys(v), lines.map(([k]) => k));
      for (const [k, t] of lines) {
        const { hash, words, dur, mouth } = v[k];
        assert.equal(hash, createHash('sha256').update(`2|${VOICE}|${t}`).digest('hex').slice(0, 12), `${k}: run tools/guide-voice/record.py`);
        assert.equal(words.length, t.split(' ').length, k);
        assert.ok(words.every((x, i) => x < dur && (!i || x >= words[i - 1])), `${k}: words in order`);
        assert.ok(Math.abs(mouth.length / 20 - dur) < 0.1, k);
        assert.ok(statSync(new URL(`${name}/${k}.mp3`, dir)).size > 5000, k);
      }
    });
  }
}
