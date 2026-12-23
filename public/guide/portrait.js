// The guide's portrait: drawn in glass, not a photo, so nobody mistakes her for
// a real person. She smiles (`.p-smile`) until she
// talks, then `.p-mouth` is scaled by her voice. `.p-eyes` blinks in CSS.
let n = 0;
export function portrait() {
  const k = `p${++n}`;
  const g = (id, stops, attrs = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${k}${id}" ${attrs}>${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
  const u = (id) => `url(#${k}${id})`;
  return `<svg viewBox="0 0 120 120" role="img" aria-label="Your guide"><defs>
    ${g('bg', [[0, '#e9ecff'], [0.55, '#aab2f0'], [1, '#5a5fc0']], 'x1="0.2" y1="0" x2="0.8" y2="1"')}
    ${g('hair', [[0, '#5b5dae'], [0.45, '#2b2c5c'], [1, '#14152e']], 'x1="0.15" y1="0" x2="0.8" y2="1"')}
    ${g('lock', [[0, '#8f94e6', 0.9], [1, '#2b2c5c', 0]])}
    ${g('skin', [[0, '#fffaf8'], [0.55, '#f8ebee'], [1, '#d9cbe6']], 'x1="0.2" y1="0" x2="0.8" y2="1"')}
    ${g('neck', [[0, '#c3b4d8'], [1, '#efe3ee']])}
    ${g('coat', [[0, '#26274f'], [1, '#0b0b1a']])}
    ${g('gl', [[0, '#ffffff', 0.75], [1, '#ffffff', 0]])}
    <radialGradient id="${k}bl"><stop offset="0" stop-color="#ee9fb6" stop-opacity=".42"/><stop offset="1" stop-color="#ee9fb6" stop-opacity="0"/></radialGradient>
    <clipPath id="${k}c"><circle cx="60" cy="60" r="59"/></clipPath></defs>
    <g clip-path="${u('c')}"><rect width="120" height="120" fill="${u('bg')}"/>
      <path d="M60 15c-22 0-33 15-33 36 0 17-3 27-7 34 9 6 20 7 28 5h26c8 2 18 1 26-5-4-7-7-17-7-34 0-21-11-36-33-36z" fill="${u('hair')}"/>
      <path d="M50 74h20v17c0 7-20 7-20 0z" fill="${u('neck')}"/>
      <path d="M12 124c2-20 16-28 36-33l12 12 12-12c20 5 34 13 36 33z" fill="${u('coat')}"/>
      <path d="M48 91l12 13 12-13 3 2-15 24-15-24z" fill="#f4f3ff" opacity=".92"/>
      <g class="p-head"><path d="M39 47c0-15 8-23 21-23s21 8 21 23c0 9-2 17-7 24-4 6-9 10-14 10s-10-4-14-10c-5-7-7-15-7-24z" fill="${u('skin')}"/>
        <ellipse cx="46.500" cy="61.500" rx="6.500" ry="4.500" fill="${u('bl')}"/><ellipse cx="73.500" cy="61.500" rx="6.500" ry="4.500" fill="${u('bl')}"/>
        <path d="M45.5 45.2c2.6-2 6-2.200 8.800-.8M65.700 44.400c2.800-1.400 6.200-1.200 8.800.8" stroke="#2b2c5c" stroke-width="1.500" stroke-linecap="round" fill="none"/>
        <g class="p-eyes"><path d="M45.800 52.600c2-3.200 6.600-3.400 8.900.2-2.200 2.300-6.600 2.300-8.900-.2zM65.300 52.800c2.300-3.600 6.900-3.400 8.900-.2-2.300 2.500-6.700 2.500-8.900.2z" fill="#fff"/>
          <circle cx="50.300" cy="52.300" r="2.200" fill="#3b3f9c"/><circle cx="69.700" cy="52.300" r="2.200" fill="#3b3f9c"/><circle cx="51" cy="51.500" r=".7" fill="#fff"/><circle cx="70.400" cy="51.500" r=".7" fill="#fff"/>
          <path d="M45.300 52.700c2.200-3.700 7-3.900 9.500 0M65.200 52.700c2.500-3.900 7.300-3.700 9.500 0" stroke="#1b1c3e" stroke-width="1.500" stroke-linecap="round" fill="none"/></g>
        <path d="M60.500 54c.3 3 .9 5 1.200 6.600.1.900-.9 1.300-2.300 1.200" stroke="#a9a3d6" stroke-width="1.100" stroke-linecap="round" fill="none"/>
        <path class="p-smile" d="M53 68c3.200 4.400 10.800 4.400 14 0" fill="none" stroke="#c4607f" stroke-width="1.900" stroke-linecap="round"/><path class="p-mouth" d="M53.600 68.300c2.400 5.600 10.400 5.600 12.800 0z" fill="#6b2f4c" stroke="#c4607f" stroke-width="1.600" stroke-linejoin="round"/>
        <path d="M53 68.200c2.500-.2 5-.9 7-.3 2-.6 4.500.1 7 .3" stroke="#c4607f" stroke-width="1.500" stroke-linecap="round" fill="none"/></g>
      <path d="M60 14c-20 0-32 13-32 34 0 8-.5 14-1.500 19 9-3 13-12 14-22 8-1 17-6 22-14 4 8 10 13 17 14 1 10 5 19 14 22-1-5-1.500-11-1.500-19 0-21-12-34-32-34z" fill="${u('hair')}"/>
      <path d="M57 16c-15 1-25 11-27 28 6-13 16-21 32-24 9-1 14 0 19 3-5-5-13-8-24-7z" fill="${u('lock')}"/>
      <path d="M8 40C14 16 36 2 60 2s46 14 52 38C96 22 78 17 60 17S24 22 8 40z" fill="${u('gl')}" opacity=".5"/></g>
    <circle cx="60" cy="60" r="58.500" fill="none" stroke="#fff" stroke-opacity=".65"/></svg>`;
}
