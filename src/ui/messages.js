/* The chat, from both sides. */
import { fd, ft, h, m, mt, r2, tm } from '../core/util.js';
import { S, all, chef, job, myJobs } from '../core/state.js';
import { LIVE } from '../core/facts.js';
import { calc } from '../core/maths.js';
import { allergyText, blocks } from '../core/safety.js';
import { go } from '../core/routes.js';
import { first, title, what, who } from '../core/words.js';
import { V, gone } from './v.js';
import { alTag, av, btn, ico, im, jobPic, v } from './draw.js';

export const threads = side => { const js = side === 'chef' ? myJobs() : all('jobs'); return js.map(j => ({ j, ms: all('messages', x => x.jobId === j.id).sort((a, b) => a.n - b.n) })).filter(t => t.ms.length || LIVE.includes(t.j.status)).sort((a, b) => (b.ms.at(-1)?.n || 0) - (a.ms.at(-1)?.n || 0)); };
export const inbox = side => `<h1>Messages</h1><div>${threads(side).map(({ j, ms }) => { const u = ms.filter(x => x.by !== side && !x.seen).length, nm = side === 'chef' ? j.client?.name : chef(j.chefId)?.name; return `<a class="it" href="${go((side === 'chef' ? 'reply-' : 'chat-') + j.id)}">${av(nm)}<div><b>${h(nm)}</b><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis${u ? ';font-weight:600' : ';color:var(--mute)'}">${h(ms.at(-1)?.t || 'No messages yet')}</span><small>${h(title(j))}, ${fd(j.date, { month: 'short', day: 'numeric' })}</small></div>${u ? `<span class="tag no">${u} new</span>` : ''}</a>`; }).join('') || '<p>Chats start when a booking does.</p>'}</div>`;
V.messages = () => inbox('client'); V.inbox = () => inbox('chef');
export const bubbles = (id, side) => all('messages', x => x.jobId === id).sort((a, b) => a.n - b.n).map(x => `<div class="${x.by === side ? 'me' : ''}">${h(x.t)}<small>${fd(x.at, { month: 'short', day: 'numeric' })}, ${ft(x.at.slice(11))}</small></div>`).join('') || '<p>Say hello. Both sides see this chat.</p>';
export const T = {
  hold: j => `Hi ${first(j)}, I start on your ${j.service === 'order' ? 'order' : 'booking'} once the ${calc(j).dep < calc(j).total ? 'deposit' : 'payment'} of ${m(r2(calc(j).dep - calc(j).paid))} arrives. Can you send it today?`,
  balance: j => `Hi ${first(j)}, the balance of ${m(calc(j).due)} is due before ${fd(j.date)}. You can pay from your booking page.`,
  review: j => `Thank you for ${j.service === 'order' ? 'your order' : 'having me'}, ${first(j)}. Would you leave a short review on your booking page? It helps other people find me.`,
  rebook: j => j.service === 'order' ? `Hi ${first(j)}, thank you again for your last order. Would you like to hold a date for the next one?` : `Hi ${first(j)}, I loved cooking ${j.occasion ? 'for the ' + j.occasion.toLowerCase() : 'for you'}. Would you like to hold a date for the next one?`,
  way: j => j.service === 'order' && j.how !== 'delivery' ? `Hi ${first(j)}, your order is ready to pick up${j.address ? ` at ${j.address}` : ''}.` : j.service === 'order' ? `Hi ${first(j)}, your order is on its way and will be there about ${ft(j.time)}.` : `Hi ${first(j)}, I am on my way and will be there about ${mt(blocks(j, j.date).find(b => b.w === 'cook')?.s ?? tm(j.time))}.`
};
export const chat = (id, side) => { const j = job(id); if (!j) return gone(side === 'chef' ? 'inbox' : 'messages', 'messages'); const nm = side === 'chef' ? j.client?.name : chef(j.chefId)?.name; S.barN = 1;
  S.bar = `<form class="send" data-s="msg:${h(id)}:${side}"><textarea id="msg" aria-label="Message" placeholder="Write a message">${h(v('msg'))}</textarea><button class="btn">Send</button></form>`;
  return `<div class="narrow s12"><div class="row nw"><a class="rnd" href="${go(side === 'chef' ? 'inbox' : 'messages')}" aria-label="Back">${ico('back')}</a><h1 style="flex:1;font-size:22px">${h(nm)}</h1></div><a class="it box" style="display:grid;border:0;padding:10px 14px 10px 10px" href="${go((side === 'chef' ? 'job-' : 'booking-') + id)}">${im(jobPic(j), 'th s')}<div><b>${h(title(j))}</b><small>${fd(j.date)}, ${what(j)}</small></div>${ico('next')}</a>${side === 'chef' && allergyText(j).length ? `<div>${alTag(j)}</div>` : ''}<div class="msgs" id="msgs" data-side="${side}" data-id="${h(id)}" aria-live="polite">${bubbles(id, side)}</div>${side === 'chef' ? `<div class="rail" style="gap:8px">${[['balance', 'Balance reminder'], ['way', j.service === 'order' && j.how !== 'delivery' ? 'Order is ready' : 'On my way'], ['review', 'Ask for a review'], ['rebook', 'Rebook']].map(([k, t]) => btn(`fill:${id}:${k}`, t, 'alt sm')).join('')}</div>` : ''}<div class="row sp nw"><small>${side === 'chef' ? 'They get an alert too.' : `Your ${who(chef(j.chefId))} gets an alert too.`}</small>${btn('copymsg', 'Copy as text', 'alt sm')}</div></div>`; };
V.chat = id => chat(id, 'client'); V.reply = id => chat(id, 'chef');
