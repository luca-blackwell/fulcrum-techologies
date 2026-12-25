// The models behind Sentinel's story: they compute what Sophie says they do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = new URL('../../public/sentinel/js/', import.meta.url);
const get = globalThis.fetch;
globalThis.fetch = async (u) => (String(u).startsWith('file:') ? { arrayBuffer: async () => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } } : get(u));
const at = (f) => import(new URL(f, js));
const { loadTerrain } = await at('terrain.js');
await loadTerrain();
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

test('late messages come out in the order they were measured', async () => {
  const B = await at('bus.js'), all = B.traffic(), r = B.inOrder(all);
  assert.ok(B.backwards(all) > 150);
  assert.equal(B.backwards(r.out), 0);
  assert.ok(all.length - r.out.length - r.late <= 3);   // nothing is lost: used, counted as late, or still waiting at the end
});

test('the radar finds distance, speed and direction, and nothing in pure noise', async () => {
  const D = await at('doppler.js'), things = [{ meters: 1800, speed: -20, side: 0.2, loud: 0.13 }, { meters: 2900, speed: 12, side: -0.3, loud: 0.13 }];
  const hits = D.cfar(D.distanceSpeed(D.burst(things)).P), side = D.directions(things, hits);
  assert.equal(hits.length, 2);
  hits.forEach((h, i) => { const r = D.read(h); near(r.meters, things[i].meters, 8); near(r.speed, things[i].speed, 1.3); near(side[i], things[i].side, 0.02); });
  assert.equal(D.cfar(D.distanceSpeed(D.burst([], 0, 77)).P).length, 0);
});

test('the satellite test finds the fires a pixel can show, and sizes the big one', async () => {
  const P = await at('pixels.js'), { A, B } = P.night(), found = [];
  for (let y = 0; y < P.SIDE; y++) for (let x = 0; x < P.SIDE; x++) if (P.fireTest(A, B, x, y).fire) found.push(`${x},${y}`);
  assert.deepEqual(found.sort(), P.FIRES.slice(0, 2).map((f) => `${f.x},${f.y}`).sort());
  const f = P.FIRES[0], k = f.y * P.SIDE + f.x, s = P.sizeUp(A[k], B[k], P.groundAt(B, f.x, f.y));
  near(s.kelvin, 1000, 60); near(s.m2, 900, 180);
});

test('evidence for smoke adds up over pictures, a passing cloud does not', async () => {
  const W = await at('watch.js'), run = (L) => L.reduce(W.addUp, W.START);
  assert.ok(run([0.6, 0.6, 0.6]) > W.ALARM && run([0.6]) < W.ALARM);
  assert.ok(run([0.46, 0.3, 0.45, 0, 0]) < W.ALARM);
  const P = W.places([[{ x: 10, y: 10, p: 0.6 }], [{ x: 14, y: 12, p: 0.7 }, { x: 300, y: 10, p: 0.2 }]]);
  assert.equal(P.length, 2); assert.deepEqual(P[0].scores, [0.6, 0.7]);
});

test('a camera line and a satellite pixel put the fire on the map', async () => {
  const G = await at('geo.js'), look = G.direction({ az: 150, fov: 22, pitch: -2.6, w: 640, h: 360 }, 320, 180);
  near(look.az, 150, 1e-9); near(look.el, -2.6, 1e-9);
  const p = G.pin([0, 0], 90, 0.1, [4, 0.12], 0.108).p;
  near(p[0], 4, 1e-6); assert.ok(Math.abs(p[1]) < 0.001);     // the sharp line wins across
});

test('seeing the edge of the fire makes the forecast better', async () => {
  const F = await at('fire.js'), M = await at('ensemble.js'), C = await at('correct.js');
  const run = (m) => F.arrivalMap({ from: m.from, mph: m.mph }, F.IGNITION, m.dead).arr, base = { from: 112, mph: 18 };
  const fires = M.members(100, 1043, base).map(run), mins = fires.map(M.pineArrival), same = mins.map(() => 0.01), miss = [0, 0];
  for (const truth of M.members(12, 77, base).map(run)) {
    const cells = C.edgeCells(truth), w = C.weigh(fires.map((a) => cells.map((c) => a[c])), cells.map((c) => truth[c])), real = M.pineArrival(truth);
    [same, w].forEach((v, i) => { miss[i] += Math.abs(C.quantile(mins, v, 0.5) - real) / 12; });
  }
  assert.ok(miss[1] < miss[0] / 2, `${miss}`);
});

test('along the edge is faster than back and forth, and the mission file is complete', async () => {
  const S = await at('survey.js'), edge = Array.from({ length: 40 }, (_, k) => [Math.cos(k * Math.PI / 20) * 0.4, Math.sin(k * Math.PI / 20) * 0.25]);
  const wind = [-6, 2], loop = S.around(edge, [2, 0]);
  assert.ok(S.flightTime(loop, wind) * 3 < S.flightTime(S.sweep(edge, 0), wind, 6));
  assert.ok(S.legTime([0, 0], [1, 0], [0, 8]) > S.legTime([0, 0], [1, 0], [0, 0]));
  assert.equal(S.mission(loop, (p) => p).mission.items.length, loop.length + 2);
});

test('knowing that the GPS is late, and aiming ahead, both pay off', async () => {
  const H = await at('hover.js'), F = await at('follow.js');
  assert.ok(H.fly(0).off > 1); assert.ok(H.fly(40).off < 0.25);
  assert.ok(F.chase(false).typical > 3 * F.chase(true).typical);
});

test('one log entry is proven with a few fingerprints, a changed one is not', async () => {
  const T = await at('merkle.js');
  for (const n of [1, 2, 3, 7, 8, 81]) {
    const L = Array.from({ length: n }, (_, k) => `entry ${k}`), r = await T.root(L);
    for (const i of [0, n >> 1, n - 1]) { const p = await T.proof(i, L); assert.ok(await T.check(L[i], p, r)); assert.ok(!(await T.check(`${L[i]}!`, p, r))); assert.ok(p.length <= Math.ceil(Math.log2(n))); }
  }
});

test('waiting with the evacuation order costs people', async () => {
  const F = await at('fire.js'), M = await at('ensemble.js'), E = await at('evac.js');
  const fires = M.members(40, 1043, { from: 112, mph: 18 }).map((m) => M.TOWN.cut(F.arrivalMap({ from: m.from, mph: m.mph }, F.IGNITION, m.dead).arr));
  const run = E.simulate(E.PROGRAMS[7], E.warning(fires, 5.75)), w = E.waiting(run, fires, 5.75);
  assert.ok(w.every((q, i) => !i || q.people > w[i - 1].people));
  assert.ok(E.leaveNow(w));
});

test('our own drones take off when the AI sends them', async () => {
  const Faces = await at('faces.js'); await Faces.loadFaces();
  const { run, frameAt } = await at('engine.js'); run();
  const mode = (id, t) => frameAt(t).drones.find((d) => d.id === id).mode;
  assert.equal(mode('D-2', 32), 'escort'); assert.equal(mode('D-3', 118), 'map');
});
