// A small bus that records what the system is doing under the hood: events,
// sync, the phone's offline queue, conflicts and network traffic. The
// "Under the hood" panel listens to it. Nothing here changes behaviour.
const subs = new Set();
export const traces = [];
export function trace(kind, msg, detail) {
  const t = { kind, msg, detail, at: performance.now(), time: new Date() };
  traces.push(t); if (traces.length > 400) traces.shift();
  subs.forEach((fn) => fn(t));
}
export const onTrace = (fn) => { subs.add(fn); return () => subs.delete(fn); };
