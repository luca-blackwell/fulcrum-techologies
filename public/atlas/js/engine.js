// The page's side: a few workers, a queue, and a limit on how long any job may take.
import { HOURS } from './core.js';

const LIMIT = 30000;
const phone = matchMedia('(pointer: coarse)').matches;

// Only our own worker file may ever be started as a script.
const url = new URL('./worker.js', import.meta.url).href;
const policy = globalThis.trustedTypes?.createPolicy('atlas', {
  createScriptURL: (u) => { if (u !== url) throw new TypeError('not our worker'); return u; },
});

export class Engine {
  // Leave a core or two for drawing.
  #count = Math.max(1, Math.min(phone ? 2 : 4, (navigator.hardwareConcurrency || 4) - 2));
  #idle = [];
  #queue = [];
  #stopped = null;
  #driver = null; // one more worker, for the single cars: it remembers where they are

  constructor(most = 4) { this.#count = Math.min(this.#count, most); }

  #start() { return new Worker(policy ? policy.createScriptURL(url) : url, { type: 'module' }); }

  async open(city) {
    this.city = city;
    const all = Array.from({ length: this.#count }, () => this.#start());
    const first = this.#give(all[0], { job: 'open', args: { city } });
    for (const w of all.slice(1)) this.#give(w, { job: 'open', args: { city } }).catch(() => {}); // fewer helpers is fine
    return first;
  }

  /** Jobs for the driver run one after the other. */
  #drives(job, args) {
    if (!this.#driver) {
      const worker = this.#start();
      this.#driver = { worker, last: this.#give(worker, { job: 'open', args: { city: this.city } }, false) };
    }
    const d = this.#driver, mine = d.last.then(() => this.#give(d.worker, { job, args }, false));
    d.last = mine.catch(() => {});
    return mine;
  }

  #give(worker, { job, args }, shared = true) {
    return new Promise((ok, no) => {
      const end = (act, v) => { clearTimeout(timer); worker.onmessage = worker.onerror = null; act(v); };
      const lost = (why) => { worker.terminate(); this.#stopped = new Error(why); end(no, this.#stopped); for (const q of this.#queue.splice(0)) q.no(this.#stopped); };
      const timer = setTimeout(() => lost('engine timed out'), LIMIT);
      worker.onerror = (e) => lost(e.message || 'engine stopped');
      worker.onmessage = ({ data }) => {
        if ('error' in data) end(no, new Error(data.error)); else end(ok, data.ok);
        if (shared && (job !== 'open' || !('error' in data))) this.#next(worker);
      };
      worker.postMessage({ id: 0, job, args });
    });
  }

  #next(worker) {
    const q = this.#queue.shift();
    if (q) this.#give(worker, q).then(q.ok, q.no); else this.#idle.push(worker);
  }

  #ask(job, args, first = false) {
    if (this.#stopped) return Promise.reject(this.#stopped);
    return new Promise((ok, no) => {
      this.#queue[first ? 'unshift' : 'push']({ job, args, ok, no });
      const w = this.#idle.pop();
      if (w) this.#next(w);
    });
  }

  snap(at) { return this.#ask('snap', { at }, true); }
  canClose(road) { return this.#ask('canClose', { road }, true); }
  plan(choice) { return this.#ask('plan', { choice }, true); }
  hour(choice, hour) { return this.#ask('hour', { choice, hour }); }
  ambulance(choice, hour) { return this.#ask('ambulance', { choice, hour }); }
  estimate(choice, night = 0) { return this.#ask('estimate', { choice, night }); }
  street(choice, hour, game, smart) { return this.#drives('street', { choice, hour, game, smart }); }
  drive(seconds) { return this.#drives('drive', { seconds }); }
  attack(seed) { return this.#ask('attack', { seed }); }

  /** Every hour of the evening, each as a promise so the story can start before the last is done. */
  evening(choice) {
    const hours = Array.from({ length: HOURS }, (_, h) => this.hour(choice, h));
    for (const h of hours) h.catch(() => {}); // reported where it is awaited
    return hours;
  }
}
