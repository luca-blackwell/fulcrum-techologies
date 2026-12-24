// The chat button in the corner of the client's screen. A visitor who has
// never been here gets the sales side; a signed-in client gets their own jobs,
// visits and invoices. Both play example conversations. The assistant itself
// is loaded on the first click.

import { esc } from './data.js';
import { ic } from './ui.js';

let box, btn, chats = {}, who = 'client', api, mk;
export function mountChat(browser, portal) {
  api = portal;
  btn = Object.assign(document.createElement('button'), { className: 'chatb', id: 'chatb', innerHTML: `${ic('msg')}<span>Chat</span>` });
  box = Object.assign(document.createElement('div'), { className: 'chatbox', hidden: true });
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Chat with Corva');
  browser.append(btn, box); btn.onclick = () => openChat();
}
export async function openChat(as = who) {
  if (as !== who) chats[who]?.stop(); who = as; box.hidden = false; btn.hidden = true;
  if (!mk) { box.innerHTML = '<div class="chead"><b>Loading…</b></div>'; try { mk = (await import('./ai/chat-ui.js')).makeChat; } catch { box.innerHTML = '<div class="chead"><b>The chat did not load</b><span class="sp"></span><button class="x">×</button></div>'; box.querySelector('.x').onclick = closeChat; return null; } }
  const c = (chats[who] ||= mk({ who: who === 'client' ? 'c1' : null, on: { pay: (id) => { closeChat(); api.pay(id); }, sign: (id) => { closeChat(); api.sign(id); } } }));
  box.innerHTML = `<div class="chead"><span class="lg">C</span><div><b>Corva assistant</b><small>AI, answers day and night. Example conversations</small></div><span class="sp"></span><button class="x" aria-label="Close chat">×</button></div>
    <div class="cwho" role="group" aria-label="Who is writing"><button data-w="visitor" class="${who === 'visitor' ? 'on' : ''}">New visitor</button><button data-w="client" class="${who === 'client' ? 'on' : ''}">${esc('Sarah, a client')}</button></div><div class="chat" id="pchat"></div>`;
  box.querySelector('.x').onclick = closeChat;
  box.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => openChat(b.dataset.w)));
  c.mount(box.querySelector('#pchat')); return c;
}
export function closeChat() { if (box) { chats[who]?.stop(); box.hidden = true; btn.hidden = false; } }
export const chatApi = { open: openChat, close: closeChat, fresh: (w) => { chats[w]?.stop(); delete chats[w]; }, el: () => box };
