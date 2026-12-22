// The second person's page. Everything shown here comes from the server, which
// worked it out itself. The answer is signed with a key made on this phone.
import { DeskClient } from '../js/desk-client.js';
import { newKey, words } from '../js/desk.js';
import { esc, money, plural } from '../js/util.js';

const main = document.querySelector('#main');
const end = (mark, title, text, bad = false) => { main.innerHTML = `<div class="done"><i class="${bad ? 'x' : ''}">${mark}</i><h1>${esc(title)}</h1><p class="m">${esc(text)}</p></div>`; };

async function start() {
  // The code sits after the #, so it is never sent in a web address or a log.
  const m = /^#([a-z0-9]{12})\.([0-9a-f]{32})$/.exec(location.hash);
  history.replaceState(null, '', location.pathname);
  if (!m) return end('?', 'Scan the code again', 'This page opens from the code on the other screen.', true);
  const [, room, ticket] = m, line = new DeskClient(room), key = await newKey();
  const r = await line.send({ type: 'join', pub: key.pub, ticket, sig: await key.sign(words.join(room, ticket)) });
  if (!r.ok) return end('✕', r.rule, r.why, true);
  const s = r.summary;
  main.innerHTML = `<p class="m">${esc(s.by)} asks you to approve</p><h1>${esc(s.option)}</h1><p class="amt">${money(s.spend)}</p><p class="m">${esc(s.title)}.</p>
    <ul><li><span>If nobody acts</span><b class="red">${money(s.nothing)} in late fees</b></li><li><span>With this plan</span><b>${s.late ? `${plural(s.late, 'order')} late, ${money(s.fees)}` : 'Every order on time'}</b></li></ul>
    <div class="act"><button data-yes="1">Approve ${money(s.spend)}</button><button class="no" data-yes="0">Refuse</button><p class="fine" id="say">The server worked out these numbers itself.</p></div>`;
  main.onclick = async (e) => {
    const b = e.target.closest('[data-yes]'); if (!b) return;
    const yes = b.dataset.yes === '1', all = main.querySelectorAll('button'); all.forEach((x) => { x.disabled = true; });
    try {
      const a = await line.send({ type: 'answer', yes, sig: await key.sign(words.answer(room, r.digest, r.nonce, yes)) });
      if (!a.ok) end('✕', a.rule, a.why, true);
      else if (yes) end('✓', 'Approved', 'Look at the other screen. The factory just changed plan.');
      else end('✕', 'Refused', 'Dana has to find another way.', true);
      line.close();
    } catch { all.forEach((x) => { x.disabled = false; }); document.querySelector('#say').textContent = 'No connection. Try again.'; }
  };
}
start().catch(() => end('✕', 'No connection', 'The server can’t be reached. Sign on the other screen instead.', true));
