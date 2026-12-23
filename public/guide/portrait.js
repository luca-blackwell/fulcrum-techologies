// The guide's portrait: a computer-made picture in a tile of clear glass, like
// the Fulcrum icon. Her blinking and talking frames are in emma.webp, made from
// one still by tools/guide-face. guide.css blinks, guide.js moves the mouth.
export const MOUTHS = 5;   // frames from almost closed to wide open

let n = 0;
export function portrait() {
  const k = `p${++n}`;
  const g = (id, stops, attrs) => `<linearGradient id="${k}${id}" ${attrs}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
  return `<span class="p-head"><i class="p-eyes"></i><i class="p-mouth"></i></span><svg viewBox="0 0 200 200" role="img" aria-label="Your guide, made with AI"><defs>
    ${g('rim', [[0, '#ffffff'], [0.3, '#8e929c'], [0.5, '#f7f8fa'], [0.72, '#7c808a'], [1, '#eceef2']], 'x1="0" y1="0" x2="1" y2="1"')}
    ${g('gl', [[0, '#ffffff', 0.5], [1, '#ffffff', 0]], 'x1="0" y1="0" x2="0" y2="1"')}</defs>
    <path d="M0 0h200v22C150 36 60 24 0 58z" fill="url(#${k}gl)" opacity=".55"/>
    <rect x="4.500" y="4.500" width="191" height="191" rx="48" fill="none" stroke="url(#${k}rim)" stroke-width="9" opacity=".8"/>
    <rect x="1" y="1" width="198" height="198" rx="51" fill="none" stroke="#fff" stroke-width="2" opacity=".9"/>
    <rect x="9.500" y="9.500" width="181" height="181" rx="43" fill="none" stroke="#fff" stroke-width="1.600" opacity=".8"/>
    <path d="M22 60c2-22 14-36 38-39M178 142c-2 22-14 35-36 37" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/></svg>`;
}
