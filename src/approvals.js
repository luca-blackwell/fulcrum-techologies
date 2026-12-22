// Approvals for the Lineshaft demo. /api/lineshaft/:id is a WebSocket, and each
// id is one Durable Object holding one request for a second signature.
//
// The rules live in public/lineshaft/js/desk.js, which redoes the factory's week
// from scratch and never uses a price it was given. This file only carries
// messages, keeps the state and deletes it all after fifteen minutes.
import { DurableObject } from 'cloudflare:workers';
import { Desk } from '../public/lineshaft/js/desk.js';

export const APPROVAL = /^\/api\/lineshaft\/([a-z0-9]{12})$/;
const MAX_MSG = 200 * 1024, MAX_SOCKETS = 6, TTL = 15 * 60 * 1000;

export class Approvals extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.queue = Promise.resolve(); }

  async fetch(req) {
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response('Too many devices', { status: 429 });
    const room = new URL(req.url).pathname.match(APPROVAL)[1], pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ room });
    await this.ctx.storage.setAlarm(Date.now() + TTL);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // One message at a time, so two answers can never race each other.
  webSocketMessage(ws, raw) { return (this.queue = this.queue.then(() => this.#take(ws, raw)).catch(() => ws.close(1011, 'error'))); }

  async #take(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return ws.close(1009, 'Too large');
    let msg; try { msg = JSON.parse(raw); } catch { return ws.close(1007, 'Not JSON'); }
    const { room } = ws.deserializeAttachment(), desk = new Desk(room, (await this.ctx.storage.get('state')) || null);
    const reply = await desk.handle(msg);
    if (desk.state) await this.ctx.storage.put('state', desk.state);
    ws.send(JSON.stringify(reply));
    // Tell the other devices when someone joins or answers. No keys, no codes.
    if (reply.ok && (reply.type === 'join' || reply.type === 'answer')) {
      const news = JSON.stringify({ news: reply.type, status: desk.state.status, digest: desk.state.digest });
      for (const other of this.ctx.getWebSockets()) if (other !== ws) { try { other.send(news); } catch { /* gone */ } }
    }
  }

  webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } }
  async alarm() { for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'Ended'); await this.ctx.storage.deleteAll(); }
}
