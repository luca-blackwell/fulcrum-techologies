// The drone that follows the person: what Sophie says about it has to be true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOXES, FENCE, NEVER, at, brief, fly, pulse, rng, scan } from '../../public/sentinel/js/drone.js';

const F = fly(), FT = 3.28084, after = F.track.filter((s) => s.mode === 'follow');

test('it finds the person and stays about thirty feet away, never closer than 25', () => {
  assert.ok(F.found > 5 && F.found < 12, F.found);
  const far = after.filter((s) => s.t > F.found + 3).map((s) => s.dist * FT);
  assert.ok(Math.min(...far) > 25 && Math.max(...far) < 40, `${Math.min(...far)} to ${Math.max(...far)}`);
  assert.ok(F.track.every((s) => Math.hypot(s.p[0] - s.person[0], s.p[1] - s.person[1]) > NEVER));
});
test('it never touches a wall, a tree or a wire, and never leaves the site', () => {
  assert.ok(F.track.filter((s) => s.t > 3).every((s) => s.free > 1.2));
  assert.ok(F.track.every((s) => Math.abs(s.p[0]) < FENCE.x && Math.abs(s.p[1]) < FENCE.y));
});
test('the same flight every time', () => assert.deepEqual(fly().track.at(-1), F.track.at(-1)));
test('the laser measures the wall it points at', () => {
  const [x, y, , d] = BOXES[0], hit = pulse([x, y - d - 5, 3], [0, 1, 0], rng(1));
  assert.equal(hit.what, 'building'); assert.ok(Math.abs(hit.far - 5) < 1e-9);
  const pts = []; scan(F, 300, pts); assert.ok(pts.length / 5 > 80 && pts.every(Number.isFinite));
});
test('the guard reads a distance and a direction that fit', () => {
  const b = brief(F, 32); assert.ok(b.seen && b.feet > 0 && b.feet < 100); assert.equal(b.place, 'by the south fence'); assert.ok(at(F, 32).mode === 'follow');
});
