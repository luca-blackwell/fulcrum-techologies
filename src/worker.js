// fulcrum.contact: static site plus a small API for the live demos.
//
// /api/room/:id is a WebSocket. Each id is a Durable Object that holds one live
// session: the company's settings and the ordered list of changes made in it.
// Devices send changes, the session checks them, stores them in order, confirms
// them to the sender and passes them on to every other device. Sessions delete
// themselves after 24 hours.
//
// Security, in short:
// - Every change is checked against the same rules the browser uses (guard.js)
//   before it is stored. Anything that isn't plain, small data is refused.
// - Each stored change carries a SHA-256 hash of itself and the change before
//   it, so the order and content of a session can't be quietly rewritten.
// - Rate limits per visitor (Limiter) and per connection, plus a size cap per
//   session, so one visitor can't flood the server or fill its storage.
// - Only pages on fulcrum.contact can open a session. Nothing here uses
//   cookies or accounts, so there is no login to steal.
// - The contact form's API key lives in Cloudflare, never in this repository.
import { part } from './range.js';
import { DurableObject } from 'cloudflare:workers';
import { check } from '../public/corva/js/guard.js';
import { APPROVAL } from './approvals.js';
import { ATLAS, atlas } from './atlas.js';
import { WORLD, world } from './world.js';
import { COUNT, LINK, NUMBERS, counter, isBot, read } from './counts.js';
import { hidden, rightAddress } from './address.js';
import { canMail, mail } from './mail.js';
import { DEMOS } from '../public/js/kinds.js';

export { Approvals } from './approvals.js';
export { Counter } from './counts.js';

const ROOM = /^\/api\/room\/([a-z0-9]{8,24})$/;
const PROD_ORIGINS = /^https:\/\/(www\.)?fulcrum\.contact$|^https:\/\/[a-z0-9-]+-fulcrumtechologies\.[a-z0-9-]+\.workers\.dev$|^https:\/\/fulcrumtechologies\.[a-z0-9-]+\.workers\.dev$/;
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const isLocal = (url) => url.hostname === 'localhost' || url.hostname === '127.0.0.1';
const originOk = (req, url) => {
  const o = req.headers.get('Origin') || '';
  return PROD_ORIGINS.test(o) || (isLocal(url) && LOCAL.test(o));
};
const API_HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const text = (body, status) => new Response(body, { status, headers: API_HEADERS });
const ip = (req) => req.headers.get('CF-Connecting-IP') || 'local';
const limit = (env, req, bucket, max, windowSec) => env.LIMITER.get(env.LIMITER.idFromName(ip(req))).hit(bucket, max, windowSec);

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const m = url.pathname.match(ROOM);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return text('Expected a WebSocket', 426);
      if (!originOk(req, url)) return text('Forbidden', 403);
      if (!(await limit(env, req, 'connect', 60, 600))) return text('Too many connections, try again in a few minutes', 429);
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (url.pathname === '/api/live') { // Corva asks this before it offers the phone button
      try { return new Response(null, { status: (await env.ROOMS.get(env.ROOMS.idFromName('ready')).ready()) ? 204 : 503, headers: API_HEADERS }); } catch { return text('Live sessions are not available here', 503); }
    }
    const a = url.pathname.match(APPROVAL); // Lineshaft: a second signature, see approvals.js
    if (a) {
      if (req.headers.get('Upgrade') !== 'websocket') return text('Expected a WebSocket', 426);
      if (!originOk(req, url)) return text('Forbidden', 403);
      if (!(await limit(env, req, 'approve', 60, 600))) return text('Too many requests, try again in a few minutes', 429);
      return env.APPROVALS.get(env.APPROVALS.idFromName(a[1])).fetch(req);
    }
    if (ATLAS.test(url.pathname)) { // Atlas: tonight's weather and traffic, see atlas.js
      if (req.method !== 'GET') return text('Method not allowed', 405);
      if (!(await limit(env, req, 'atlas', 60, 600))) return text('Too many requests, try again in a few minutes', 429);
      const [answer, status, keep] = await atlas(url, env);
      return Response.json(answer, { status, headers: { ...API_HEADERS, ...(keep && { 'cache-control': `public, max-age=${keep}` }) } });
    }
    if (WORLD.test(url.pathname)) { // Sentinel: real storms, heat and satellites, see world.js
      if (req.method !== 'GET') return text('Method not allowed', 405);
      if (!(await limit(env, req, 'world', 60, 600))) return text('Too many requests, try again in a few minutes', 429);
      return world(url, caches.default, (p) => ctx.waitUntil(p));
    }
    if (url.pathname === '/api/contact') return contact(req, env, ctx);
    if (url.pathname === COUNT) return count(req, env, url);
    if (url.pathname === NUMBERS) return numbers(req, env);
    if (url.pathname === LINK) return link(req, env, url);
    if (url.pathname.startsWith('/api/')) return text('Not found', 404);
    const to = rightAddress(url);
    if (to && (req.method === 'GET' || req.method === 'HEAD')) return new Response(null, { status: 301, headers: { location: to, 'cache-control': 'public, max-age=3600' } });
    const away = hidden(url);
    if (away) return new Response(null, { status: 302, headers: { location: away, 'cache-control': 'no-store' } });
    if (url.pathname.startsWith('/corva/film/')) return part(req, await env.ASSETS.fetch(new Request(url, { method: req.method, headers: [...req.headers].filter(([k]) => !/^(if-)?range$/.test(k)) })));
    return env.ASSETS.fetch(req);
  },
};

// Contact form: sends the visitor's message to Luca through Resend. The API key
// and the destination address are Worker secrets (RESEND_API_KEY, CONTACT_TO),
// so neither is in this public repository.
async function contact(req, env, ctx) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...API_HEADERS, 'content-type': 'application/json' } });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  if (!originOk(req, new URL(req.url))) return json({ ok: false, error: 'origin' }, 403);
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return json({ ok: false, error: 'bad' }, 415);
  const raw = await req.text();
  if (raw.length > 20000) return json({ ok: false, error: 'too-big' }, 413);
  if (!canMail(env)) return json({ ok: false, error: 'not-configured' }, 503);
  let d; try { d = JSON.parse(raw); } catch { return json({ ok: false, error: 'bad' }, 400); }
  const f = (k, n) => String(d?.[k] ?? '').trim().slice(0, n);
  const name = f('name', 120), company = f('company', 160), email = f('email', 200), problem = f('problem', 5000), tools = f('tools', 500);
  const demo = Object.hasOwn(DEMOS, f('from', 20)) ? DEMOS[f('from', 20)] : ''; // the demo they came from
  if (f('website', 200)) return json({ ok: true }); // honeypot: bots fill it, people never see it
  if (!(await limit(env, req, 'contact', 5, 3600))) return json({ ok: false, error: 'rate' }, 429);
  if (!name || !company || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || problem.length < 10) return json({ ok: false, error: 'invalid' }, 400);
  const esc = (x) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const text = `${name} from ${company} (${email})\n\nWhat's not working today:\n${problem}\n\n${tools ? 'What they use now: ' + tools + '\n\n' : ''}${demo ? `Came from the ${demo} demo.\n\n` : ''}Reply to this email to answer them directly.`;
  const html = `<p><b>${esc(name)}</b> from <b>${esc(company)}</b> · <a href="mailto:${esc(email)}">${esc(email)}</a></p><p><b>What's not working today</b><br>${esc(problem).replace(/\n/g, '<br>')}</p>${tools ? `<p><b>What they use now</b><br>${esc(tools)}</p>` : ''}${demo ? `<p><b>Came from</b><br>The ${demo} demo</p>` : ''}<p style="color:#888">Reply to this email to answer them directly.</p>`;
  const sent = await mail(env, { reply_to: email, subject: `${company}: ${problem.split(/[.\n]/)[0].slice(0, 70)}`.replace(/[\r\n\t]+/g, ' '), text, html });
  if (!sent) return json({ ok: false, error: 'send' }, 502);
  ctx.waitUntil(counter(env).add('home', 'sent'));
  return json({ ok: true });
}

// Adds one to a daily total. The page never waits for the answer.
async function count(req, env, url) {
  if (req.method !== 'POST') return text('Method not allowed', 405);
  if (!originOk(req, url)) return text('Forbidden', 403);
  const it = read(await req.text());
  if (!it) return text('Bad request', 400);
  if (isBot(req.headers.get('user-agent'))) return new Response(null, { status: 204, headers: API_HEADERS });
  if (!(await limit(env, req, 'count', 60, 600))) return text('Too many requests', 429);
  await counter(env).add(it.what, it.did);
  return new Response(null, { status: 204, headers: API_HEADERS });
}

async function numbers(req, env) {
  if (req.method !== 'GET') return text('Method not allowed', 405);
  if (!(await limit(env, req, 'numbers', 60, 600))) return text('Too many requests, try again in a few minutes', 429);
  const rows = await counter(env).all((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
  return rows ? Response.json(rows, { headers: API_HEADERS }) : text('Forbidden', 403);
}

// Anyone may press the button, but the link only ever goes to Luca's own inbox.
async function link(req, env, url) {
  if (req.method !== 'POST') return text('Method not allowed', 405);
  if (!originOk(req, url)) return text('Forbidden', 403);
  if (!canMail(env)) return text('Email is not set up here', 503);
  if (!(await limit(env, req, 'link', 3, 3600))) return text('Too many requests, try again in an hour', 429);
  if (!(await env.LIMITER.get(env.LIMITER.idFromName('numbers-link')).hit('day', 10, 86400))) return text('Too many requests, try again tomorrow', 429);
  const at = `${url.origin}/numbers/#${await counter(env).key()}`;
  const sent = await mail(env, {
    subject: 'Your website numbers',
    text: `This link opens your website numbers:\n${at}\n\nAnyone who has it can see them, so keep it to yourself.`,
    html: `<p><a href="${at}">Open your website numbers</a></p><p style="color:#888">Anyone who has this link can see them, so keep it to yourself.</p>`,
  });
  return sent ? new Response(null, { status: 204, headers: API_HEADERS }) : text('The email could not be sent', 502);
}

const MAX_EVENTS = 3000;
const MAX_MSG = 1000 * 1024;      // one message (a new session sends its history in one go)
const MAX_ROOM_BYTES = 8 * 1024 * 1024;
const BURST = { n: 40, ms: 10000 }; // changes per connection
const TTL = 24 * 3600 * 1000;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const GENESIS = '0'.repeat(64);

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS ev (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, body TEXT NOT NULL)');
    const cols = [...this.sql.exec('PRAGMA table_info(ev)')].map((c) => c.name);
    if (!cols.includes('h')) this.sql.exec("ALTER TABLE ev ADD COLUMN h TEXT NOT NULL DEFAULT ''");
    this.q = Promise.resolve();
    this.rate = new Map();
  }

  async fetch(req) {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ kind: 'desktop', hello: false });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /** Answers only if live sessions work at this address. */
  ready() { return true; }

  // One message at a time, so the hash chain is built in a single order.
  webSocketMessage(ws, raw) { return (this.q = this.q.then(() => this.handle(ws, raw)).catch(() => {})); }

  async handle(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return this.err(ws, 'too-big', 'Message too large');
    let msg; try { msg = JSON.parse(raw); } catch { return this.err(ws, 'bad', 'Not JSON'); }
    if (!msg || typeof msg !== 'object') return this.err(ws, 'bad', 'Not a message');
    const att = ws.deserializeAttachment() || {};

    if (msg.type === 'ping') return ws.send(JSON.stringify({ type: 'pong', t: Number(msg.t) || 0 }));

    if (msg.type === 'hello') {
      let meta = await this.ctx.storage.get('meta');
      if (!meta && msg.init?.meta) {
        const im = msg.init.meta;
        meta = { now: Number(im.now) || Date.now(), created: Date.now() };
        await this.ctx.storage.put('meta', meta);
        await this.ctx.storage.setAlarm(Date.now() + TTL);
        const init = Array.isArray(msg.init.events) ? msg.init.events.slice(0, MAX_EVENTS) : [];
        for (const e of init) await this.store(e);
      }
      if (!meta) return this.err(ws, 'no-room', 'This session does not exist or has ended');
      ws.serializeAttachment({ kind: msg.kind === 'phone' ? 'phone' : 'desktop', hello: true });
      const rows = [...this.sql.exec('SELECT body, h FROM ev ORDER BY seq')];
      ws.send(JSON.stringify({ type: 'welcome', meta, events: rows.map((r) => JSON.parse(r.body)), head: rows.at(-1)?.h || GENESIS, devices: this.devices() }));
      return this.presence();
    }

    if (!att.hello) return this.err(ws, 'hello', 'Say hello first');

    if (msg.type === 'event') {
      const now = Date.now();
      const r = (this.rate.get(ws) || []).filter((t) => now - t < BURST.ms);
      if (r.length >= BURST.n) return this.err(ws, 'rate', 'Too many changes at once. Slow down a little.', msg.e?.id);
      r.push(now); this.rate.set(ws, r);
      const res = await this.store(msg.e);
      if (res.error) return this.err(ws, 'bad-event', `Change refused: ${res.error}`, msg.e?.id);
      ws.send(JSON.stringify({ type: 'ack', id: msg.e.id, seq: res.seq, h: res.h }));
      if (!res.dup) this.broadcast({ type: 'event', e: msg.e }, ws);
      return;
    }
    if (msg.type === 'reset') { this.sql.exec('DELETE FROM ev'); return this.broadcast({ type: 'reset' }); }
    if (msg.type === 'end') { this.broadcast({ type: 'ended' }); await this.ctx.storage.deleteAll(); return; }
    return this.err(ws, 'bad', 'Unknown message');
  }

  // Checks a change and appends it to the chain. Returns { seq, h } or { error }.
  async store(e) {
    const why = check(e);
    if (why) return { error: why };
    const have = [...this.sql.exec('SELECT seq, h FROM ev WHERE id = ?', e.id)];
    if (have.length) return { seq: have[0].seq, h: have[0].h, dup: true };
    const { n, bytes } = this.sql.exec('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(body)), 0) AS bytes FROM ev').one();
    if (n >= MAX_EVENTS) return { error: 'session is full' };
    const body = JSON.stringify(e);
    if (bytes + body.length > MAX_ROOM_BYTES) return { error: 'session is full' };
    const prev = [...this.sql.exec('SELECT h FROM ev ORDER BY seq DESC LIMIT 1')][0]?.h || GENESIS;
    const h = await sha256(prev + body);
    this.sql.exec('INSERT INTO ev (id, body, h) VALUES (?, ?, ?)', e.id, body, h);
    return { seq: this.sql.exec('SELECT last_insert_rowid() AS s').one().s, h };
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
  err(ws, code, message, id) { try { ws.send(JSON.stringify({ type: 'error', code, message, id })); } catch { /* gone */ } }

  async webSocketClose(ws) { this.rate.delete(ws); try { ws.close(); } catch { /* already closed */ } this.presence(); }
  async webSocketError(ws) { this.rate.delete(ws); this.presence(); }
  async alarm() { this.broadcast({ type: 'ended' }); await this.ctx.storage.deleteAll(); }
}

// Per-visitor rate limits. One small object per IP address keeps a count per
// bucket for a fixed window. It stores no message content, only counters, and
// clears itself after the longest window.
export class Limiter extends DurableObject {
  async hit(bucket, max, windowSec) {
    const now = Date.now();
    const k = 'b:' + bucket;
    let w = (await this.ctx.storage.get(k)) || { start: now, n: 0 };
    if (now - w.start > windowSec * 1000) w = { start: now, n: 0 };
    w.n++;
    await this.ctx.storage.put(k, w);
    await this.ctx.storage.setAlarm(now + Math.max(2 * 3600, windowSec) * 1000);
    return w.n <= max;
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
