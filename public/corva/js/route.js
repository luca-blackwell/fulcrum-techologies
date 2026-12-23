// Shortest order to visit a set of stops from a start point: nearest stop
// first, then 2-opt (reverse any stretch of the route that makes it shorter)
// until no reversal helps. Pure, so the how-it's-built page runs the same code.

export function order(from, stops, dist) {
  const len = (r) => { let s = 0, p = from; for (const x of r) { s += dist(p, x); p = x; } return s; };
  const left = stops.slice(), out = [];
  let p = from;
  while (left.length) { let bi = 0; left.forEach((s, i) => { if (dist(p, s) < dist(p, left[bi])) bi = i; }); p = left[bi]; out.push(left.splice(bi, 1)[0]); }
  const greedy = len(out);
  let better = true, passes = 0, swaps = 0;
  while (better && passes++ < 50) {
    better = false;
    for (let i = 0; i < out.length - 1; i++) for (let k = i + 1; k < out.length; k++) {
      const cand = [...out.slice(0, i), ...out.slice(i, k + 1).reverse(), ...out.slice(k + 1)];
      if (len(cand) + 1e-9 < len(out)) { out.splice(0, out.length, ...cand); better = true; swaps++; }
    }
  }
  return { route: out, greedy, best: len(out), swaps, passes };
}
