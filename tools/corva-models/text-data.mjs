// Turns the sentences in intents.mjs into bucket numbers for train_text.py,
// with the exact code the browser uses.
import { TRAIN, HELD, TEST, expand } from './intents.mjs';
import { features, normal } from '../../public/corva/js/ai/net.js';
let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const labels = Object.keys(TRAIN), f = ([k, t]) => [labels.indexOf(k), features(t)];
const set = (o) => Object.entries(o).flatMap(([k, l]) => l.map((t) => f([k, t])));
const words = [...new Set(Object.values(TRAIN).flat().concat(Object.keys(TRAIN)).flatMap((t) => normal(t.replace(/\{\w+\}/g, ' ')).split(' ')).filter((w) => w.length > 2))].sort().join(' ');
process.stdout.write(JSON.stringify({ labels, words, train: expand(rnd, 700).map(f), held: set(HELD), test: set(TEST) }));
