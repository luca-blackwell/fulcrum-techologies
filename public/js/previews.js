// The demo pictures on the homepage. Each one plays a short moment from its demo:
// a handful of real pictures, taken in order with the camera still, faded one into
// the next. It ends on the picture that was there all along, so nothing jumps.
//
// With a mouse or a keyboard it plays when you reach the card. On a phone it plays
// once, when the card is in the middle of the screen. Pictures load only then, and
// not at all for people who asked for less motion or less data.
const STEP = 520; // ms between pictures
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
const allowed = () => !still.matches && !navigator.connection?.saveData;

let stopLast = () => {};

async function play(card) {
  stopLast();
  if (!allowed()) return;
  const { play: name, frames } = card.dataset, stack = document.createElement('span');
  let on = true;
  stack.className = 'play';
  stack.setAttribute('aria-hidden', 'true');
  const stop = () => {
    if (!on) return;
    on = false;
    stack.classList.add('gone');
    setTimeout(() => stack.remove(), 400);
  };
  stopLast = stop;
  card.append(stack);
  const files = Array.from({ length: +frames }, (_, i) => {
    const img = new Image();
    img.alt = '';
    img.src = `/img/play/${name}-${i}${mouse ? '' : '-s'}.webp`;
    return img;
  });
  try {
    for (const img of files) {
      await Promise.all([img.decode(), img === files[0] ? 0 : wait(STEP)]);
      if (!on) return;
      stack.append(img);
      img.getBoundingClientRect(); // so the browser starts from invisible and fades
      img.classList.add('in');
    }
    await wait(STEP);
  } catch { /* a picture didn't arrive: the still one stays */ }
  stop();
}

const cards = document.querySelectorAll('a.shot[data-play]');
if (mouse) {
  for (const card of cards) {
    card.addEventListener('pointerenter', () => play(card));
    card.addEventListener('focus', () => { if (card.matches(':focus-visible')) play(card); });
    for (const leave of ['pointerleave', 'blur']) card.addEventListener(leave, () => stopLast());
  }
} else {
  const seen = new IntersectionObserver((list) => {
    for (const { isIntersecting, target } of list) if (isIntersecting) { seen.unobserve(target); play(target); }
  }, { rootMargin: '-30% 0px -30% 0px', threshold: 0.6 });
  for (const card of cards) seen.observe(card);
}
