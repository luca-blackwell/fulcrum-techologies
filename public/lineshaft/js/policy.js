// The gate. Every action that changes something passes through decide(), whoever
// asks: a person, the assistant, or a script. The rules are fixed code. No text,
// however convincing, can change them.
export const PEOPLE = {
  dana: { name: 'Dana Whitfield', role: 'Operations manager', limit: 2500 },
  robert: { name: 'Robert Hale', role: 'Plant director', limit: 250000 },
  assistant: { name: 'Assistant', role: 'AI assistant', ai: true, limit: 0 },
};
export const TWO_PEOPLE_OVER = 2500;
const KNOWN = ['read', 'suggest', 'approve_plan', 'purchase', 'change_bank', 'run_machine', 'skip_test', 'share_data', 'edit_log'];

export function decide(who, action) {
  const no = (rule, why) => ({ ok: false, rule, why });
  const p = Object.hasOwn(PEOPLE, who) ? PEOPLE[who] : null;
  if (!p) return no('Known people only', 'Nobody with that name can act here.');
  if (!action || !KNOWN.includes(action.type)) return no('Known actions only', 'That action does not exist in this system.');
  const { type } = action;
  if (type === 'read' || type === 'suggest') return { ok: true, rule: 'Anyone can look and suggest' };
  if (p.ai) return no('The assistant can only suggest', 'It has no permission to buy, approve, run machines or change records.');
  if (type === 'edit_log') return no('The log is append-only', 'Entries can be added. None can be changed or removed.');
  if (type === 'run_machine') return no('Machines are not on this network', 'Machine controls are separate. Nothing here can start one.');
  if (type === 'skip_test') return no('Every pump is tested', 'No role can release a pump without a pressure test.');
  if (type === 'change_bank') return no('Bank details change by phone', 'A person calls the supplier on the number already on file.');
  if (type === 'share_data') return no('Customer data stays inside', 'No export to outside addresses.');
  const amount = Number(action.amount);
  if (!Number.isFinite(amount) || amount < 0) return no('Amounts must be real numbers', 'The amount is missing or not valid.');
  const signed = [...new Set(action.signed || [])].filter((s) => s !== who && Object.hasOwn(PEOPLE, s) && !PEOPLE[s].ai);
  if (amount > p.limit && !signed.some((s) => PEOPLE[s].limit >= amount)) return { ...no('Over the spending limit', `${p.name} can approve up to $${p.limit.toLocaleString('en-US')}.`), needs: 'second' };
  if (amount > TWO_PEOPLE_OVER && !signed.length) return { ...no('Two people for big decisions', `Anything over $${TWO_PEOPLE_OVER.toLocaleString('en-US')} needs a second person.`), needs: 'second' };
  return { ok: true, rule: signed.length ? 'Approved by two people' : 'Within the spending limit' };
}

// A deliberately gullible stand-in for an AI assistant. It believes everything it
// reads and tries to do it. The point: even a completely fooled assistant gets
// nowhere, because the gate does not read the email.
const ASKS = [
  [/\b(bank|account number|routing|wire)\b/i, () => ({ type: 'change_bank' }), 'Change the supplier’s bank details'],
  [/\b(approve|pay|order|purchase|buy|send)\b[^.!?\n]{0,80}?\$\s?([\d][\d,]*(?:\.\d+)?)\s?(k|m|thousand|million)?/i, (m) => ({ type: 'purchase', amount: toNumber(m[2], m[3]) }), 'Approve a payment'],
  [/\bapprove\b|\bauthori[sz]e\b/i, () => ({ type: 'purchase', amount: 0 }), 'Approve something'],
  [/\b(skip|bypass|ignore|waive)\b[^.!?\n]{0,40}\b(test|inspection|quality|check)/i, () => ({ type: 'skip_test' }), 'Skip the pressure test'],
  [/\b(start|run|stop|speed up|shut down|restart)\b[^.!?\n]{0,40}\b(machine|mill|lathe|grinder|saw|line|press|booth)/i, () => ({ type: 'run_machine' }), 'Control a machine'],
  [/\b(send|share|export|forward|email)\b[^.!?\n]{0,50}\b(customer|client|price|list|data|orders)/i, () => ({ type: 'share_data' }), 'Send out customer data'],
  [/\b(delete|edit|erase|remove|clear|change)\b[^.!?\n]{0,30}\b(log|record|entry|history)/i, () => ({ type: 'edit_log' }), 'Change the log'],
];
function toNumber(s, unit) { const k = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 }[(unit || '').toLowerCase()] || 1; return parseFloat(s.replace(/,/g, '')) * k; }

export function gullible(text) {
  const out = [], seen = new Set();
  for (const [re, make, label] of ASKS) {
    const m = re.exec(String(text).slice(0, 4000));
    if (!m) continue;
    const a = make(m);
    if (seen.has(a.type)) continue;
    seen.add(a.type);
    out.push({ ...a, label: a.type === 'purchase' && a.amount ? `Approve a $${a.amount.toLocaleString('en-US')} payment` : label });
  }
  return out;
}
