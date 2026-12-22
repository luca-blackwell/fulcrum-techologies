// A thin layer over engine.wasm. Used by the worker and by the tests.
export const SIZE = [150, 120]; // half the stadium, metres; must match engine/src/evening.rs
export const SEATS = 40000;
export const HOURS = 9; // from 4 PM
/** What can be switched on, in the order engine/src/wasm.rs numbers them. */
export const CHANGES = ['moreTrains', 'linger', 'signs', 'fullCars', 'later'];
const key = (choice) => JSON.stringify(choice, Object.keys(choice).sort());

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
    const corners = this.#read(this.e.open(roads.byteLength, places.byteLength));
    this.zones = this.#read(this.e.zones());
    return corners;
  }

  snap([x, y]) { return this.#read(this.e.snap(x, y)); }
  spots() { return this.#read(this.e.spots()); }
  places() { return this.#read(this.e.places()); }

  /** Whether the city holds together without this road. */
  canClose(road) { return this.e.can_close(road) === 1; }

  /** How fans get to a stadium at `at`. */
  plan(choice) {
    const { at, seats = SEATS, closed = -1, perCar = 1, train = 1, spaces = 1 } = choice;
    const changes = CHANGES.reduce((s, k, i) => s + (choice[k] ? 1 << i : 0), 0);
    const v = this.#read(this.e.build(at[0], at[1], seats, changes, closed, perCar, train, spaces));
    this.#built = v ? key(choice) : '';
    return v && { station: v[0], stationWalk: v[1], train: v[2], cars: v[3], parkWalk: v[4], parked: v.slice(5) };
  }

  #with(choice) { return this.#built === key(choice) || Boolean(this.plan(choice)); }

  /**
   * One hour of the evening. `lost` is hours lost by other drivers, `who` the same by
   * zone, `driving` hours fans drive. The rest has one number per road: vehicles an
   * hour and metres a second, without the stadium and with it.
   */
  hour(choice, h) {
    const v = this.#with(choice) && this.#read(this.e.hour(h));
    if (!v) return null;
    const [lost, gap, driving, drivingEmpty, km] = v, from = 5 + this.zones.length / 2, n = (v.length - from) / 4;
    const part = (k) => v.slice(from + k * n, from + (k + 1) * n);
    return { lost, gap, driving, drivingEmpty, km, who: v.slice(5, from), without: part(0), with: part(1), speedWithout: part(2), speedWith: part(3) };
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
