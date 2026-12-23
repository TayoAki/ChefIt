/* Turns the records in S into one finished screen. The server calls it for the first load and the browser for every change after. */
import { S, all, myJobs, job } from '../core/state.js';
import { AL } from '../core/facts.js';
import { h, n, slug } from '../core/util.js';
import { go, SIDE } from '../core/routes.js';
import { V, SH, gone } from './v.js';
import { ico, unread } from './draw.js';
import { T } from './messages.js';
import './client.js';
import './chef.js';
import './owner.js';
import './account.js';
V.gone = () => gone('explore', 'the front page');

const KITCHEN = ['today', 'jobs', 'menus', 'money', 'inbox'], CLIENT = ['explore', 'bookings', 'messages'];
const PARENT = { chef: 'explore', start: 'explore', book: 'explore', booking: 'bookings', chat: 'messages', job: 'jobs', receipt: 'money', menu: 'menus', recipe: 'menus', draft: 'menus', reply: 'inbox', profile: 'today', rates: 'owner' };
const LABEL = { explore: 'Explore', bookings: 'Bookings', messages: 'Messages', today: 'Today', jobs: 'Jobs', menus: 'Menus', money: 'Money', inbox: 'Inbox' };

/** An order travels in the address, so it survives a move between a cook's own site and this one. Anything no longer on offer drops out. */
export const readCart = (t, chefId) => { const has = (xs, x) => !xs?.length || xs.includes(x); try { const was = Math.min(30, (JSON.parse(t || '[]') || []).length), all = (JSON.parse(t || '[]') || []).slice(0, 30).map(l => ({ id: String(l.id || ''), s: String(l.s || ''), f: String(l.f || ''), t: String(l.t || '').slice(0, 1000), q: Math.min(500, Math.max(n(S.d.menus[l.id]?.minQty) || 1, Math.round(n(l.q)) || 1)) })).filter(l => l.id ? S.d.menus[l.id]?.chefId === chefId && S.d.menus[l.id].service === 'order' && has(S.d.menus[l.id].sizes?.map(z => z.n), l.s) && has(S.d.menus[l.id].flavors, l.f) : l.t); if (all.length < was) S.cartLost = true; return all; } catch { return []; } };
/** Fill in the drafts an address asks for: ?tab=, ?menu=, ?again= and ?say= */
export function prepare(view, id, q) {
  const tab = q.get('tab') || '';
  S.jt = view === 'job' && ['quote', 'groceries', 'runsheet', 'profit'].includes(tab) ? tab : 'overview';
  if (view === 'menus') S.f.m_t = tab === 'recipes' ? 'recipes' : 'menus';
  if (view === 'jobs' && (tab === 'clients' || tab)) S.f.j_t = tab;
  if (view === 'today') S.f.t_t = tab === 'week' ? 'week' : 'now';
  S.cartLost = false; if (view === 'book' || view === 'chef') S.f.b_cart = readCart(q.get('cart'), id);
  if (view === 'book') {
    const p = S.profile || {}, j = S.again, mn = S.d.menus[q.get('menu') || ''];
    Object.assign(S.f, { b_for: '', b_name: p.name || '', b_phone: p.phone || '', b_sms: !!p.sms });
    if (j) { Object.assign(S.f, { b_menu: j.menuId || '', b_sv: j.service, b_guests: j.guests, b_meals: j.meals, b_weeks: j.weeks, b_time: j.time, b_other: j.other, b_diet: j.diet, b_sev: j.severe ? 'yes' : 'no', b_addr: j.address, b_area: j.area, b_name: j.client.name, b_phone: j.client.phone, b_food: j.food, b_gear: j.gear, b_how: j.how || 'pickup' }); if (j.service === 'order') S.f.b_cart = readCart(JSON.stringify((j.quote?.items || j.items || []).map(l => ({ id: l.id, s: l.s, f: l.f, t: l.t || (l.id ? '' : l.n), q: l.q }))), id); for (const a of AL) S.f['b_al_' + slug(a)] = !!j.allergies?.includes(a); }
    if (mn) { S.f.b_menu = q.get('menu'); S.f.b_sv = mn.service; }
    if (S.f.b_cart.length) S.f.b_sv = 'order'; else if (S.d.chefs[id]?.services.includes(q.get('for'))) S.f.b_sv = q.get('for');
  }
  if (view === 'reply' && T[q.get('say')] && job(id)) { S.f.msg = T[q.get('say')](job(id)); S.f.say = q.get('say'); }
}

/** Draw a screen. Returns the parts of the page around it too. */
export function draw(view, id) {
  const side = SIDE(view), home = S.site && view === 'chef', top = PARENT[view] || view, root = top === view || home, kitchen = side === 'chef' && !!S.me;
  S.bar = ''; S.barN = 0; S.drawing = true; let html;
  try { html = (V[view] || V.gone)(id); } finally { S.drawing = false; }
  if (!['chat', 'reply', 'help', 'signin', 'book'].includes(view)) html += `<p class="foot"><a href="${h(go('help'))}">Help and problems</a><a href="${h(go('terms'))}">Terms</a><a href="${h(go('privacy'))}">Privacy</a></p>`;
  const u = S.user, mine = side === 'chef' ? myJobs().map(j => j.id) : [], count = side === 'chef' ? { inbox: unread('client', mine) } : { messages: unread('chef', all('jobs').map(j => j.id)) };
  const tabs = side === 'owner' ? '' : (kitchen ? KITCHEN : CLIENT).map(t => `<a href="${h(t === 'explore' ? '/' : go(t))}"${t === top || (home && t === 'explore') ? ' aria-current="page"' : ''}>${ico(t)}${t === 'explore' && S.site ? 'Menus' : LABEL[t]}${count[t] ? `<b>${count[t]}</b>` : ''}</a>`).join('');
  const pill = !u ? (view === 'signin' ? null : [go('signin'), 'Sign in']) : side === 'chef' ? ['/', 'Switch to client'] : u.chef && !S.site ? [go('today'), 'Switch to kitchen'] : view === 'account' ? null : [go('account'), 'Account'];
  return { html, bar: S.bar ? `<div class="wrap${S.barN ? ' n' : ''}">${S.bar}</div>` : '', tabs: S.bar && !home ? '' : tabs, root, pill, logo: kitchen ? go('today') : '/', brand: S.site && side === 'client' ? S.d.chefs[S.site]?.name || '' : '', color: S.site && side === 'client' ? S.d.chefs[S.site]?.color || '' : '' };
}
export function drawSheet() { S.drawing = true; try { return SH[S.sheet[0]]?.(S.sheet[1]) || ''; } finally { S.drawing = false; } }

