// A thin layer over engine.wasm. Used by the worker and by the tests.
export const SIZE = [150, 120]; // half the stadium, metres; must match engine/src/evening.rs
export const SEATS = 40000;
export const HOURS = 8; // from 4 PM

export class Core {
  #built = '';
  constructor(exports) { this.e = exports; }

  static async load(code) {
    // No imports: the engine has no way to reach the page, the network or the clock.
    return new Core((await WebAssembly.instantiate(code, {})).instance.exports);
  }

  /** The last answer, or null if the engine refused. */
  #read(n) { return n ? new Float32Array(this.e.memory.buffer, this.e.answer(), n).slice() : null; }

  /** x,y of every street corner, or null if a file is refused. */
  open(roads, places, evening) {
    const files = [roads, places, evening], len = files.reduce((n, f) => n + f.byteLength, 0), at = this.e.input(len);
    this.#built = '';
    if (!at) return null;
    const mem = new Uint8Array(this.e.memory.buffer, at, len);
    let o = 0;
    for (const f of files) { mem.set(new Uint8Array(f), o); o += f.byteLength; }
    return this.#read(this.e.open(roads.byteLength, places.byteLength));
  }

  snap([x, y]) { return this.#read(this.e.snap(x, y)); }
  spots() { return this.#read(this.e.spots()); }
  places() { return this.#read(this.e.places()); }

  /** How fans get to a stadium at `at`. */
  plan({ at, seats = SEATS, moreTrains = false, linger = false }) {
    const v = this.#read(this.e.build(at[0], at[1], seats, +moreTrains, +linger));
    this.#built = v ? JSON.stringify([at, seats, moreTrains, linger]) : '';
    return v && { station: v[0], stationWalk: v[1], train: v[2], cars: v[3], parkWalk: v[4], parked: v.slice(5) };
  }

  #with(choice) {
    const { at, seats = SEATS, moreTrains = false, linger = false } = choice;
    return this.#built === JSON.stringify([at, seats, moreTrains, linger]) || Boolean(this.plan(choice));
  }

  /** One hour of the evening: hours lost by other drivers, and traffic on each road. */
  hour(choice, h) {
    const v = this.#with(choice) && this.#read(this.e.hour(h));
    if (!v) return null;
    const n = (v.length - 2) / 2;
    return { lost: v[0], gap: v[1], without: v.slice(2, 2 + n), with: v.slice(2 + n) };
  }

  /** Minutes an ambulance needs to reach each corner in that hour. */
  ambulance(choice, h) {
    const v = this.hour(choice, h) && this.#read(this.e.ambulance());
    return v && { without: v.slice(0, v.length / 2), with: v.slice(v.length / 2) };
  }

  /** Quick estimate of the hours lost in the whole evening. */
  estimate(choice, night = 0) {
    const v = this.#with(choice) ? this.e.estimate(night) : -1;
    return v < 0 ? null : v;
  }
}
