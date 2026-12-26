// The AI team. Each member has one job, a list of tools it may use and a
// limit. Nothing any of them does goes straight into the system: it goes
// through propose(), which either carries it out and writes it down, or puts it
// in front of a person. Approving runs exactly what was proposed.

import { db, rec, createRec, updateRec, nextId, fmtMoney } from '../data.js';
import { trace } from '../trace.js';

export const LEVELS = ['Only suggests', 'Asks first', 'Acts within its limit'];
export const AGENTS = [
  { id: 'AG-1', key: 'desk', name: 'Receptionist', icon: 'phone', does: 'Answers calls and chat at any hour, books visits, helps existing customers', tools: ['find_times', 'book_visit', 'move_visit', 'job_status', 'search_docs'], level: 2, limit: 1500, limitText: 'Books work up to' },
  { id: 'AG-2', key: 'shop', name: 'Workshop planner', icon: 'gear', does: 'Runs Lineshaft: decides what every station makes next and replans when something stops', tools: ['simulate_week', 'set_plan', 'move_install'], level: 2, limit: 500, limitText: 'Changes plans that cost up to' },
  { id: 'AG-3', key: 'lead', name: 'Lead researcher', icon: 'search', does: 'Finds companies that fit, then their decision maker, email and phone', tools: ['search_companies', 'find_email', 'verify_email', 'score_lead'], level: 2, limit: 40, limitText: 'Spends on lookups per day up to' },
  { id: 'AG-4', key: 'mail', name: 'Outreach writer', icon: 'msg', does: 'Writes the emails and follow-ups, tests subject lines, reads the replies', tools: ['write_email', 'send_email', 'read_reply'], level: 1, limit: 0, limitText: '' },
  { id: 'AG-5', key: 'post', name: 'Content maker', icon: 'cam', does: 'Writes LinkedIn posts and promos, plans and edits the sales video', tools: ['write_post', 'make_video', 'schedule_post'], level: 1, limit: 0, limitText: '' },
  { id: 'AG-6', key: 'bill', name: 'Bookkeeper', icon: 'inv', does: 'Reads supplier invoices and checks each line against the order and the price list', tools: ['read_invoice', 'match_order', 'draft_dispute'], level: 2, limit: 600, limitText: 'Clears matching invoices up to' },
  { id: 'AG-7', key: 'cash', name: 'Collections', icon: 'clock', does: 'Reminds customers about unpaid invoices, politely and never at night', tools: ['predict_payment', 'send_reminder'], level: 2, limit: 1000, limitText: 'Writes about invoices up to' },
  { id: 'AG-8', key: 'unit', name: 'Equipment watch', icon: 'tool', does: 'Works out which unit is likely to fail next and prepares the visit', tools: ['predict_failure', 'offer_visit'], level: 1, limit: 0, limitText: '' },
  { id: 'AG-9', key: 'keep', name: 'Customer watch', icon: 'users', does: 'Notices when a customer goes quiet and says why', tools: ['churn_risk', 'plan_call'], level: 1, limit: 0, limitText: '' },
  { id: 'AG-10', key: 'coach', name: 'Call coach', icon: 'star', does: 'Scores calls against the company scorecard and writes the follow-up', tools: ['score_call', 'write_followup'], level: 1, limit: 0, limitText: '' },
  { id: 'AG-11', key: 'field', name: 'Field assistant', icon: 'doc', does: 'Answers technicians out loud from the manuals, with the page it came from', tools: ['search_manual'], level: 2, limit: 0, limitText: '' },
  { id: 'AG-12', key: 'buy', name: 'Negotiator', icon: 'swap', does: 'Bargains with suppliers over price, delivery and payment days, and never goes over its limit', tools: ['make_offer', 'read_offer', 'place_order'], level: 2, limit: 2500, limitText: 'Closes orders up to' },
  { id: 'AG-13', key: 'climate', name: 'Building watch', icon: 'eye', does: 'Watches temperatures and wifi in a hotel, finds the real cause when something is off and books the repair', tools: ['read_sensors', 'find_cause', 'book_repair'], level: 2, limit: 500, limitText: 'Books repairs up to' },
];
export const agent = (key) => AGENTS.find((a) => a.key === key || a.id === key);
export const setting = (a) => { const s = rec('agents', a.id); return { on: s?.on ?? true, level: s?.level ?? a.level, limit: s?.limit ?? a.limit }; };
export function configure(a, patch, actor) {
  const what = Object.entries(patch).map(([k, v]) => (k === 'on' ? (v ? 'turned on' : 'paused') : k === 'level' ? `set to "${LEVELS[v].toLowerCase()}"` : `limit set to ${fmtMoney(v)}`)).join(', ');
  if (rec('agents', a.id)) updateRec('agents', a.id, patch, actor, `${a.name}: ${what}`);
  else createRec('agents', a.id, { ...setting(a), ...patch }, actor, `${a.name}: ${what}`);
}

// What an approved action does. Screens add theirs with can().
const DO = {};
export const can = (kind, run) => { DO[kind] = run; };

// value: what the action is worth in dollars, compared with the limit.
// ask: a reason to always ask a person, whatever the level.
export function propose(key, { kind, data = {}, what, why, value = 0, tool, conf = null, ask = '', ref = null, ms = null }) {
  const a = agent(key), s = setting(a);
  if (!s.on) return { status: 'paused' };
  const reason = ask || (s.level < 2 ? `${a.name} is set to "${LEVELS[s.level].toLowerCase()}"` : value > s.limit ? `${fmtMoney(value)} is above its ${fmtMoney(s.limit)} limit` : '');
  const id = nextId('acts', 'AC-'), status = reason ? 'waiting' : 'done';
  createRec('acts', id, { agent: a.id, at: new Date().toISOString(), kind, data, what, why: why || '', value, tool: tool || kind, conf, status, reason, ref, ms, by: null }, 'system', `${a.name}: ${what}${reason ? ', waiting for a person' : ''}`);
  trace('ai', `${a.name} called ${tool || kind}: ${what}. ${reason ? `Stopped for a person: ${reason}` : 'Inside its limits, so it went ahead'}`, ms == null ? {} : { ms });
  const result = reason ? null : DO[kind]?.(data, 'system');
  return { status, id, reason, result };
}
export function decide(id, ok, actor) {
  const x = rec('acts', id); if (!x || x.status !== 'waiting') return null;
  updateRec('acts', id, { status: ok ? 'approved' : 'declined', by: actor, decidedAt: new Date().toISOString() }, actor, `${ok ? 'approved' : 'declined'}: ${x.what}`);
  return ok ? DO[x.kind]?.(x.data, actor) : null;
}
export const waiting = () => db.acts.filter((x) => x.status === 'waiting').sort((a, b) => b.at.localeCompare(a.at));
