// Starts everything and connects the pointer. The story itself is in story.js.
import { CITIES, cityOf } from './cities.js';
import { City, loadCity } from './city.js';
import { Engine } from './engine.js';
import { readRoads } from './facts.js';
import { atlasGuide } from './guide.js';
import { Say } from './say.js';
import { SEALS } from './seals.js';
import { Story } from './story.js';

const debug = new URLSearchParams(location.search).has('debug');
let timers = [];

function pointer(city, story, say) {
  const c = city.canvas, free = () => !city.flight && (!story.busy || say.resting);
  let down = null;
  c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => {
    story.lastTouch = city.now;
    if (!down) { if (e.pointerType === 'mouse') story.hover(city.pick(e.clientX, e.clientY)); return; }
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) < 7) return;
    down = { x: e.clientX, y: e.clientY, moved: true };
    if (free()) city.turn(-dx * 0.004, dy * 0.003);
  });
  c.addEventListener('pointerup', (e) => {
    const p = down && !down.moved && city.pick(e.clientX, e.clientY);
    down = null;
    if (p) story.touchGround(p);
  });
  c.addEventListener('pointercancel', () => { down = null; });
  c.addEventListener('pointerleave', () => story.hover(null));
  c.addEventListener('wheel', (e) => { e.preventDefault(); if (free()) city.zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
}

function stop(err) {
  console.error(err);
  document.getElementById('title').textContent = 'Atlas stopped.';
  document.getElementById('sub').textContent = 'It needs a recent browser with 3D graphics turned on. Reloading the page may help.';
  document.getElementById('acts').replaceChildren();
  document.getElementById('labels').replaceChildren();
}

async function json(name) {
  const r = await fetch(name, { integrity: SEALS[name] });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
}

async function main() {
  const engine = new Engine(), where = cityOf(location.hash), at = `data/${where}`;
  document.getElementById('title').textContent = `Put a stadium anywhere in ${CITIES[where].name}.`;
  document.getElementById('where').textContent = CITIES[where].name;
  document.getElementById('city').ariaLabel = `${CITIES[where].name} at night, seen from above`;
  const [data, map, transit, names] = await Promise.all([loadCity(`${at}/city.bin`, SEALS[`${at}/city.bin`]), engine.open(where), json(`${at}/transit.json`), json(`${at}/names.json`)]);
  const roads = readRoads(map.roads);
  const city = new City(document.getElementById('city'), data, roads, transit);
  const wait = (ms) => new Promise((done) => timers.push({ t: city.now + ms, done }));
  const say = new Say(city, wait);
  const story = new Story({ where, city, say, engine, map, roads, transit, names, wait });

  const advance = (dt) => {
    city.draw(dt);
    const due = timers.filter((t) => t.t <= city.now);
    timers = timers.filter((t) => t.t > city.now);
    for (const t of due) t.done();
    say.place();
    story.idle();
  };
  addEventListener('resize', () => city.resize());
  addEventListener('unhandledrejection', (e) => stop(e.reason));
  if (debug) window.__atlas = { city, story, engine, advance };
  else {
    let last = performance.now();
    city.r.setAnimationLoop((t) => {
      const ms = Math.max(0, t - last);
      last = t;
      if (ms < 300) city.adapt(ms); // longer gaps mean the tab was in the background
      advance(Math.min(250, ms));
    });
  }

  pointer(city, story, say);
  addEventListener('hashchange', () => { if (cityOf(location.hash) !== where) location.reload(); else if (!story.busy || say.resting) story.replay(location.hash); });
  const guide = atlasGuide(story, city, CITIES[where].name);
  if (await story.replay(location.hash)) return; // somebody shared a night, so show that
  story.ask();
  if (guide.welcome()) story.untouched = false;
}

main().catch(stop);
