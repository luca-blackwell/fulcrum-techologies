// The decision log. Each entry carries the fingerprint of the one before it, and
// each fingerprint is signed with a key that cannot be copied out of the browser.
// Change one letter anywhere and every entry after it stops matching.
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const body = (e) => JSON.stringify([e.n, e.at, e.who, e.what, e.prev]);

export class Ledger {
  constructor() { this.entries = []; this.key = null; this.busy = Promise.resolve(); }
  // Entries are written strictly one after another, whatever order callers finish in.
  add(at, who, what) { return (this.busy = this.busy.then(() => this.#add(at, who, what))); }
  async #add(at, who, what) {
    this.key ||= await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const last = this.entries.at(-1), e = { n: this.entries.length + 1, at, who, what, prev: last ? last.hash : '0'.repeat(64) };
    e.hash = hex(await crypto.subtle.digest('SHA-256', enc.encode(body(e))));
    e.sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.key.privateKey, enc.encode(e.hash)));
    this.entries.push(e);
    return e;
  }
  // Index of the first entry that does not add up, or -1 when all is well.
  async verify(list = this.entries) {
    await this.busy;
    let prev = '0'.repeat(64);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.prev !== prev || e.n !== i + 1 || hex(await crypto.subtle.digest('SHA-256', enc.encode(body(e)))) !== e.hash) return i;
      if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, this.key.publicKey, e.sig, enc.encode(e.hash)))) return i;
      prev = e.hash;
    }
    return -1;
  }
}
