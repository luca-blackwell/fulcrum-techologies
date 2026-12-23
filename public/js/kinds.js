// What the site counts, shared by the server and the private numbers page.
export const DEMOS = { corva: 'Corva', sentinel: 'Sentinel', lineshaft: 'Lineshaft', atlas: 'Atlas' };
export const DEMO_STEPS = ['open', 'tour', 'end', 'alone', 'talk'];

/** `sent` is missing on purpose: only the server may count a message, once it is on its way. */
export const known = (what, did) => (what === 'home' ? did === 'open' : Object.hasOwn(DEMOS, what) && DEMO_STEPS.includes(did));
