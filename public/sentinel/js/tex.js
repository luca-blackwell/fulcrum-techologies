// Turns a small part of LaTeX into MathML, which browsers draw by themselves.
// Enough for the formulas here: \frac \sqrt \text \hat \bar, the signs below, _ ^ and { }.
const SIGNS = { '\\sum': '∑', '\\prod': '∏', '\\cdot': '·', '\\le': '≤', '\\ge': '≥', '\\to': '→', '\\Vert': '‖', '\\;': ' ', '\\,': ' ', '\\ast': '∗', '\\int': '∫', '\\in': '∈', '\\approx': '≈', '\\min': 'min', '\\max': 'max', '\\ln': 'ln', '\\sin': 'sin', '\\cos': 'cos', '\\exp': 'exp', '\\times': '×', '\\gt': '>', '\\quad': '\u2003' };
export function tex(src) {
  const T = src.match(/\\[a-zA-Z]+|\\[;,]|\d+(?:[.,]\d+)*|[^\s]/g);
  let i = 0;
  const row = end => { const out = []; while (i < T.length && T[i] !== end) out.push(part()); i++; return `<mrow>${out.join('')}</mrow>`; };
  const group = () => { if (T[i] === '{') { i++; return row('}'); } return one(); };
  function one() {
    const t = T[i++];
    if (t === '{') return row('}');
    if (t === '\\frac') { const a = group(), b = group(); return `<mfrac>${a}${b}</mfrac>`; }
    if (t === '\\sqrt') return `<msqrt>${group()}</msqrt>`;
    if (t === '\\text') { i++; let s = ''; while (T[i] !== '}') s += (s ? ' ' : '') + T[i++]; i++; return `<mtext>${s.replace(/(?<=[^\d.]) (?=[^\d(])/g, '').replace(/~/g, ' ')}</mtext>`; }
    if (t === '\\quad') return '<mspace width="1.6em"/>';
    if (t === '\\,') return '<mspace width="0.17em"/>';
    if (t === '\\bar') return `<mover>${group()}<mo stretchy="false">¯</mo></mover>`;
    if (t === '\\hat') return `<mover>${group()}<mo stretchy="false">^</mo></mover>`;
    if (SIGNS[t]) return `<mo>${SIGNS[t]}</mo>`;
    if (/^\d/.test(t)) return `<mn>${t}</mn>`;
    if (/^\p{L}$/u.test(t)) return `<mi>${t}</mi>`;
    return `<mo${'()[]|'.includes(t) ? ' stretchy="false"' : ''}>${t === '-' ? '−' : t === '*' ? '×' : t}</mo>`;
  }
  function part() {
    const big = ['\\sum', '\\prod', '\\min', '\\max'].includes(T[i]), a = one();
    let lo, hi;
    while (T[i] === '_' || T[i] === '^') { if (T[i++] === '_') lo = group(); else hi = group(); }
    if (!lo && !hi) return a;
    const [s, p, b] = big ? ['munder', 'mover', 'munderover'] : ['msub', 'msup', 'msubsup'];
    return lo && hi ? `<${b}>${a}${lo}${hi}</${b}>` : lo ? `<${s}>${a}${lo}</${s}>` : `<${p}>${a}${hi}</${p}>`;
  }
  const out = [];
  while (i < T.length) out.push(part());
  return `<math display="block">${out.join('')}</math>`;
}
