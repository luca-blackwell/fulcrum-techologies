// Live sessions: the desktop and the visitor's real phone share one event log
// through a small server (a Cloudflare Durable Object per session). Each device
// keeps working on its own copy and sends its changes when it can. Anything not
// yet confirmed by the server is kept on the device and sent again after a
// reconnect, so a dropped connection never loses work.
import { trace } from './trace.js';

const L = { head: null, acked: 0, refused: 0, room: null, ws: null, state: 'off', devices: { phone: 0, desktop: 0 }, latency: null, meta: null, initial: [], pending: [], receiver: null, retry: 0, timer: null, closing: false, kind: 'desktop' };
const subs = new Set();
const PKEY = () => 'corva-pending-' + L.room;

export const room = () => L.room;
export const status = () => ({ head: L.head, acked: L.acked, refused: L.refused, state: L.state, devices: { ...L.devices }, latency: L.latency, room: L.room, pending: L.pending.length });
export const onStatus = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const initialEvents = () => L.initial;
export const meta = () => L.meta;
export function setReceiver(fn) { L.receiver = fn; }
const notify = () => subs.forEach((fn) => fn(status()));
const setState = (s) => { if (L.state !== s) { L.state = s; notify(); } };

// 12 characters from a 31-letter alphabet: about 59 bits, picked without bias
// (bytes that would favour some letters are thrown away and drawn again).
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newRoomId() {
  let id = '';
  while (id.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && id.length < 12) id += ALPHA[b % 31];
  return id;
}
const url = (id) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room/${id}`;

// Join (or create, with init) a session. Resolves once the server has sent the
// session's events, rejects if it can't be reached in time.
// tries: how many times to connect before giving up, all within the timeout.
export function join(id, { kind = 'desktop', init = null, timeout = 4000, tries = 1 } = {}) {
  L.room = id; L.kind = kind; L.closing = false; L.retry = 0;
  try { L.pending = JSON.parse(localStorage.getItem(PKEY()) || '[]'); } catch { L.pending = []; }
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { reject(new Error('timeout')); }, timeout);
    const attempt = () => open(init, (ok, err) => {
      if (!ok && err?.message === 'closed' && --tries > 0) { clearTimeout(L.timer); L.timer = setTimeout(attempt, 600); return; }
      clearTimeout(t); ok ? resolve(L.meta) : reject(err);
    });
    attempt();
  });
}

function open(init, first) {
  clearTimeout(L.timer);
  setState(L.state === 'live' ? 'offline' : 'connecting');
  let ws;
  try { ws = new WebSocket(url(L.room)); } catch (err) { first?.(false, err); return; }
  L.ws = ws;
  const t0 = performance.now();
  ws.onopen = () => {
    if (L.ws !== ws) return;
    ws.send(JSON.stringify({ type: 'hello', kind: L.kind, init }));
    trace('net', `Connected to live session ${L.room} in ${Math.round(performance.now() - t0)} ms`);
  };
  ws.onmessage = (m) => {
    if (L.ws !== ws) return; // left this session already
    let msg; try { msg = JSON.parse(m.data); } catch { return; }
    if (msg.type === 'welcome') {
      L.meta = msg.meta; L.head = msg.head || null; L.devices = msg.devices || L.devices; L.retry = 0;
      if (!L.receiver) L.initial = msg.events || [];
      else (msg.events || []).forEach((e) => L.receiver(e, 'net'));
      trace('net', `Session has ${(msg.events || []).length} change${msg.events?.length === 1 ? '' : 's'}. ${L.pending.length ? `Re-sending ${L.pending.length} that the server hasn't confirmed yet.` : 'Nothing waiting to send.'}`);
      L.pending.forEach((e) => ws.send(JSON.stringify({ type: 'event', e })));
      setState('live'); notify();
      first?.(true); first = null;
      ping();
    } else if (msg.type === 'event') {
      L.receiver?.(msg.e, 'net');
    } else if (msg.type === 'ack') {
      L.pending = L.pending.filter((e) => e.id !== msg.id); savePending();
      if (msg.h) L.head = msg.h; L.acked++;
      trace('ack', `Server checked and stored ${msg.id} as change #${msg.seq}${msg.h ? ` · chain hash ${msg.h.slice(0, 12)}…` : ''}`, { h: msg.h, seq: msg.seq });
      notify();
    } else if (msg.type === 'presence') {
      const before = L.devices.phone;
      L.devices = msg.devices; notify();
      trace('net', `Devices in the session: ${msg.devices.desktop} screen${msg.devices.desktop === 1 ? '' : 's'}, ${msg.devices.phone} phone${msg.devices.phone === 1 ? '' : 's'}`);
      if (msg.devices.phone > before) subs.forEach((fn) => fn({ ...status(), phoneJoined: true }));
    } else if (msg.type === 'pong') {
      L.latency = Math.round(performance.now() - msg.t); notify();
    } else if (msg.type === 'reset') {
      Object.keys(localStorage).filter((k) => k.endsWith(L.room) || k.startsWith('corva-outbox-')).forEach((k) => localStorage.removeItem(k));
      location.reload();
    } else if (msg.type === 'ended') {
      L.closing = true; ws.close();
      setState('ended');
    } else if (msg.type === 'error') {
      if (msg.code === 'bad-event' && msg.id) { L.pending = L.pending.filter((e) => e.id !== msg.id); savePending(); L.refused++; trace('security', `Server refused ${msg.id}: ${msg.message}`); notify(); return; }
      if (msg.code === 'rate') { trace('security', `Server rate limit: ${msg.message} It will be sent again on the next reconnect.`); return; }
      trace('net', `Server said: ${msg.message}`);
      if (msg.code === 'no-room') { L.closing = true; ws.close(); setState('ended'); first?.(false, new Error('no-room')); first = null; }
    }
  };
  ws.onclose = () => {
    if (L.ws !== ws) return;
    L.ws = null;
    if (L.closing || L.state === 'ended') return;
    setState('offline');
    trace('net', 'Connection to the live session dropped. Changes are kept on this device until it comes back.');
    const wait = Math.min(10000, 800 * 2 ** L.retry++);
    L.timer = setTimeout(() => open(null), wait);
    first?.(false, new Error('closed')); first = null;
  };
}

let pingT;
function ping() {
  clearInterval(pingT);
  const go = () => { if (L.ws?.readyState === 1) L.ws.send(JSON.stringify({ type: 'ping', t: performance.now() })); };
  go(); pingT = setInterval(go, 5000);
}

const savePending = () => { try { localStorage.setItem(PKEY(), JSON.stringify(L.pending)); } catch { /* full */ } };

export function send(e) {
  if (!L.room || L.state === 'ended') return;
  L.pending.push(e); savePending();
  if (L.ws?.readyState === 1 && L.state === 'live') {
    L.ws.send(JSON.stringify({ type: 'event', e }));
    trace('net', `Sent ${e.id} to the live session (${(JSON.stringify(e).length / 1024).toFixed(1)} KB)`);
  } else trace('outbox', `No connection: ${e.id} kept on this device and will be sent on reconnect`);
  notify();
}

// Sends a message the way an attacker would, straight down the socket with no
// app in between, to show the server refuse it. Used by "Try an attack".
export function sendRaw(obj) { if (L.ws?.readyState === 1 && L.state === 'live') { L.ws.send(JSON.stringify(obj)); return true; } return false; }

export function resetRoom() { if (L.ws?.readyState === 1) L.ws.send(JSON.stringify({ type: 'reset' })); else location.reload(); }
export function leave({ end = false } = {}) {
  const ws = L.ws;
  L.closing = true; L.ws = null;
  clearTimeout(L.timer); clearInterval(pingT); // no retry may outlive the session
  if (end && ws?.readyState === 1) ws.send(JSON.stringify({ type: 'end' }));
  setTimeout(() => ws?.close(), end ? 150 : 0);
  localStorage.removeItem(PKEY());
  Object.keys(localStorage).filter((k) => L.room && k.endsWith(L.room)).forEach((k) => localStorage.removeItem(k));
  sessionStorage.removeItem('corva-room');
  L.room = null; L.pending = []; L.devices = { phone: 0, desktop: 0 }; setState('off');
}

// Can this address hold a live session right now? Preview addresses can't, so
// the app only offers the phone where the answer is yes.
export async function available() {
  try { return (await fetch('/api/live', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).status === 204; } catch { return false; }
}

// The real network on a phone: drop the socket straight away when the phone
// says it's offline, and reconnect as soon as it's back.
addEventListener('offline', () => { if (L.ws) { trace('net', 'The device reports no network'); L.ws.close(); } });
addEventListener('online', () => { if (L.room && !L.ws && L.state !== 'ended') { L.retry = 0; open(null); } });
