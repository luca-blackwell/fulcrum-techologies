// One picture is never an alarm. Evidence for each place in the picture is added
// up, picture by picture, as logarithms of odds, until it is strong enough
// (Wald's sequential test, 1945).

export const START = -4, ALARM = Math.log(0.95 / 0.05); // before looking: about 1 in 50
export const sure = L => 1 / (1 + Math.exp(-L));

// How much a mark is worth, measured on 888 pictures from towers the network
// never saw: the logarithm of how often real smoke gets this score, against
// how often a cloud or a roof does. Below 0.1, then 0.1 to 0.2, and so on.
const WORTH = [-0.53, -0.97, -0.48, 0.64, 1.55, 2.76, 4.15];

export function addUp(L, score) {
  const step = score < 0.1 ? 0 : Math.min(6, Math.floor(score * 10));
  return L + WORTH[step];
}

// Marks in the same place belong together, whichever picture they come from.
export function places(pictures) {
  const all = [];
  pictures.forEach((marks, n) => {
    for (const m of marks) {
      let p = all.find(q => Math.abs(q.x - m.x) < 30 && Math.abs(q.y - m.y) < 30);
      if (!p) all.push(p = { x: m.x, y: m.y, scores: Array(pictures.length).fill(0) });
      p.scores[n] = Math.max(p.scores[n], m.p);
    }
  });
  for (const p of all) { let L = START; p.odds = p.scores.map(s => (L = addUp(L, s))); }
  return all.sort((a, b) => Math.max(...b.odds) - Math.max(...a.odds));
}
