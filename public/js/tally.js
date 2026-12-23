// Adds one to a daily total, such as "Corva opened". It sends what happened and
// nothing about who did it: no cookie, no id. See src/counts.js and /privacy/.
const OFF = 'dont-count';
const read = () => { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } };

/** The visitor's browser says no, or they said so on the privacy page. */
export const asked = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
export const isOff = () => asked() || read();
export function setOff(off) { try { if (off) localStorage.setItem(OFF, '1'); else localStorage.removeItem(OFF); } catch { /* no storage here */ } }

const done = new Set();
/** At most once for each thing while the page is open. */
export function tally(what, did) {
  const key = `${what}/${did}`;
  if (done.has(key) || isOff() || navigator.webdriver) return;
  done.add(key);
  const body = JSON.stringify({ what, did });
  // A beacon still arrives when the visitor leaves the page with this click.
  if (!navigator.sendBeacon?.('/api/count', body)) fetch('/api/count', { method: 'POST', body, keepalive: true }).catch(() => {});
}

/** A page was opened. Reloads, the back button and pages of the same demo don't count again. */
export function opened(what, folder) {
  if (performance.getEntriesByType('navigation')[0]?.type !== 'navigate') return;
  try { const from = new URL(document.referrer); if (from.origin === location.origin && (folder === '/' || from.pathname.startsWith(folder))) return; } catch { /* came from nowhere */ }
  const now = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', now); tally(what, 'open'); };
  document.addEventListener('visibilitychange', now);
  now();
}
