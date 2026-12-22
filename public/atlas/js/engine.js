// The page's side of the worker: ask, wait, give up if it hangs.
const LIMIT = 30000;

// Only our own worker file may ever be started as a script.
const url = new URL('./worker.js', import.meta.url).href;
const policy = globalThis.trustedTypes?.createPolicy('atlas', {
  createScriptURL: (u) => { if (u !== url) throw new TypeError('not our worker'); return u; },
});

export class Engine {
  #waiting = new Map();
  #next = 0;
  #worker;

  constructor() {
    this.#worker = new Worker(policy ? policy.createScriptURL(url) : url, { type: 'module' });
    this.#worker.onmessage = ({ data }) => {
      const w = this.#waiting.get(data.id);
      if (!w) return;
      this.#waiting.delete(data.id);
      clearTimeout(w.timer);
      if ('error' in data) w.no(new Error(data.error)); else w.ok(data.ok);
    };
    this.#worker.onerror = (e) => this.#fail(new Error(e.message || 'engine stopped'));
  }

  #fail(err) {
    for (const w of this.#waiting.values()) { clearTimeout(w.timer); w.no(err); }
    this.#waiting.clear();
  }

  #ask(job, args) {
    return new Promise((ok, no) => {
      const id = this.#next++;
      const timer = setTimeout(() => { this.#worker.terminate(); this.#fail(new Error('engine timed out')); }, LIMIT);
      this.#waiting.set(id, { ok, no, timer });
      this.#worker.postMessage({ id, job, args });
    });
  }

  open() { return this.#ask('open'); }
  solve(b) { return this.#ask('solve', b); }
  attack(seed) { return this.#ask('attack', { seed }); }
}
