// Runs first. Decides which business to show and whether this device is part
// of a live session, then loads the app. A phone that scanned the QR code joins
// the session here and gets the exact same company as the desktop.
import * as live from './live.js';
import { INDUSTRIES } from './industries.js';

const qs = new URLSearchParams(location.search);
const urlRoom = (qs.get('room') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
const room = urlRoom || sessionStorage.getItem('corva-room') || '';
const handheld = matchMedia('(pointer:coarse)').matches && matchMedia('(max-width: 980px)').matches;
const pickInd = (k) => (INDUSTRIES[k] ? k : 'facilities');

const cfg = { industry: pickInd(qs.get('industry') || localStorage.getItem('corva-industry')), now: Date.now(), phoneMode: false, notice: '' };
if (room.length >= 8) {
  const kind = urlRoom && handheld ? 'phone' : 'desktop';
  const cacheKey = 'corva-meta-' + room;
  try {
    const meta = await live.join(room, { kind });
    localStorage.setItem(cacheKey, JSON.stringify(meta));
    Object.assign(cfg, { industry: pickInd(meta.industry), now: meta.now, phoneMode: kind === 'phone' });
    if (!urlRoom) sessionStorage.setItem('corva-room', room);
  } catch (err) {
    const cached = err.message !== 'no-room' && JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (cached) {
      // No connection right now, but this device was here before: carry on
      // offline with what it has, and sync when the connection is back.
      Object.assign(cfg, { industry: pickInd(cached.industry), now: cached.now, phoneMode: kind === 'phone', notice: 'No connection. Working offline, changes will sync when it is back.' });
    } else {
      live.leave();
      if (urlRoom) history.replaceState(null, '', location.pathname + location.hash);
      cfg.notice = err.message === 'no-room' ? 'That live session has ended. Here is a fresh copy of the demo.' : "Couldn't reach the live session. Here is your own copy of the demo instead.";
    }
  }
}
globalThis.CORVA = cfg;
await import('./app.js');
