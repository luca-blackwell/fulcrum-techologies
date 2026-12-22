// The gate. Every action that changes something passes through decide(), whoever
// asks. The rules are fixed code, and the server runs the same ones.
export const PEOPLE = {
  dana: { name: 'Dana Whitfield', role: 'Operations manager', limit: 2500 },
  robert: { name: 'Robert Hale', role: 'Plant director', limit: 250000 },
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
  if (type === 'edit_log') return no('The log is append-only', 'Entries can be added. None can be changed or removed.');
  if (type === 'run_machine') return no('Machines are not on this network', 'Machine controls are separate. Nothing here can start one.');
  if (type === 'skip_test') return no('Every pump is tested', 'No role can release a pump without a pressure test.');
  if (type === 'change_bank') return no('Bank details change by phone', 'A person calls the supplier on the number already on file.');
  if (type === 'share_data') return no('Customer data stays inside', 'No export to outside addresses.');
  const amount = Number(action.amount);
  if (!Number.isFinite(amount) || amount < 0) return no('Amounts must be real numbers', 'The amount is missing or not valid.');
  const signed = [...new Set(action.signed || [])].filter((s) => s !== who && Object.hasOwn(PEOPLE, s));
  if (amount > p.limit && !signed.some((s) => PEOPLE[s].limit >= amount)) return { ...no('Over the spending limit', `${p.name} can approve up to $${p.limit.toLocaleString('en-US')}.`), needs: 'second' };
  if (amount > TWO_PEOPLE_OVER && !signed.length) return { ...no('Two people for big decisions', `Anything over $${TWO_PEOPLE_OVER.toLocaleString('en-US')} needs a second person.`), needs: 'second' };
  return { ok: true, rule: signed.length ? 'Approved by two people' : 'Within the spending limit' };
}
