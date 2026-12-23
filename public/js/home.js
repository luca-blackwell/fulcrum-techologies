import { DEMOS } from './kinds.js';

// Someone who comes from a demo gets a form that knows which one, and an example
// close to what they just saw.
const EXAMPLES = {
  sentinel: 'e.g. Our alerts come from five systems and nobody sees the whole picture.',
  lineshaft: 'e.g. When one machine stops, we replan the whole week by hand.',
  atlas: 'e.g. We pick new sites from a spreadsheet and find out later what we missed.',
};
const from = new URLSearchParams(location.search).get('from');
if (from && Object.hasOwn(DEMOS, from)) {
  const f = document.getElementById('cform'), note = document.getElementById('cfrom');
  f.elements.from.value = from;
  if (EXAMPLES[from]) f.elements.problem.placeholder = EXAMPLES[from];
  note.textContent = `You just saw ${DEMOS[from]}.`;
  note.hidden = false;
}

// One more in today's total of visits. A blocker may refuse the file.
import('/js/tally.js').then((t) => t.opened('home', '/')).catch(() => {});
