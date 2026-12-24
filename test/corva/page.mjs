// Just enough of a browser for Corva's logic to run in Node. Import first.
const mem = () => { const m = {}; return new Proxy({ getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }, { ownKeys: () => Object.keys(m), getOwnPropertyDescriptor: (_, k) => ({ value: m[k], enumerable: true, configurable: true }) }); };
Object.assign(globalThis, { self: globalThis, localStorage: mem(), sessionStorage: mem(), location: { search: '', protocol: 'http:', host: 'x', origin: 'http://x', reload() {} }, document: { addEventListener() {}, getElementById: () => null } });
globalThis.addEventListener ??= () => {};
delete globalThis.BroadcastChannel;
// A fixed Wednesday morning, so tests see the same company every day.
globalThis.CORVA = { now: new Date(2026, 9, 14, 10, 20).getTime() };
const real = Date.now, start = real(); Date.now = () => CORVA.now + (real() - start);
