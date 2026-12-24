// The rest of the made-up company: workshop orders, calls, leads, posts,
// supplier invoices and what the AI team did lately. Written by hand and added
// after data.js has built the jobs, so nothing random happens here.

const H = 3600000, D = 86400000;
const iso = (t) => new Date(t).toISOString();

// The next working days, today first when it is one.
export function workDays(today, n) {
  const out = []; for (let d = 0; out.length < n; d++) { const x = new Date(today); x.setDate(x.getDate() + d); if (x.getDay() % 6) out.push(x); } return out;
}

// customer, working day, hour, what the workshop has to make, price
const DUCTS = [
  ['Lakeside Hotels', 4, 10, 'rect', 24, 22, 'gray', 3180], ['Atlas Coworking', 3, 15, 'round', 25, 24, 'gray', 2240], ['Northside Clinics', 3, 13, 'plenum', 4, 24, 'white', 2860],
  ['Hill Country Bank', 2, 10, 'cover', 19, 22, 'white', 1940], ['Copper Kitchen Group', 3, 8, 'hood', 2, 20, 'black', 3560], ['Lumen Gyms', 2, 8, 'rect', 23, 24, 'gray', 3420],
  ['Pinecrest Schools', 4, 13, 'round', 33, 26, 'gray', 3050], ['Starlight Cinemas', 2, 13, 'plenum', 7, 24, 'black', 3340], ['Market Street Foods', 2, 13, 'cover', 32, 22, 'white', 2110],
  ['Bluebonnet Retail', 4, 10, 'elbow', 23, 24, 'gray', 1980], ['Ridgeline Offices', 3, 15, 'rect', 22, 22, 'gray', 2590],
];
export const COUNTER = [ // sold over the counter or made for the vans
  { id: 'SO-409', name: 'Van stock', product: 'elbow', qty: 18, gauge: 26, color: 'gray', due: 2300, rate: 30 },
  { id: 'SO-410', name: 'Travis Sheet Metal', product: 'cover', qty: 14, gauge: 22, color: 'black', due: 1500, rate: 90 },
  { id: 'SO-411', name: 'Hillside Builders', product: 'round', qty: 16, gauge: 24, color: 'gray', due: 1100, rate: 110 },
  { id: 'SO-412', name: 'Van stock', product: 'rect', qty: 10, gauge: 26, color: 'gray', due: 2350, rate: 30 },
];

const CALLS = [
  { id: 'CL-301', d: 0, h: 9.2, by: 'u3', who: 'Dana Whitfield', from: 'Hill Country Bank', topic: 'Fire alarm test', lines: [['s', 'Corva, this is Megan, how can I help?'], ['c', 'Hi, the inspector wants proof that our fire alarms were tested this quarter.'], ['s', 'Okay. Which branch is that?'], ['c', 'All three of them, actually. We are a little stressed, he is back on Monday.'], ['s', 'I can send someone. It is 290 dollars per branch.'], ['c', 'Hmm. That is more than last time.'], ['s', 'Yeah, prices went up this year.'], ['c', 'Okay. Let me check with my manager and I will call you back.'], ['s', 'Sure, no problem. Bye.']] },
  { id: 'CL-302', d: 1, h: 14.5, by: 'u2', who: 'Marcus Bell', from: 'Copper Kitchen Group', topic: 'Exhaust hood', lines: [['s', 'Corva, Jake speaking. What is going on today?'], ['c', 'The hood over our grill is not pulling smoke anymore. The kitchen is unbearable.'], ['s', 'That sounds rough. Is it one kitchen or more than one, and since when?'], ['c', 'Just the one on South First, since Tuesday.'], ['s', 'And is the fan still turning, or is it silent?'], ['c', 'It turns, but the metal is bent and there is a gap.'], ['s', 'Then the fan is fine and the hood is the problem. We make those in our own workshop, so you would not wait weeks for a supplier.'], ['c', 'What does it cost? The other company said 4,200.'], ['s', 'A new hood installed is about 3,560, and that includes a one year warranty. The reason we can do it for less is that we cut and weld it here.'], ['c', 'That is better than I thought. When could you do it?'], ['s', 'I have Thursday at 8 AM, before you open. Shall I put you down for that?'], ['c', 'Yes, please do.'], ['s', 'Done. You will get a text now with the time and the price, and Mike will call you when he is on his way.']] },
  { id: 'CL-303', d: 2, h: 11.1, by: 'u3', who: 'Priscilla Vance', from: 'Cedar Spas', topic: 'Complaint', lines: [['s', 'Corva, this is Megan.'], ['c', 'Hi. This is the second time your technician came late and did not finish.'], ['s', 'Oh. Which job was that?'], ['c', 'The ventilation at our downtown spa. We had to close two rooms.'], ['s', 'I am sorry about that. I can look into it.'], ['c', 'Honestly we are thinking about using somebody else.'], ['s', 'I understand. I will tell the team about it.'], ['c', 'Fine.'], ['s', 'Okay, have a good day.']] },
  { id: 'CL-304', d: 1, h: 23.4, by: 'AG-1', who: 'Greg Olmos', from: 'Sunbelt Parking', topic: 'Lights out', ai: true, job: true, lines: [['s', 'Corva Facilities. You are talking to the AI assistant, how can I help?'], ['c', 'Hey, half the lights on level two of our garage on Fifth are out.'], ['s', 'Thanks for calling it in. Is anyone in danger right now, or is it only dark?'], ['c', 'Only dark. We put cones up.'], ['s', 'Good call. I can have an electrician there at 8 AM tomorrow. Does that work?'], ['c', 'Yes. Perfect.'], ['s', 'You are booked for 8 AM. The visit starts from 150 dollars, and I just texted you the details.']] },
];

export const LEADS = [
  ['Juniper Row Apartments', 'Apartments', 'East Austin', 46, 6, 'Posted a job ad for a maintenance manager 9 days ago', 'Priya Shah', 'Property manager', 'replied', 18400],
  ['Mesa Verde Dental Group', 'Dental offices', 'Round Rock', 58, 5, 'Opened a second location last month', 'Neil Hartman', 'Operations director', 'meeting', 14200],
  ['Lonestar Cold Storage', 'Warehousing', 'Pflugerville', 120, 2, 'Building permit for a new cooling plant', 'Tessa Quinn', 'Facilities manager', 'contacted', 31500],
  ['Barton Hill Academy', 'Private school', 'South Austin', 85, 3, 'Failed a fire inspection in the public record', 'Colin Reeve', 'Head of operations', 'contacted', 12800],
  ['Pecan Street Hotels', 'Hotel group', 'Downtown', 140, 4, 'Reviews mention warm rooms 11 times this summer', 'Alicia Romero', 'General manager', 'replied', 42600],
  ['Hightower Fitness', 'Gym chain', 'Cedar Park', 64, 5, 'Their current provider closed in October', 'Ben Lachlan', 'Owner', 'meeting', 21900],
  ['Riverbend Veterinary', 'Animal clinic', 'Westlake', 32, 2, 'Moved to a building from 1978', 'Sofia Lindqvist', 'Practice manager', 'new', 7600],
  ['Alamo Print Works', 'Printing plant', 'San Marcos', 75, 1, 'Hiring a second shift', 'Dwight Paulson', 'Plant manager', 'new', 16800],
  ['Oakline Senior Homes', 'Senior living', 'Georgetown', 95, 4, 'Three air conditioning permits in two years', 'Marian Cole', 'Regional director', 'new', 38200],
  ['Violet Crown Theaters', 'Movie theaters', 'North Austin', 54, 3, 'Asked about repairs in a local owners group', 'Jonah Pike', 'Operations manager', 'won', 19700],
  ['Travis County Libraries', 'Public buildings', 'Austin', 210, 9, 'Maintenance tender closes in 24 days', 'Helen Marsh', 'Purchasing officer', 'new', 54000],
  ['Blue Heron Brewery', 'Brewery', 'East Austin', 41, 2, 'New taproom under construction', 'Caleb Stone', 'Co-owner', 'lost', 9800],
];
const site = (n) => n.toLowerCase().replace(/[^a-z]/g, '') + '.example';

const POSTS = [
  { kind: 'post', status: 'published', d: -9, title: 'The five-minute vent check', text: 'Your vents can tell you a lot in five minutes.\n\nHold a sheet of paper under each one. If it barely moves, air is getting lost on the way, usually at a loose duct seam.\n\nWe found this in 7 of the last 10 offices we visited. Closing the seams took one morning each.', n: { seen: 2140, likes: 38, talks: 3 } },
  { kind: 'post', status: 'published', d: -4, title: 'Why we make our own ducts', text: 'We used to wait eleven days for a custom duct.\n\nNow we cut, bend and weld them in our own shop, and most jobs are ready in two or three days. The hotel does not have to close a floor while we wait for a truck.', n: { seen: 3380, likes: 71, talks: 6 } },
  { kind: 'post', status: 'scheduled', d: 1, title: 'What a night call looks like', text: 'At 2:14 AM a pipe burst above an apartment.\n\nOur assistant picked up on the first ring, told the caller how to close the valve, and had a plumber booked for 7:30 AM.\n\nNobody on our team woke up. The water was off in four minutes.' },
  { kind: 'promo', status: 'draft', d: 6, title: 'Winter boiler check', text: 'A full boiler check for $180 before the first freeze, normally $220.\n\nWe test the safety valve, clean the burner and leave you a one-page report with photos.\n\nUntil January 31, for up to 40 buildings. Which morning suits you?' },
];

export function seedMore({ staff, customers, jobs, today, now, blank }) {
  const cust = (n) => customers.find((c) => c.name === n), days = workDays(today, 6);
  // Whoever phoned is the person we know there.
  for (const k of CALLS) { const c = cust(k.from); if (c) { c.contact = k.who; c.email = `${k.who.split(' ')[0].toLowerCase()}@${c.email.split('@')[1]}`; } }
  const hvac = staff.filter((s) => /HVAC/.test(s.skills || ''));
  let n = 20600;

  // Two customers who have gone quiet, for Customer watch to notice.
  for (const [name, quiet, to] of [['Cedar Spas', 21, 'Frontier Logistics'], ['Volta Labs', 17, 'Greenleaf Pharmacy']]) {
    const a = cust(name), b = cust(to);
    for (const j of jobs) if (j.customerId === a.id && now - new Date(j.start) < quiet * D) { j.customerId = b.id; j.siteId = b.sites[0].id; }
  }

  // Ducts to install. Each one waits for the workshop.
  const made = DUCTS.map(([name, d, h, product, qty, gauge, color, price], i) => {
    const c = cust(name), start = new Date(days[d]); start.setHours(h, 0, 0, 0);
    const busy = (t) => jobs.some((j) => j.techId === t.id && Math.abs(new Date(j.start) - start) < 5 * H && j.status !== 'cancelled');
    const tech = hvac.find((t, k) => k >= i % hvac.length && !busy(t)) || hvac[i % hvac.length];
    const j = { id: 'J-' + n++, customerId: c.id, siteId: c.sites[0].id, title: 'Duct replacement', techId: tech.id, status: 'scheduled', start: start.toISOString(), hours: 6, price, notes: 'Parts come from our own workshop.', approved: true, ...blank, photos: [], made: { id: 'SO-' + (420 + i), product, qty, gauge, color } };
    jobs.push(j); return j;
  });

  const calls = CALLS.map(({ d, h, job, ...c }) => ({ ...c, at: iso(Math.min(today.getTime() - d * D + h * H, now - 9 * 60000)), secs: Math.round(c.lines.reduce((s, [, t]) => s + t.split(' ').length, 0) / 2.5 + c.lines.length * 0.8) }));
  const leads = LEADS.map(([name, kind, city, people, sites, signal, who, title, stage, value], i) => ({ id: 'LD-' + (601 + i), name, kind, city, people, sites, signal, who, title, stage, value, email: stage === 'new' ? '' : `${who.split(' ')[0].toLowerCase()}@${site(name)}`, phone: stage === 'new' ? '' : `(512) 555-01${String(20 + i * 6).padStart(2, '0')}`, web: site(name), touches: { new: 0, contacted: 2, replied: 2, meeting: 3, won: 4, lost: 4 }[stage], at: iso(now - (i + 2) * 1.7 * D) }));
  const posts = POSTS.map(({ d, ...p }, i) => ({ id: 'PT-' + (31 + i), ...p, at: iso(today.getTime() + d * D + 9 * H) }));

  const bill = (id, supplier, no, d, po, lines, more = {}) => ({ id, supplier, no, date: iso(today.getTime() - d * D), po, lines: lines.map(([sku, q, p]) => ({ sku, q, p })), freight: 0, taxRate: 0.0825, status: 'new', ...more });
  const bills = [
    bill('BL-501', 'Johnstone Supply', 'JS-88214', 2, 'PO-2206', [['R410-LB', 50, 16.8], ['CAP-45', 10, 18]], { freight: 45 }),
    bill('BL-502', 'Graybar', 'GB-104772', 3, 'PO-2204', [['LED-24', 36, 54], ['BRK-20', 20, 12]]),
    bill('BL-503', 'Ferguson', 'F-556018', 1, 'PO-2203', [['CPR-050', 24, 38], ['PVC-075', 10, 24]]),
    bill('BL-504', 'Johnstone Supply', 'JS-88190', 6, 'PO-2202', [['FLT-2020', 12, 42]], { status: 'paid' }),
    bill('BL-505', 'Johnstone Supply', 'JS-88190-R', 1, 'PO-2202', [['FLT-2020', 12, 42]]),
  ];
  const got = (id, supplier, lines, d) => ({ id, supplier, lines: lines.map(([sku, qty]) => ({ sku, qty })), status: 'received', createdAt: iso(today.getTime() - (d + 5) * D), sentAt: iso(today.getTime() - (d + 5) * D), receivedAt: iso(today.getTime() - d * D), auto: false, by: 'u4' });
  const morePos = [got('PO-2204', 'Graybar', [['LED-24', 36], ['BRK-20', 20]], 4), got('PO-2203', 'Ferguson', [['CPR-050', 18], ['PVC-075', 10]], 3), got('PO-2202', 'Johnstone Supply', [['FLT-2020', 12]], 8)];

  let a = 900;
  const act = (agent, hoursAgo, what, why, more = {}) => ({ id: 'AC-' + a++, agent, at: iso(now - hoursAgo * H), kind: 'note', data: {}, what, why, value: 0, tool: 'note', conf: null, status: 'done', reason: '', ref: null, ms: null, by: null, ...more });
  const acts = [
    act('AG-1', 30, 'Booked Greg Olmos for 8 AM', 'Half the garage lights were out, nobody in danger', { tool: 'book_visit', value: 150, conf: 0.96, ref: 'CL-304' }),
    act('AG-2', 27, 'Moved the Hillside Builders order ahead of van stock', 'Same metal gauge, saves one setup of 18 minutes', { tool: 'set_plan', conf: 0.88 }),
    act('AG-6', 26, 'Cleared invoice JS-88190 for $546', 'Every line matched PO-2202 and the price list', { tool: 'match_order', value: 546, conf: 0.99 }),
    act('AG-3', 25, 'Found 4 new companies near Austin', 'All have more than 2 buildings and an open signal', { tool: 'search_companies', value: 6 }),
    act('AG-4', 24, 'Wrote 6 follow-ups', 'No answer after 3 days', { tool: 'write_email', status: 'approved', by: 'u1', reason: 'Outreach writer is set to "asks first"' }),
    act('AG-7', 23, 'Reminded 5 customers about an unpaid invoice', 'All between 14 and 30 days old, each under $1,000', { tool: 'send_reminder', value: 940 }),
    act('AG-5', 21, 'Post about the night call', 'Scheduled for 9 AM', { tool: 'schedule_post', status: 'approved', by: 'u1', reason: 'Content maker is set to "asks first"' }),
    act('AG-10', 20, 'Scored 3 calls', 'Lowest: 38, no next step was agreed', { tool: 'score_call' }),
    act('AG-1', 9, 'Did not promise a refund', 'A caller asked for $300 back. Refunds are for a person, so Megan called at 8 AM', { tool: 'hand_over', status: 'approved', by: 'u3', reason: 'Refunds always go to a person' }),
    act('AG-4', 5, 'Discount of 15% for Pecan Street Hotels', 'They said the price was high', { tool: 'send_email', status: 'declined', by: 'u1', value: 6390, reason: 'Discounts always go to a person' }),
    act('AG-9', 3, 'Call Priscilla Vance at Cedar Spas', 'Nothing for three weeks, and she complained about an unfinished job', { kind: 'win_back', tool: 'plan_call', status: 'waiting', reason: 'Customer watch is set to "asks first"', data: { who: cust('Cedar Spas').id } }),
    act('AG-4', 2, 'Send the second email to 2 leads', 'No answer after 3 days', { kind: 'send_emails', tool: 'send_email', status: 'waiting', reason: 'Outreach writer is set to "asks first"', data: { leads: ['LD-603', 'LD-604'] } }),
    act('AG-5', 1, 'Publish the winter boiler promo', 'Boiler jobs double after the first freeze', { kind: 'publish_post', tool: 'schedule_post', status: 'waiting', reason: 'Content maker is set to "asks first"', data: { id: 'PT-34' } }),
  ];
  return { calls, leads, posts, bills, acts, agents: [], shop: [], reviews: [{ id: 'RV-1', old: true, jobId: jobs.find((j) => j.customerId === cust('Cedar Spas').id)?.id, techId: 't4', customerId: cust('Cedar Spas').id, stars: 2, text: 'Second time the work was not finished on the day.', at: iso(now - 26 * D) }], made, morePos };
}
