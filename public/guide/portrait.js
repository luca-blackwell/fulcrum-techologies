// The guide's portrait: a drawing in a tile of clear glass, like the Fulcrum
// icon, so nobody mistakes her for a real person. She smiles (`.p-smile`) until
// she talks, then `.p-mouth` is scaled by her voice. `.p-eyes` blinks in CSS.
let n = 0;

// Her hair is bands between strands that all start at the parting, sweep past
// the temple and fall in waves. `w` runs from the face (0) to the outside (1).
const TONES = ['#cf9d5c', '#e6bf7e', '#dfb46f', '#f0d093', '#e5bc79', '#dbae69', '#f3d69c', '#eac585', '#e1b673', '#f6dda8', '#eac687', '#deb16c', '#f1d297', '#e7c081', '#dcae69', '#efcd90', '#e2b875', '#d5a55f'];
const mix = (a, b, t) => a + (b - a) * t;
function strand(w, right) {
  const wave = (y) => 5.5 * Math.sin((y - 96) / 12.5 + w * 1.5) * Math.min(1, (y - 90) / 55);
  const [x0, x1, y1] = right ? [112, mix(77, 62, w), mix(52, 25, w)] : [112, mix(85, 73, w), mix(57, 23, w)];
  const p = [[x0, mix(40, 15, w)], right ? [mix(82, 76, w), mix(45, 17, w)] : [mix(99, 94, w), mix(48, 15.500, w)], [x1, y1], [mix(67, 49.500, w), mix(76, 49, w)], [mix(66, 45, w), 94]];
  for (const [y, a, b] of [[110, 67.500, 43], [126, 71, 40.500], [142, 74, 37], [158, 74, 35], [176, 70, 39], [196, 74, 40]]) p.push([mix(a, b, w) + wave(y), y]);
  return right ? p.map(([x, y], i) => [i ? 200 - x : x, y]) : p;
}
const f = (v) => +v.toFixed(1);
const curve = (p) => p.slice(1).map(([x, y], i) => {
  const a = p[i], z = p[i - 1] || a, b = p[i + 2] || [x, y];
  return `C${f(a[0] + (x - z[0]) / 6)} ${f(a[1] + (y - z[1]) / 6)} ${f(x - (b[0] - a[0]) / 6)} ${f(y - (b[1] - a[1]) / 6)} ${f(x)} ${f(y)}`;
}).join('');
const between = (a, b) => `M${a[0].map(f).join(' ')}${curve(a)}L${b.at(-1).map(f).join(' ')}${curve([...b].reverse())}z`;
const HAIR = [false, true].map((right) => TONES.map((c, i) => `<path d="${between(strand(i / TONES.length, right), strand((i + 1.15) / TONES.length, right))}" fill="${c}"/>`).join('')).join('');
const SHAPE = [false, true].map((right) => `<path d="${between(strand(0, right), strand(1.005, right))}"/>`).join('');

export function portrait() {
  const k = `p${++n}`;
  const g = (id, stops, attrs = 'x1="0" y1="0" x2="0" y2="1"', tag = 'linearGradient') => `<${tag} id="${k}${id}" ${attrs}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</${tag}>`;
  const u = (id) => `url(#${k}${id})`;
  // One eye with its brow. The other is its mirror image.
  const brow = `<path d="M73.500 76.600C78 71.300 85.500 70.300 93.200 74c.5.7.4 1.500 0 2.100C85.500 73.400 79.500 73.700 73.500 76.600z" fill="#ad8250"/>`;
  const eye = `<path d="M77 80.500c4-3.700 11-3.700 15 .5" fill="none" stroke="#b9796a" stroke-width="1" stroke-linecap="round" opacity=".6"/>
      <path d="M76 86.400c3.600-6 12.600-7 17.600 2-4.400 3.900-13.200 4-17.600-2z" fill="#fff"/>
      <g clip-path="${u('e')}"><circle cx="85.200" cy="86" r="4.900" fill="${u('iris')}"/><circle cx="85.200" cy="86" r="2.100" fill="#10131f"/><path d="M75 80h20v3.600H75z" fill="#5a4a5e" opacity=".28"/></g>
      <path d="M71.800 82.400c1.500 1.200 2.500 1.400 3.700 1.300C80 78.300 89.500 78.500 94 88.800 88.800 82.600 80.600 82 77 87.200c-2.300-.7-4.200-2.400-5.200-4.800z" fill="#2a1c1a"/>
      <path d="M78.500 89.700c3.800 2.400 9.300 2.500 13.300.5" fill="none" stroke="#8a5a4c" stroke-width=".9" stroke-linecap="round" opacity=".55"/>`;
  const both = (s) => `<g transform="translate(-6.400 -7) scale(1.080)">${s}</g><g transform="matrix(-1.080 0 0 1.080 206.400 -7)">${s}</g>`;
  return `<svg viewBox="0 0 200 200" role="img" aria-label="Your guide"><defs>
    ${g('bg', [[0, '#ffffff'], [0.5, '#e3e5ea'], [1, '#a9adb8']], 'x1="0.15" y1="0" x2="0.85" y2="1"')}
    ${g('back', [[0, '#e8c284'], [0.5, '#c4914f'], [1, '#8f6130']])}
    ${g('shade', [[0, '#fff4d6', 0.35], [0.4, '#d9a65c', 0], [1, '#8a5a26', 0.42]])}
    ${g('skin', [[0, '#ffeadd'], [0.55, '#fbd9c6'], [1, '#eebba4']], 'x1="0.3" y1="0" x2="0.65" y2="1"')}
    ${g('neck', [[0, '#d49a82'], [0.45, '#f2c6b0'], [1, '#fbdccb']])}
    ${g('coat', [[0, '#34353c'], [0.4, '#141518'], [1, '#000000']], 'x1="0.2" y1="0" x2="0.6" y2="1"')}
    ${g('iris', [[0, '#2f5f8c'], [1, '#8cc3e4']])}
    ${g('lip', [[0, '#c9566c'], [1, '#e58391']])}
    ${g('rim', [[0, '#ffffff'], [0.3, '#8e929c'], [0.5, '#f7f8fa'], [0.72, '#7c808a'], [1, '#eceef2']], 'x1="0" y1="0" x2="1" y2="1"')}
    ${g('gl', [[0, '#ffffff', 0.6], [1, '#ffffff', 0]])}
    ${g('bl', [[0, '#f08a86', 0.3], [1, '#f08a86', 0]], '', 'radialGradient')}
    <clipPath id="${k}e"><path d="M76 86.400c3.600-6 12.600-7 17.600 2-4.400 3.900-13.200 4-17.600-2z"/></clipPath>
    <clipPath id="${k}f"><path d="M66.500 78C66.500 52 82 41 100 41s33.500 11 33.500 37c0 15-3 27-10 38-7 12-15 20-23.500 20s-16.500-8-23.500-20c-7-11-10-23-10-38z"/></clipPath>
    <clipPath id="${k}c"><rect width="200" height="200" rx="52"/></clipPath></defs>
    <g clip-path="${u('c')}"><rect width="200" height="200" fill="${u('bg')}"/>
      <path d="M-10 150C30 120 34 60 96 34s92 6 124-34v60C180 70 170 60 120 78S50 150-10 190z" fill="#fff" opacity=".55"/>
      <g transform="translate(100 104) scale(1.15) translate(-100 -92.500)"><path d="M100 24c-34 0-51 20-51 50 0 24 3 34-2 52-3 14-4 30 2 46h102c6-16 5-32 2-46-5-18-2-28-2-52 0-30-17-50-51-50z" fill="${u('back')}"/>
      <path d="M85 118h30v27c0 6 5 9 13 12l-28 34-28-34c8-3 13-6 13-12z" fill="${u('neck')}"/>
      <path d="M85 126c8 11 22 11 30 0v9c-8 10-22 10-30 0z" fill="#b97a63" opacity=".35"/>
      <path d="M4 212c3-34 34-48 68-57l28 42 28-42c34 9 65 23 68 57z" fill="${u('coat')}"/>
      <path d="M79 154c5 9 12 17 21 21 9-4 16-12 21-21l6 3-27 42-27-42z" fill="#f4f5f8"/><path d="M72 155l28 42 28-42 9 4-26 47H89l-26-47z" fill="#1d1e23"/><path d="M72.500 155.500L100 197l27.500-41.500" fill="none" stroke="#fff" stroke-width="1" opacity=".45"/>
      <g class="p-head">
        <path d="M66.500 78C66.500 52 82 41 100 41s33.500 11 33.500 37c0 15-3 27-10 38-7 12-15 20-23.500 20s-16.500-8-23.500-20c-7-11-10-23-10-38z" fill="${u('skin')}"/>
        <ellipse cx="77.500" cy="102" rx="11" ry="8" fill="${u('bl')}"/><ellipse cx="122.500" cy="102" rx="11" ry="8" fill="${u('bl')}"/>
        <g clip-path="${u('f')}"><g fill="#a8603f" opacity=".22" transform="translate(1 5)">${SHAPE}</g></g>
        <path d="M100 82c-1 8-1.300 14-1 20" stroke="#fff" stroke-width="2.400" stroke-linecap="round" fill="none" opacity=".32"/>
        ${both(brow)}
        <g class="p-eyes">${both(eye)}<circle cx="87.300" cy="84" r="1.500" fill="#fff"/><circle cx="115.700" cy="84" r="1.500" fill="#fff"/></g>
        <path d="M95 105.400c1.300 1.900 3 1.300 5 2.300 2-1 3.700-.4 5-2.300" stroke="#c4806f" stroke-width="1.400" stroke-linecap="round" fill="none"/>
        <g transform="translate(9 12.600) scale(.91 .89)"><g class="p-smile"><path d="M85.500 113.800c4.500 2.400 9.500 3.300 14.500 3.300s10-.9 14.500-3.300c-3.200 7.300-8.500 10.600-14.500 10.600s-11.300-3.300-14.500-10.600z" fill="${u('lip')}"/><path d="M87.800 115c4 1.700 8 2.300 12.200 2.300s8.200-.6 12.200-2.300c-3.400 3.900-7.700 5-12.200 5s-8.800-1.100-12.200-5z" fill="#fff"/><path d="M95 122.300c3.200.8 6.800.8 10 0" stroke="#fff" stroke-width="1.200" stroke-linecap="round" fill="none" opacity=".5"/></g>
        <g class="p-mouth"><path d="M87.500 114.800c8 2 17 2 25 0-2.500 8.700-7.500 12.200-12.500 12.200s-10-3.500-12.500-12.200z" fill="#5e2230" stroke="#dd7383" stroke-width="2.600" stroke-linejoin="round"/><path d="M90.500 115.800c6.300 1.200 12.700 1.200 19 0-.8 2.500-1.600 3.700-2.500 4.300H93c-.9-.6-1.700-1.800-2.500-4.300z" fill="#fff"/></g>
        <path d="M85 113.300c5-1.200 10-3.300 12.700-3.300 1 0 1.500.7 2.300.7s1.300-.7 2.300-.7c2.700 0 7.700 2.100 12.700 3.300-4.800 2.700-9.800 3.800-15 3.800s-10.200-1.100-15-3.800z" fill="#cf6276"/></g>
      </g>
      ${HAIR}<g fill="${u('shade')}">${SHAPE}</g>
      <path d="M58 60C64 42 78 31 98 27M144 58C141 45 134 35 123 29" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".26"/></g>
      <path d="M0 0h200v44C150 62 60 40 0 92z" fill="${u('gl')}" opacity=".5"/></g>
    <rect x="4.500" y="4.500" width="191" height="191" rx="48" fill="none" stroke="${u('rim')}" stroke-width="9" opacity=".85"/>
    <rect x="1" y="1" width="198" height="198" rx="51" fill="none" stroke="#fff" stroke-width="2" opacity=".9"/>
    <rect x="9.500" y="9.500" width="181" height="181" rx="43" fill="none" stroke="#fff" stroke-width="1.600" opacity=".8"/>
    <path d="M22 60c2-22 14-36 38-39M178 142c-2 22-14 35-36 37" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/></svg>`;
}
