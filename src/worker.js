// fulcrum.contact: static site plus one small API for the live demo.
//
// /api/room/:id is a WebSocket. Each id is a Durable Object that holds one live
// session: the company's settings and the ordered list of changes made in it.
// Devices send changes, the session stores them in order, confirms them to the
// sender and passes them on to every other device. Sessions delete themselves
// after 24 hours.
import { DurableObject } from 'cloudflare:workers';

const ROOM = /^\/api\/room\/([a-z0-9]{8,24})$/;
const ALLOWED_ORIGINS = /^https:\/\/(www\.)?fulcrum\.contact$|^https:\/\/[a-z0-9-]+\.lucablackwell\.workers\.dev$|^https:\/\/[a-z0-9-]+-fulcrumtechologies\.[a-z0-9-]+\.workers\.dev$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(ROOM);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const origin = req.headers.get('Origin') || '';
      if (origin && !ALLOWED_ORIGINS.test(origin)) return new Response('Forbidden', { status: 403 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(req);
  },
};

const MAX_EVENTS = 3000;
const MAX_MSG = 600 * 1024;
const TTL = 24 * 3600 * 1000;
const TYPES = new Set(['job.update', 'job.create', 'sync.log']);
const INDUSTRIES = new Set(['facilities', 'logistics', 'home']);

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS ev (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, body TEXT NOT NULL)');
  }

  async fetch(req) {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ kind: 'desktop', hello: false });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return this.err(ws, 'too-big', 'Message too large');
    let msg; try { msg = JSON.parse(raw); } catch { return this.err(ws, 'bad', 'Not JSON'); }
    const att = ws.deserializeAttachment() || {};

    if (msg.type === 'ping') return ws.send(JSON.stringify({ type: 'pong', t: msg.t }));

    if (msg.type === 'hello') {
      let meta = await this.ctx.storage.get('meta');
      if (!meta && msg.init?.meta) {
        const im = msg.init.meta;
        meta = { industry: INDUSTRIES.has(im.industry) ? im.industry : 'facilities', now: Number(im.now) || Date.now(), created: Date.now() };
        await this.ctx.storage.put('meta', meta);
        await this.ctx.storage.setAlarm(Date.now() + TTL);
        for (const e of (msg.init.events || []).slice(0, MAX_EVENTS)) this.store(e);
      }
      if (!meta) return this.err(ws, 'no-room', 'This session does not exist or has ended');
      ws.serializeAttachment({ kind: msg.kind === 'phone' ? 'phone' : 'desktop', hello: true });
      const events = [...this.sql.exec('SELECT body FROM ev ORDER BY seq')].map((r) => JSON.parse(r.body));
      ws.send(JSON.stringify({ type: 'welcome', meta, events, devices: this.devices() }));
      return this.presence();
    }

    if (!att.hello) return this.err(ws, 'hello', 'Say hello first');

    if (msg.type === 'event') {
      const seq = this.store(msg.e);
      if (seq === null) return this.err(ws, 'bad-event', 'Event rejected');
      ws.send(JSON.stringify({ type: 'ack', id: msg.e.id, seq }));
      if (seq > 0) this.broadcast({ type: 'event', e: msg.e }, ws);
      return;
    }
    if (msg.type === 'reset') { this.sql.exec('DELETE FROM ev'); return this.broadcast({ type: 'reset' }); }
    if (msg.type === 'end') { this.broadcast({ type: 'ended' }); await this.ctx.storage.deleteAll(); return; }
  }

  // Returns the event's position, 0 if it was already stored, null if invalid.
  store(e) {
    if (!e || typeof e.id !== 'string' || e.id.length > 40 || !TYPES.has(e.type)) return null;
    const count = this.sql.exec('SELECT COUNT(*) AS n FROM ev').one().n;
    if (count >= MAX_EVENTS) return null;
    const have = [...this.sql.exec('SELECT seq FROM ev WHERE id = ?', e.id)];
    if (have.length) return 0;
    this.sql.exec('INSERT INTO ev (id, body) VALUES (?, ?)', e.id, JSON.stringify(e));
    return this.sql.exec('SELECT last_insert_rowid() AS s').one().s;
  }

  devices() {
    const d = { phone: 0, desktop: 0 };
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.hello) d[a.kind]++; }
    return d;
  }
  presence() { this.broadcast({ type: 'presence', devices: this.devices() }); }
  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) if (ws !== except) { try { ws.send(s); } catch { /* gone */ } }
  }
  err(ws, code, message) { ws.send(JSON.stringify({ type: 'error', code, message })); }

  async webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } this.presence(); }
  async webSocketError() { this.presence(); }
  async alarm() { this.broadcast({ type: 'ended' }); await this.ctx.storage.deleteAll(); }
}
