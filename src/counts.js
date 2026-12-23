// Visitor counting without visitors: only totals per day, such as "Corva was
// opened 12 times on 2026-12-23". No cookie, no id, no address, no browser
// details are stored, so nobody can be told apart or followed.
//
// POST /api/count          { what, did } adds one to today's total
// GET  /api/numbers        every total, for whoever has the key
// POST /api/numbers/link   emails the private link to Luca, and to nobody else
import { DurableObject } from 'cloudflare:workers';
import { known } from '../public/js/kinds.js';

export const COUNT = '/api/count', NUMBERS = '/api/numbers', LINK = '/api/numbers/link';
export const counter = (env) => env.COUNTER.get(env.COUNTER.idFromName('site'));

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor/i;
/** Search engines and test browsers run pages too. They aren't visitors. */
export const isBot = (agent) => !agent || BOT.test(agent);

/** What the page sent, if it is one of the few things we count. Otherwise null. */
export function read(raw) {
  if (raw.length > 100) return null;
  try { const { what, did } = JSON.parse(raw); return known(what, did) ? { what, did } : null; } catch { return null; }
}

export class Counter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS n (day TEXT, what TEXT, did TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, what, did)) WITHOUT ROWID');
  }

  add(what, did) {
    const day = new Date().toISOString().slice(0, 10);
    this.sql.exec('INSERT INTO n VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', day, what, did);
  }

  // Made once, the first time a link is asked for, and kept.
  async key() {
    let key = await this.ctx.storage.get('key');
    if (!key) {
      key = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
      await this.ctx.storage.put('key', key);
    }
    return key;
  }

  /** Every total, oldest first, or null when the key is wrong. */
  async all(given) {
    const key = await this.ctx.storage.get('key');
    if (!key || !/^[0-9a-f]{48}$/.test(given)) return null;
    const enc = new TextEncoder();
    if (!crypto.subtle.timingSafeEqual(enc.encode(given), enc.encode(key))) return null;
    return [...this.sql.exec('SELECT day, what, did, n FROM n ORDER BY day')];
  }
}
