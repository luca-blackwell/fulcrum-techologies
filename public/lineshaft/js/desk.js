// The approval desk: where a second person signs for big spending from another
// device. The same code runs on the server (src/approvals.js) and in the tests.
//
// What it believes: nothing it can work out by itself. The browser sends what
// happened at the factory and which plan was picked. The desk runs that week
// again and uses its own price. After that it only listens to two keys: the
// one that asked, and the one that scanned the code. They can't be the same.
import { MACHINES, ITEMS, COMPANY } from './data.js';
import { replay } from './session.js';
import { decide, PEOPLE } from './policy.js';
import { personAt } from './trace.js';
import { when } from './util.js';

export const LIFETIME = 10 * 60 * 1000; // a request is good for ten minutes
const MAX_REFUSED = 20;                  // then the request closes for good
const CURVE = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };

const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
export const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

// ---------------------------------------------------------------- keys, on each device
// The private half can't be read out of the browser, not even by this page.
export async function newKey() {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['sign', 'verify']);
  return {
    pub: hex(await crypto.subtle.exportKey('raw', pair.publicKey)),
    sign: async (text) => hex(await crypto.subtle.sign(SIGN, pair.privateKey, enc.encode(text))),
  };
}
const isKey = (k) => typeof k === 'string' && /^04[0-9a-f]{128}$/.test(k);
async function signedBy(pub, sig, text) {
  if (!isKey(pub) || typeof sig !== 'string' || !/^[0-9a-f]{128}$/.test(sig)) return false;
  const key = await crypto.subtle.importKey('raw', unhex(pub), CURVE, false, ['verify']);
  return crypto.subtle.verify(SIGN, key, unhex(sig), enc.encode(text));
}

// The exact words each key signs. Every one names the request, so a signature
// can't be lifted from one request and used on another.
export const words = {
  ask: (room, digest) => `lineshaft/1 ask ${room} ${digest}`,
  join: (room, ticket) => `lineshaft/1 join ${room} ${ticket}`,
  answer: (room, digest, nonce, yes) => `lineshaft/1 ${yes ? 'approve' : 'refuse'} ${room} ${digest} ${nonce}`,
};
export const digestOf = (acts) => sha(JSON.stringify(acts));

// ---------------------------------------------------------------- the desk
class Refused extends Error { constructor(rule, why) { super(why); this.rule = rule; } }
const no = (rule, why) => { throw new Refused(rule, why); };

function whatHappened(s) {
  const { hit, st, until } = s;
  if (hit.kind === 'machine') return `${MACHINES[hit.m].name} is down until ${when(until)}`;
  if (hit.kind === 'person') return `${personAt(hit.s, st.cal.wall(st.t))} went home sick`;
  return `The ${ITEMS[st.lots[hit.lot].item].name.toLowerCase()} delivery is two days late`;
}

export class Desk {
  // `state` is plain data, so the server can store it between messages.
  constructor(room, state = null, now = () => Date.now()) { this.room = room; this.state = state; this.now = now; }

  // One message in, one reply out. A refusal is a reply too, and it is counted.
  async handle(msg) {
    const kind = msg?.type;
    try {
      if (!['open', 'join', 'answer', 'look'].includes(kind)) no('Unknown message', 'The desk does not know that message.');
      if (kind !== 'open') this.#alive();
      return { ok: true, type: kind, ...(await this[kind](msg)) };
    } catch (e) {
      if (this.state && ++this.state.refused >= MAX_REFUSED && this.state.status === 'waiting') this.state.status = 'closed';
      const known = e instanceof Refused;
      return { ok: false, type: kind, rule: known ? e.rule : 'Not a valid request', why: known ? e.message : 'The request does not describe a week that could happen.' };
    }
  }

  #alive() {
    if (!this.state) no('No such request', 'This request does not exist, or it has ended.');
    if (this.now() > this.state.expires) no('Too late', 'A request is good for ten minutes. Ask again.');
  }

  // Dana's browser asks. The price is worked out here; hers only has to match.
  async open({ pub, sig, acts, spend }) {
    if (this.state) no('Already asked', 'A request can’t be replaced after it was made.');
    const digest = await digestOf(acts ?? null);
    if (!(await signedBy(pub, sig, words.ask(this.room, digest)))) no('Bad signature', 'The request isn’t signed by the key that sent it.');
    const s = replay(acts), q = s.quote;
    if (!q || !s.acts.at(-1).pick) no('Nothing to approve', 'No plan was picked.');
    if (typeof spend !== 'number' || !(Math.abs(spend - q.spend) < 0.01)) no('Wrong price', `The server worked it out again and got $${Math.round(q.spend).toLocaleString('en-US')}.`);
    const ticket = random(16);
    this.state = {
      status: 'waiting', digest, asker: pub, signer: null, ticket: await sha(ticket), nonce: random(16), refused: 0, expires: this.now() + LIFETIME,
      summary: { company: COMPANY.name, by: PEOPLE.dana.name, title: whatHappened(s), option: q.name, spend: q.spend, late: q.late, fees: s.plan.fees, nothing: q.nothing },
    };
    return { digest, ticket, summary: this.state.summary, expires: this.state.expires };
  }

  // The phone that scanned the code. The code works once, for one key.
  async join({ pub, sig, ticket }) {
    const s = this.state;
    if (typeof ticket !== 'string' || (await sha(ticket)) !== s.ticket) no('Wrong code', s.signer ? 'That code was already used.' : 'That code doesn’t match this request.');
    if (!(await signedBy(pub, sig, words.join(this.room, ticket)))) no('Bad signature', 'The device could not prove it holds its key.');
    if (pub === s.asker) no('Same device key', 'Nobody can approve their own request.');
    s.signer = pub; s.ticket = '';
    return { digest: s.digest, nonce: s.nonce, summary: s.summary, expires: s.expires };
  }

  // Robert's answer, signed over this exact plan and price.
  async answer({ yes, sig }) {
    const s = this.state;
    if (s.status !== 'waiting') no('Already answered', 'An answer counts once. It can’t be sent again.');
    if (!s.signer) no('Nobody signed in', 'No second device has scanned the code yet.');
    if (typeof yes !== 'boolean' || !(await signedBy(s.signer, sig, words.answer(this.room, s.digest, s.nonce, yes)))) no('Bad signature', 'That answer isn’t signed by the second person’s device.');
    if (yes) {
      const v = decide('robert', { type: 'approve_plan', amount: Math.max(0, s.summary.spend), signed: ['dana'] });
      if (!v.ok) no(v.rule, v.why);
    }
    s.status = yes ? 'approved' : 'refused';
    return { status: s.status, digest: s.digest };
  }

  // Where things stand, for a device that lost its connection.
  async look() { return { status: this.state.status, digest: this.state.digest, joined: !!this.state.signer }; }
}
