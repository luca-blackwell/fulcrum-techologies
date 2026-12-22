// A thin, typed layer over engine.wasm. Used by the worker and by the tests.
export const BEATS = [5, 10, 20, 30, 40, 60, 80]; // sensors heard at each step of the story

export class Core {
  constructor(exports) { this.e = exports; }

  static async load(code) {
    // No imports: the engine has no way to reach the page, the network or the clock.
    return new Core((await WebAssembly.instantiate(code, {})).instance.exports);
  }

  #floats(ptr, n) { return new Float32Array(this.e.memory.buffer, ptr, n).slice(); }
  #ints(ptr, n) { return new Uint32Array(this.e.memory.buffer, ptr, n).slice(); }
  #put(...files) {
    const len = files.reduce((n, f) => n + f.byteLength, 0);
    const at = this.e.input(len);
    if (!at) return false;
    const mem = new Uint8Array(this.e.memory.buffer, at, len);
    let o = 0;
    for (const f of files) { mem.set(new Uint8Array(f), o); o += f.byteLength; }
    return true;
  }

  /** Places that can burst, or 0 if the engine refuses the file. */
  openPipes(pipes) { return this.#put(pipes) ? this.e.open_pipes() : 0; }
  openRoads(roads, blocks) { return this.#put(roads, blocks) ? this.e.open_roads(roads.byteLength) : 0; }

  map(kind, n) {
    const barred = [];
    for (let i = 0; i < n; i++) if (!this.e.can_break(kind, i)) barred.push(i);
    return { places: this.#floats(this.e.places(kind), n * 2), sensors: this.#floats(this.e.sensors(kind), this.e.sensor_count(kind) * 2), barred };
  }

  /** Break one thing, let Atlas look for it, and return what it thought at each step. */
  solve({ kind, place, seed }, beats = BEATS) {
    const t0 = performance.now();
    const values = this.e.break_it(kind, place, seed);
    if (!values) return null;
    const shift = this.#floats(this.e.shift(), values - 1);
    const t1 = performance.now();
    const thought = beats.map((heard) => { const n = this.e.think(heard); return { heard, likely: this.#ints(this.e.likely(), n) }; });
    const n = this.e.plan();
    const stops = this.#ints(this.e.stops(), n);
    return {
      kind, place, seed, shift, beats: thought, stops,
      surprise: this.#floats(this.e.surprise(), this.e.sensor_count(kind)),
      cityMs: t1 - t0, thinkMs: (performance.now() - t1) / beats.length,
    };
  }
}
