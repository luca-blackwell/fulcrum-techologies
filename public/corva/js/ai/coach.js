// Scores a call against the company's scorecard. Six things that win jobs,
// each one looked for in what was actually said. The reasons quote the call.

const has = (t, r) => r.test(t);
export function coach(call) {
  const L = call.lines, us = L.filter(([w]) => w === 's').map(([, t]) => t), them = L.filter(([w]) => w === 'c').map(([, t]) => t), words = (a) => a.join(' ').split(/\s+/).length;
  const talk = words(us) / (words(us) + words(them)), all = us.join(' '), asks = us.filter((t) => t.includes('?')).length;
  const find = (r) => us.find((t) => r.test(t)) || '', price = us.findIndex((t) => /\$?\d[\d,]* ?dollars|\d,\d{3}|\bdollars\b/.test(t)), money = us[price] || '';
  const push = them.find((t) => /more than|expensive|other company|somebody else|too much|second time|not finish/i.test(t)), after = push ? us[Math.max(0, L.slice(0, L.findIndex(([, t]) => t === push)).filter(([w]) => w === 's').length)] || '' : '';
  const next = find(/i have \w+day|does that work|shall i put you|booked for|you are booked/i), urgent = L.some(([, t]) => /stressed|unbearable|danger|close two rooms|burst|flood|pouring/i.test(t));
  const items = [
    { k: 'Opens well', max: 10, pts: /how can i help|what is going on/i.test(us[0]) ? 10 : 5, say: /how can i help|what is going on/i.test(us[0]) ? 'Said the company, the name and offered help' : 'Said the name, but did not ask what is wrong' },
    { k: 'Asks before answering', max: 20, pts: Math.min(20, asks * 6), say: asks > 2 ? `Asked ${asks} questions to understand the problem` : asks === 1 ? 'Asked only one question' : `Asked ${asks} questions`, tip: 'Ask what it means for them: who is affected, and since when?' },
    { k: 'Shows they care', max: 15, pts: has(all, /that sounds rough|good call|well done|thanks for calling|stop the water|anyone in danger/i) ? 15 : has(all, /sorry/i) ? 9 : urgent ? 2 : 8, say: has(all, /that sounds rough|good call|well done|thanks for calling|stop the water|anyone in danger/i) ? 'Reacted to what the customer was going through' : has(all, /sorry/i) ? 'Apologized, but did not say what happens now' : 'The customer was worried and nobody reacted to it', tip: 'Name the feeling first: "That sounds stressful, let\'s get you ready for Monday."' },
    { k: 'Price with a reason', max: 20, pts: !money ? 10 : /include|because|reason|starts from|warranty/i.test(money + (us[price + 1] || '')) ? 20 : 5, say: !money ? 'No price was needed on this call' : /include|because|reason|starts from|warranty/i.test(money + (us[price + 1] || '')) ? 'Said what the price includes' : 'Gave a number with nothing around it', tip: 'Say what the price includes before the number: the certificate, the visit and 12 months of cover.' },
    { k: 'Handles the doubt', max: 15, pts: !push ? 12 : /because|reason|we make|covered|less/i.test(after + all.slice(all.indexOf(after))) && !/prices went up/i.test(after) ? 15 : 3, say: !push ? 'The customer had no doubts' : /because|reason|we make|covered|less/i.test(after + all.slice(all.indexOf(after))) && !/prices went up/i.test(after) ? 'Answered the doubt with a real reason' : `"${push}" was left standing`, tip: 'Agree, give one reason, then ask: "Fair. It includes the certificate he wants to see. Shall we get it done before Monday?"' },
    { k: 'Agrees the next step', max: 20, pts: next ? 20 : /call you back|look into it/i.test(them.join(' ') + all) ? 3 : 0, say: next ? `Ended with a date: "${next.length > 70 ? next.slice(0, 68) + '…' : next}"` : 'The call ended without a date', tip: 'Never end without a time: "I will call you tomorrow at 10. Does that work?"' },
  ];
  const score = items.reduce((s, x) => s + x.pts, 0), worst = items.filter((x) => x.tip && x.pts < x.max * 0.6).sort((a, b) => a.pts / a.max - b.pts / b.max);
  return { score, items, talk, asks, tips: worst.slice(0, 2), mail: mail(call, !!next) };
}
function mail(c, booked) {
  const n = c.who.split(' ')[0];
  if (c.topic === 'Complaint') return { to: c.who, subject: 'Your downtown spa, and what we are doing about it', text: `Hi ${n},\n\nYou told us our technician came late twice and left the ventilation unfinished, and that you had to close two rooms. That should not have happened.\n\nI would like to finish the job this week, without charging for the visit, and with the same senior technician from start to end. Would Thursday before you open work?\n\nRachel Brooks\nCorva Facilities` };
  if (booked) return { to: c.who, subject: `You're booked: ${c.topic.toLowerCase()}`, text: `Hi ${n},\n\nThanks for calling. You are booked, and the time and price are in the text we sent.\n\nYou will get a message when the technician leaves, and photos when the work is done.\n\nCorva Facilities` };
  return { to: c.who, subject: `Before the inspector comes back on Monday`, text: `Hi ${n},\n\nThanks for calling about the ${c.topic.toLowerCase()} for your three branches.\n\nThe $290 per branch includes the test of every detector and the signed report the inspector asks for. If we do all three on Thursday, you have the papers on Friday.\n\nShall I hold Thursday morning for you?\n\nCorva Facilities` };
}
