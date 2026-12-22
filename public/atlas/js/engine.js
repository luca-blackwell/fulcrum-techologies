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

  async open() {
    const all = Array.from({ length: this.#count }, () => new Worker(policy ? policy.createScriptURL(url) : url, { type: 'module' }));
    const first = this.#give(all[0], { job: 'open' });
    for (const w of all.slice(1)) this.#give(w, { job: 'open' }).catch(() => {}); // fewer helpers is fine
    return first;
  }

  #give(worker, { job, args }) {
    return new Promise((ok, no) => {
      const end = (act, v) => { clearTimeout(timer); worker.onmessage = worker.onerror = null; act(v); };
      const lost = (why) => { worker.terminate(); this.#stopped = new Error(why); end(no, this.#stopped); for (const q of this.#queue.splice(0)) q.no(this.#stopped); };
      const timer = setTimeout(() => lost('engine timed out'), LIMIT);
      worker.onerror = (e) => lost(e.message || 'engine stopped');
      worker.onmessage = ({ data }) => {
        if ('error' in data) end(no, new Error(data.error)); else end(ok, data.ok);
        if (job !== 'open' || !('error' in data)) this.#next(worker);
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
  attack(seed) { return this.#ask('attack', { seed }); }

  /** Every hour of the evening, each as a promise so the story can start before the last is done. */
  evening(choice) {
    const hours = Array.from({ length: HOURS }, (_, h) => this.hour(choice, h));
    for (const h of hours) h.catch(() => {}); // reported where it is awaited
    return hours;
  }
}
