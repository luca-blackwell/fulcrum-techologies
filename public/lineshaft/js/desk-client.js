// The browser's side of an approval: one short WebSocket conversation with the
// server. Used by the demo, by the phone page and by the attack lab.
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';

// 12 letters picked without bias: about 59 bits.
export function newRoom() {
  let id = '';
  while (id.length < 12) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && id.length < 12) id += ALPHA[b % 31];
  return id;
}

export class DeskClient {
  // onNews gets whatever the server says without being asked, such as "approved".
  constructor(room, onNews = null) { this.room = room; this.onNews = onNews; this.ws = null; this.waiting = []; this.closed = false; }

  connect(ms = 6000) {
    if (this.ws?.readyState === 1) return Promise.resolve();
    return new Promise((res, rej) => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/lineshaft/${this.room}`);
      const timer = setTimeout(() => { ws.close(); rej(new Error('offline')); }, ms);
      ws.onopen = () => { clearTimeout(timer); this.ws = ws; res(); };
      ws.onerror = () => { clearTimeout(timer); rej(new Error('offline')); };
      ws.onclose = () => { if (this.ws === ws) this.ws = null; this.waiting.splice(0).forEach((w) => w.rej(new Error('offline'))); };
      ws.onmessage = ({ data }) => {
        let m; try { m = JSON.parse(data); } catch { return; }
        if (m.news) this.onNews?.(m); else this.waiting.shift()?.res(m);
      };
    });
  }

  // Replies come back in the order the messages were sent.
  async send(msg) {
    await this.connect();
    return new Promise((res, rej) => { this.waiting.push({ res, rej }); this.ws.send(JSON.stringify(msg)); });
  }

  close() { this.closed = true; this.ws?.close(); }
}
