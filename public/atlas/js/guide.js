// What the city does while the guide talks. Her words are in guide/script.json.
import { createGuide } from '/guide/guide.js';

const $ = (s) => document.querySelector(s);
/** Which of the page's own words stay up while she talks: 'title', 'both' or none. */
const words = (show = '') => { document.body.dataset.words = show; };

export function atlasGuide(story, city, name) {
  let chosen = false, search = null;
  const scene = (what, show, rest = {}) => ({ async enter({ sleep }) { words(show); await story.show(what); await sleep(700); }, ...rest });
  // The search colours the map while she talks, so nobody waits for it here.
  const look = { async enter({ sleep }) { words(); search ??= story.show('search'); await sleep(1200); } };
  const stage = {
    what: [scene('city'), { enter: () => words() }],
    problem: [
      scene('build', '', { point: () => $('#labels div'), round: 260 }),
      scene('lost', 'title', { point: () => $('#title') }),
    ],
    does: [
      { async enter(o) { search = null; await look.enter(o); } },
      look,
    ],
    decide: [{
      async enter({ sleep }) { chosen = false; story.choose = () => { chosen = true; }; words('both'); await (search ??= story.show('search')); words('title'); document.body.classList.add('choosing'); await sleep(300); },
      point: () => $('#acts .go'),
      wait: { done: () => chosen, press: () => story.choose() },
    }],
    result: [
      scene('best', 'both', { point: () => $('.say') }),
      scene('pays', 'title', { point: () => $('#title') }),
    ],
    yours: [scene('city')],
  };
  // Leaving a step also takes its button away.
  for (const [id, lines] of Object.entries(stage)) if (id !== 'decide') for (const l of lines) { const { enter } = l; l.enter = (o) => { document.body.classList.remove('choosing'); search = id === 'does' ? search : null; return enter(o); }; }

  return createGuide({
    id: 'atlas',
    base: '/atlas/guide/',
    kicker: 'Live demo · Built by Fulcrum',
    sentence: `<b>Atlas</b> lets you put a stadium anywhere in ${name}, and shows what one game night does to the city.`,
    stage,
    built: '/atlas/how-its-built/',
    more: [{ href: '/atlas/how-its-built/', label: "How it's built" }],
    // The night she is showing, as the engine answered it.
    live: () => (story.shown ? `// time lost by other drivers, hour by hour\n${JSON.stringify({ at: story.shown.at.map(Math.round), hours: story.shown.evening.map((h) => Math.round(h.lost)), total: Math.round(story.shown.lost) })}` : ''),
    onSkip: () => { story.untouched = true; story.lastTouch = city.now; },
    onEnd: () => { words(); document.body.classList.remove('choosing'); story.begin(); },
  });
}
