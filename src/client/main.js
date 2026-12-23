/* Wakes up the page the server drew: buttons, forms, live updates. Every change goes to the server, which decides. */
import { S, all, blank, chef, job, me, myJobs } from '../core/state.js';
import { h, m, n, r2, pd, ds, today, now, slug, plural, uid } from '../core/util.js';
import { AL, CUIS, EQUIP, KINDS, RUNN, TAX, TRADE, scan } from '../core/facts.js';
import { dates, isOrder, line, lines, lineTxt, units, wip, profit, groEst } from '../core/maths.js';
import { busy, detect, groceries, qty, shut, tripList, tripOf, splitOf } from '../core/safety.js';
import { go } from '../core/routes.js';
import { get, v, clearF, picked, safeUrl, ico, sums } from '../ui/draw.js';
import { labelText } from '../core/words.js';
import { cartQ, howOf } from '../ui/client.js';
import { amt, minsEach, useCost } from '../core/cost.js';
import { calcOut, recSum, rowOut, qForm, qPrev, qRisk, qRows, qTot } from '../ui/chef.js';
import { bubbles, T } from '../ui/messages.js';
import { draw, drawSheet as sheetHtml, prepare, readCart } from '../ui/render.js';
import { act, post, reload, tellServer, here, sendPhoto, draftMenu } from './api.js';

const $ = q => document.querySelector(q), page = JSON.parse($('#state').textContent);
let view = page.view, id = page.id, dirty = false, last = '', busyNow = false, stop, tick;
const fill = x => Object.assign(S, x, { d: { ...blank().d, ...x.d } });
fill(page.state); prepare(view, id, new URLSearchParams(location.search));

/* ---------- drawing ---------- */
const set = (el, html) => { if (el._h !== html) { el.innerHTML = html; el._h = html; } };
function showSheet() {
  const d = $('#sheet'); if (!S.sheet) { if (d.open) d.close(); return; }
  const x = sheetHtml(); if (!x) { S.sheet = null; if (d.open) d.close(); return; }
  const at = d.contains(document.activeElement) ? document.activeElement.id || '' : '', y = d.scrollTop; set(d, `<button class="rnd" data-a="shut" aria-label="Close">${ico('x')}</button>${x}`); if (!d.open) d.showModal(); else if (at) { document.getElementById(at)?.focus({ preventScroll: true }); d.scrollTop = y; }
}
/** How to find the same control again after the screen is redrawn. */
const mark = e => !e?.closest?.('#view,#tabs') ? '' : e.id ? '#' + CSS.escape(e.id) : e.type === 'radio' ? `input[name="${e.name}"][value="${CSS.escape(e.value)}"]` : !e.dataset.a ? '' : e.dataset.a.startsWith('cm:') ? `[data-a^="${e.dataset.a.split(':').slice(0, 2).join(':')}:"]` : `[data-a="${CSS.escape(e.dataset.a)}"]`;
function render() {
  if (view === 'explore') try { sessionStorage.setItem('find', JSON.stringify(Object.fromEntries(Object.entries(S.f).filter(([k]) => k.startsWith('x_'))))); } catch {}
  const ae = document.activeElement, fid = mark(ae), sel = ae?.selectionStart, key = view + id + S.jt + S.bs, rails = [...document.querySelectorAll('#view .rail,#view .bars,#view .sub')].map(e => e.scrollLeft);
  let p; try { p = draw(view, id); } catch (e) { console.error(e); tellServer(e); p = { html: `<h1>This screen did not load</h1><p>${h(e.message)}</p>`, bar: '', tabs: '' }; }
  $('#view').innerHTML = p.html; dirty = false; set($('#bar'), p.bar); $('#tabs').hidden = !p.tabs; $('#tabs').innerHTML = p.tabs;
  if (key === last) { [...document.querySelectorAll('#view .rail,#view .bars,#view .sub')].forEach((e, i) => { e.scrollLeft = rails[i] || 0; }); refocus(fid, sel); } else { showTab(); refocus(fid); }
  last = key; showSheet();
}
function refocus(fid, sel) { const e = fid && document.querySelector(fid); if (e && e !== document.activeElement) { e.focus({ preventScroll: true }); try { if (sel != null) e.setSelectionRange(sel, sel); } catch {} } }
const showTab = () => { const t = $('.sub [aria-selected=true]'); if (t) t.parentNode.scrollLeft = t.offsetLeft - 60; };
const top0 = () => scrollTo(0, 0);
const fail = t => { S.err = t; render(); const e = $('dialog[open] [role=alert]') || $('[role=alert]'); e?.scrollIntoView({ block: 'center' }); };
function toast(t, undo) { const e = $('#toast'); e.textContent = t; if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { e.hidden = true; run(undo[0], undo[1]); }; e.append(b); } e.hidden = false; clearTimeout(tick); tick = setTimeout(() => { e.hidden = true; }, undo ? 7000 : 3500); }
const leave = (url, t, undo) => { if (t) try { sessionStorage.setItem('toast', JSON.stringify([t, undo])); } catch {} location.href === new URL(url, location.href).href ? location.reload() : location.assign(url); };
const typing = () => { const e = document.activeElement; return !!e && !!e.closest('#view,#sheet,#bar') && /INPUT|TEXTAREA|SELECT/.test(e.tagName) && !/checkbox|radio/.test(e.type); };
/** Take in fresh records. A half-typed form is left alone until the person moves on. */
function take(p, force) {
  if (p.view !== view || p.id !== id) return force ? location.reload() : undefined; const was = JSON.stringify(S.d) + JSON.stringify(S.tax); fill(p.state); if (!force && was === JSON.stringify(S.d) + JSON.stringify(S.tax)) return;
  const box = $('#msgs'); if (box && !force) { const x = bubbles(id, box.dataset.side); if (box.innerHTML !== x) { box.innerHTML = x; scrollTo(0, document.body.scrollHeight); } seen(); }
  if (typing() && !force) dirty = true; else render();
}

/* ---------- changes ---------- */
const lock = on => { busyNow = on; document.body.toggleAttribute('data-busy', on); };
/** Ask the server to do something, then show what came back. */
async function run(action, args, after) {
  if (busyNow) return; lock(true);
  try { const o = await act(action, args); S.err = ''; after?.(o); if (o.url) return location.assign(o.url); if (o.go) return leave(o.go, o.toast, o.undo); lock(false); if (o.page) take(o.page, true); if (o.toast) toast(o.toast, o.undo); return o; }
  catch (e) { lock(false); fail(e.message); if (!$('[role=alert]')) toast(e.message); }
}
/** Small ticks: no waiting, no error box. */
/** The visit each meal prep list on screen is for, so a tick never lands on another week. */
const weeks = ids => Object.fromEntries(ids.map(x => [x, S.d.jobs[x]?.wk]).filter(x => x[1]));
const quiet = (action, args) => act(action, args).then(o => { if (o.page) take(o.page, true); if (o.toast) toast(o.toast); }).catch(e => { toast(e.message); refresh(true); });
const refresh = force => reload().then(p => { if (p.go || p.view === 'signin') return location.reload(); take(p, force); }).catch(() => {});
const copy = (t, ok) => navigator.clipboard?.writeText(t).then(() => toast(ok), () => toast('Copying is blocked here')) ?? toast('Copying is blocked here');
let seenAt = 0;
function seen() { const side = view === 'chat' ? 'client' : view === 'reply' ? 'chef' : ''; if (!side || document.hidden) return; const x = Math.max(0, ...all('messages', y => y.jobId === id && y.by !== side && !y.seen).map(y => y.n)); if (x > seenAt) { seenAt = x; post('/api/do', { action: 'seen', args: { id, side }, path: here() }).catch(() => { seenAt = 0; }); } }

/* ---------- the booking form ---------- */
const saveBook = () => { if (view !== 'book') return; try { sessionStorage.setItem('book:' + id, JSON.stringify({ f: Object.fromEntries(Object.entries(S.f).filter(([k]) => k.startsWith('b_'))), bs: S.bs })); } catch {} };
const bookStart = () => { S.f.b_id ||= uid(); };
/** The order someone is putting together stays with the page until it is sent. */
const saveCart = () => { try { sessionStorage.setItem('cart:' + (view === 'book' || view === 'chef' ? id : ''), JSON.stringify(S.f.b_cart || [])); } catch {} };
const sameLine = (a, b) => a.id === b.id && a.s === b.s && a.f === b.f && a.t === b.t;
const stepMsg = k => {
  const c = chef(id), nm = c.name.split(' ')[0], d = v('b_date'), o = v('b_sv') === 'order';
  if (k === 0 && o) { if (String(v('b_cus')).trim()) return 'Tap “Add to my order” so your request is included, or clear it.'; if (!(S.f.b_cart || []).length) return 'Add something to your order first.'; }
  if (k === 1 && o) { if (!d) return 'Pick a date first.'; const no = shut(c, d); if (no) return no === 'soon' ? `${nm} needs more time than that. Pick a later date.` : no === 'full' ? 'That day is full. Pick another.' : 'That day is closed. Pick another.'; const t = v('b_time'); if (d === today() && t <= now().slice(11, 16)) return 'That time has passed. Pick a later time or another day.'; return t < c.openFrom || t > c.openTo ? 'Pick a time inside the opening hours.' : ''; }
  if (k === 1) { if (!d || d < today()) return 'Pick a date first.'; const hit = dates({ service: v('b_sv'), date: d, weeks: v('b_weeks') }).find(x => busy(id, x)); if (hit) return hit === d ? 'That date is taken. Pick another.' : 'One of those weeks is not free. Pick another start or fewer weeks.'; if (n(v('b_guests')) < 1) return 'How many people are eating?'; }
  if (k === 3 && !String(v('b_addr')).trim() && !(o && howOf(c) === 'pickup')) return o ? 'Add the address for the delivery.' : v('b_sv') === 'event' ? 'Add the address of the event.' : v('b_sv') === 'class' ? 'Add the address for the class.' : `Add the address where ${nm} will cook.`;
  if (k === 4) { if (!get('b_name').trim()) return 'Add your name.'; if (!S.user && !/^\S+@\S+\.\S+$/.test(get('b_email').trim())) return 'Add your email so we can send your quote.'; if (get('b_sms', false) === true && get('b_phone').replace(/\D/g, '').length < 10) return 'Add a mobile number to get texts.'; }
  return '';
};
const step = k => { S.bs = k; S.err = ''; saveBook(); render(); top0(); const t = $('#view h1'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } };
function sendBook() {
  const p = v('b_sv') === 'prep', o = v('b_sv') === 'order';
  return run('book', { ...(o ? { items: S.f.b_cart, how: howOf(chef(id)) } : {}), id: S.f.b_id, chefId: id, service: v('b_sv'), date: v('b_date'), time: v('b_time'), guests: n(v('b_guests')), meals: p ? n(v('b_meals')) : 1, weeks: p ? n(v('b_weeks')) : 1, menuId: v('b_menu'), name: v('b_name'), phone: v('b_phone'), address: v('b_addr'), area: v('b_area'), allergies: AL.filter(a => v('b_al_' + slug(a))), other: v('b_other'), severe: v('b_sev') === 'yes', diet: v('b_diet'), equip: EQUIP.filter(a => v('b_eq_' + slug(a))), food: v('b_food'), gear: v('b_gear'), occasion: v('b_occ'), budget: n(v('b_budget')), notes: v('b_notes'), sms: v('b_sms') === true }, () => { try { sessionStorage.removeItem('book:' + id); sessionStorage.removeItem('cart:' + id); } catch {} });
}

/* ---------- signing in ---------- */
async function sendCode(email) {
  if (busyNow) return; lock(true); try { await post('/api/signin', { email }); S.f.si_to = email.trim().toLowerCase(); S.f.si_code = ''; S.err = ''; lock(false); if (view === 'book') S.sheet = ['code']; render(); $('#si_code')?.focus(); } catch (e) { lock(false); fail(e.message); }
}

/* ---------- buttons ---------- */
const tabUrl = t => { const u = new URL(location.href); t ? u.searchParams.set('tab', t) : u.searchParams.delete('tab'); u.searchParams.delete('stripe'); history.replaceState(null, '', u); };
/** The lines on the quote being written, ready to change. */
const qItems = () => S.f.q_items ||= qRows(wip(job(id))).map(l => ({ ...l }));
const quoteArgs = () => { const j = job(id), q = qForm(wip(j)); return { id, q, alOk: get('q_ok', undefined), blindOk: get('q_blind', undefined), blindFor: S.risk?.blind, alFor: S.risk?.clash, miles: get('q_miles', undefined), food: get('q_food', undefined) }; };
const A = {
  addto: k => {
    const x = S.d.menus[k], l = line(x, { s: v('i_s'), f: v('i_f'), t: v('i_t'), q: v('i_q', x.minQty) }), y = { id: k, s: l.s, f: l.f, t: l.t, q: l.q }, near = (view === 'chef' || view === 'book') && id === x.chefId;
    let cart = near ? S.f.b_cart || [] : []; if (!near) try { cart = readCart(sessionStorage.getItem('cart:' + x.chefId), x.chefId); } catch {}
    const had = cart.find(z => sameLine(z, y)); if (had) had.q = Math.min(500, had.q + y.q); else cart.push(y); S.sheet = null;
    if (!near) { try { sessionStorage.setItem('cart:' + x.chefId, JSON.stringify(cart)); } catch {} return location.assign(go('book-' + x.chefId, cartQ(x.chefId, cart))); }
    S.f.b_cart = cart; S.cartLost = false; S.err = ''; saveCart(); saveBook(); render(); toast('Added to your order');
  },
  addcus: () => { const t = get('b_cus').trim(); if (!t) return toast('Say what you would like made'); (S.f.b_cart ||= []).push({ id: '', s: '', f: '', t, q: 1 }); S.f.b_cus = ''; S.err = ''; saveCart(); saveBook(); render(); toast('Added to your order'); },
  oneup: i => { S.f.b_cart[+i].q = Math.min(500, S.f.b_cart[+i].q + 1); saveCart(); saveBook(); render(); },
  less: i => { const l = S.f.b_cart[+i], lo = n(S.d.menus[l.id]?.minQty) || 1; l.q > lo ? l.q-- : S.f.b_cart.splice(+i, 1); saveCart(); saveBook(); render(); },
  zadd: () => { const a = S.f.mn_z ||= [], old = S.d.menus[id], k = old?.service === 'order' ? old.cost : null, one = !a.length; a.push({ n: '', p: one ? get('mn_p') : '', x: 1, k: one ? v('mn_k', k?.k || '') : '', m: one ? v('mn_m', k?.m || '') : '' }); render(); [...document.querySelectorAll('[data-row$="|n|mn_z"]')].at(-1)?.focus(); }, zdel: i => { const [z] = S.f.mn_z.splice(+i, 1); if (!S.f.mn_z.length) Object.assign(S.f, { mn_p: z.p, mn_k: z.k, mn_m: z.m }); render(); },
  qdel: i => { qItems().splice(+i, 1); render(); }, qcus: () => { qItems().push({ id: '', n: '', u: '', s: '', f: '', t: '', q: 1, p: '', x: 1 }); render(); [...document.querySelectorAll('[data-row$="|n|q_items"]')].at(-1)?.focus(); },
  copylabel: i => { const l = lines(job(id))[i], x = S.d.menus[l.id], rs = (x.recipeIds || []).map(r => S.d.recipes[r]).filter(Boolean); copy(labelText(x, rs, [...new Set([...rs.flatMap(r => detect(r)), ...scan({ n: lineTxt(l) }).has])], me(), l), 'Label text copied'); },
  inc: (k, d, lo) => { const e = document.getElementById(k); if (/^i_/.test(k)) { S.f[k] = String(Math.min(500, Math.max(n(lo), n(e.value) + n(d)))); $('#sheet')._h = ''; return showSheet(); } e.value = Math.max(n(lo), n(e.value) + n(d)); S.f[k] = e.value; if (/^b_/.test(k)) { saveBook(); return render(); } e.dispatchEvent(new Event('input', { bubbles: true })); },
  day: (k, d) => { S.f[k] = d; S.err = ''; saveBook(); render(); }, cm: (d, cur) => { const x = pd(cur + '-01'); x.setMonth(x.getMonth() + +d); S.cm = ds(x).slice(0, 7); render(); },
  sheet: (k, x) => { if (k === 'menu') clearF('i_'); if (k === 'label') S.labWk = weeks(Object.keys(S.d.jobs)); S.sheet = [k, x]; S.err = ''; $('#sheet')._h = ''; showSheet(); $('#sheet').scrollTop = 0; }, shut: () => $('#sheet').close(),
  filt: (k, x) => { S.f[k] = v(k) === x ? 'any' : x; render(); }, clearx: () => { clearF('x_'); S.sheet = null; render(); }, search: () => { S.sheet = null; render(); top0(); },
  bnext: () => { const e = stepMsg(S.bs); if (e) return fail(e); step(S.bs + 1); }, bback: () => step(Math.max(0, S.bs - 1)), bgo: k => step(+k),
  bsend: () => { for (const k of [0, 1, 3, 4]) { const e = stepMsg(k); if (e) { S.bs = k; return fail(e); } } saveBook(); if (S.user) return sendBook(); if (S.f.si_to && S.f.si_to === get('b_email').trim().toLowerCase()) { S.err = ''; S.sheet = ['code']; return render(); } sendCode(get('b_email')); },
  resend: () => { S.f.si_email = S.f.si_to; S.f.si_to = ''; S.err = ''; render(); }, signout: () => post('/api/signin', {}, 'DELETE').then(() => leave('/', 'Signed out'), e => toast(e.message)),
  wk: k => { S.wk = Math.max(0, S.wk + +k); render(); }, jt: t => { S.jt = t; S.err = ''; clearF('q_'); tabUrl(t === 'overview' ? '' : t); render(); }, per: p => { S.per = p; render(); }, set: (k, x) => { S.f[k] = x; tabUrl(['now', 'menus', 'all'].includes(x) ? '' : x); render(); },
  star: k => { S.f.rv_s = +k; render(); }, review: () => { const s = n(v('rv_s', S.d.reviews[id]?.stars)); if (!s) return toast('Tap a star first'); run('review', { id, stars: s, text: get('rv_t') }, () => clearF('rv_')); },
  tip: (_, a) => S.cfg.stripe && chef(job(id).chefId)?.card ? run('pay', { id, kind: 'tip', amount: +a }) : run('sent', { id, kind: 'tip', amount: +a, method: get('p_tm') }),
  pay: (_, kind) => run('pay', { id, kind }), sent: (_, kind, a) => run('sent', { id, kind, amount: +a, method: get('p_m') }),
  approve: (_, total) => { if (get('s_al', false) !== true) return fail('Tick the line that says your allergy list is complete.'); const name = get('s_name').trim(); if (name.length < 2) return fail('Type your name to sign.'); run('approve', { id, name, allergies: true, total: +total }, () => { clearF('s_'); top0(); }); },
  change: () => { const t = get('s_ch').trim(); if (!t) return toast('Say what you would like changed'); run('change', { id, text: t }, () => { clearF('s_'); top0(); }); },
  cancel: (_, back) => { S.sheet = null; run('cancel', { id, back: +back }, top0); }, decline: () => run('decline', { id }), refunded: () => run('refunded', { id }), archive: () => run('archive', { id }), repeat: k => run('repeat', { id: k }),
  fill: (_, k) => { S.f.msg = T[k](job(id)); S.f.say = k; $('#bar')._h = ''; render(); $('#msg').focus(); }, tmsg: (_, k) => location.assign(go('reply-' + id, 'say=' + k)),
  copymsg: () => { const t = get('msg').trim() || [...document.querySelectorAll('.msgs .me')].at(-1)?.firstChild?.textContent; t ? copy(t, 'Copied. Paste it into a text.') : toast('Write a message first'); },
  editjob: () => run('editjob', { id, how: get('e_how', undefined), date: get('e_date'), time: get('e_time'), guests: n(get('e_guests')), meals: n(get('e_meals', 1)), weeks: n(get('e_weeks', 1)), area: get('e_area'), address: get('e_addr'), miles: get('e_miles'), allergies: picked('e_al', AL), other: get('e_other'), severe: get('e_sev', false) === true }, () => clearF('e_')),
  label: x => { const [, k, state, ids] = x.split('|'); S.sheet = null; run('label', { id, k, state, ids: ids ? ids.split(',') : [], wks: S.labWk }); },
  aicheck: async () => { if (S.ai['c' + id]) return; S.ai['c' + id] = 1; render(); await run('aicheck', { id }); delete S.ai['c' + id]; render(); },
  hand: () => { const to = get('ho'); if (!to) return toast('Choose a chef first'); run('hand', { id, to }); }, useprice: t => { S.f.q_price = t; render(); },
  saveq: () => run('saveq', quoteArgs(), () => clearF('q_')), dropq: () => run('dropq', { id }, () => clearF('q_')), sendq: () => run('sendq', quoteArgs(), () => { clearF('q_'); S.jt = 'overview'; tabUrl(''); top0(); }),
  nophoto: k => { S.f[k] = ''; S.ph[k] = {}; render(); },
  copyg: () => { const j = job(id), ck = j.checks || {}; let a = ''; copy(groceries(j).filter(x => !ck['g_' + x.k]).map(x => (x.a !== a ? `\n${(a = x.a)}\n` : '') + `- ${qty(x.q, x.u)} ${x.n}`).join('\n').trim(), 'List copied'); },
  trip: x => { S.f.t_g = x; render(); }, copytrip: () => { let a = ''; copy(tripList(tripOf(job(id))).filter(x => !x.done).map(x => (x.a !== a ? `\n${(a = x.a)}\n` : '') + `- ${qty(x.left, x.u)} ${x.n}`).join('\n').trim(), 'List copied'); },
  resetg: () => run('resetg', { id }), done: () => run('done', { id }, () => { S.jt = 'profit'; tabUrl('profit'); }), hrs: () => run('hrs', { id, hours: n(get('jh')), miles: n(get('jmi')) }, () => { clearF('jh'); clearF('jmi'); }),
  true: () => run('true', { id }), conf: (_, pay) => run('conf', { id, pay }), notcome: (_, pay) => run('notcome', { id, pay }), unrec: (_, pay) => run('unrec', { id, pay }), endplan: (_, k) => run('endplan', { id, weeks: +k }), giveback: () => { const a = n(get('gb_a')); if (!a) return toast('Enter the amount'); run('giveback', { id, amount: a }, () => clearF('gb_')); }, delreview: k => run('delreview', { id: k }), phoneagain: () => run('phoneagain', {}, () => clearF('pc_')), phoneoff: () => run('phoneagain', { off: true }, () => clearF('pc_')), rec: () => { const a = n(get('rp_a')); if (!a) return toast('Enter the amount'); run('rec', { id, amount: a, kind: get('rp_k'), method: get('rp_m') }, () => clearF('rp_')); },
  paylink: () => { const u = get('jl').trim(); if (u && !safeUrl(u)) return toast('Paste a full https:// link'); run('paylink', { id, link: u }, () => clearF('jl')); },
  split: () => { const t = n(get('rc_t')), js = [...document.querySelectorAll('[id^=rs_]')].map(e => job(e.id.slice(3))).filter(Boolean), on = js.filter(j => n(get('rs_' + j.id)) > 0), trip = id && job(id) ? splitOf(job(id)) : [], need = trip.filter(j => groceries(j).length), shared = on.length < 2 && need.length > 1 && on.every(j => need.some(x => x.id === j.id)), use = on.length > 1 ? on : shared ? js.filter(j => need.some(x => x.id === j.id)) : js.filter(j => ['booked', 'approved'].includes(j.status)), costed = shared && need.every(j => groEst(j) > 0), size = j => costed ? groEst(j) : units(j), sum = use.reduce((a, j) => a + size(j), 0) || 1; if (!t) return toast('Enter the total first'); if (!use.length) return toast('No booked jobs to split across'); let left = t; use.forEach((j, i) => { const x = i === use.length - 1 ? r2(left) : r2(t * size(j) / sum); left = r2(left - x); S.f['rs_' + j.id] = x; }); render(); toast(`Split across ${plural(use.length, 'job')}`); },
  again: () => { clearF('hp_'); render(); }, sorted: (what, k) => run('sorted', { what, id: k }),
  delrec: k => run('bin', { what: 'receipts', id: k }), delmenu: k => run('bin', { what: 'menus', id: k }), delrcp: k => run('bin', { what: 'recipes', id: k }),
  useprice1: (i, p) => { if (!/^\d/.test(i)) S.f.mn_p = p; else S.f.mn_z[+i].p = p; render(); toast('Price changed. Save the item to keep it.'); },
  rowadd: () => { S.f.r_rows.push({ q: '', u: '', n: '', a: 'Produce', c: '' }); render(); [...document.querySelectorAll('.ingr .n')].at(-1).focus(); }, rowdel: k => { S.f.r_rows.splice(+k, 1); render(); },
  hide: on => run('hide', { on: !!on }), connect: () => run('connect', {}), openchef: (k, on) => run('openchef', { id: k, on: !!on }), domain: k => run('domain', { id: k, slug: get('o_s_' + k), domain: get('o_d_' + k) }, () => clearF('o_')),
  saverates: () => run('saverates', { from: get('t_from'), to: get('t_to'), rates: Object.fromEntries(Object.keys(TAX).map(k => [k, n(get('t_r_' + k))])) }, () => clearF('t_')), droprates: () => run('droprates', {}, () => clearF('t_')),
  aistop: () => stop?.abort(), aisave: () => { const x = S.ai[id].res; run('aisave', { menu: x, price: n(get('a_price')), jobId: job(id) ? id : '' }); },
  csv: () => copy([['Date', 'Client', 'Charged before tax', 'Sales tax', 'Tips', 'Groceries', 'Other costs', 'Miles', 'Profit', 'Profit a meal'], ...myJobs().filter(j => j.status === 'done').map(j => { const p = profit(j); return [j.date, '"' + String(j.client.name).replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""') + '"', p.c.sub, p.c.tax, p.c.tip, r2(p.food), r2(p.other + p.pack + p.power), p.miles, p.net, r2(p.per)]; })].map(r => r.join(',')).join('\n'), 'Copied. Paste it into a spreadsheet.'),
};
async function pickPhoto(k, f) { S.ph[k] = { busy: 1 }; render(); try { const x = await sendPhoto(f, k === 'rc_p'); S.f[k] = x.id; S.ph[k] = { url: x.url }; } catch (e) { S.ph[k] = { err: e.message }; } render(); }

/* ---------- forms ---------- */
const SUB = {
  signin: () => sendCode(get('si_email')),
  code: async next => { if (busyNow) return; lock(true); try { await post('/api/signin', { email: S.f.si_to, code: get('si_code') }); lock(false); if (view === 'book') { S.user = { email: S.f.si_to }; S.sheet = null; showSheet(); return sendBook(); } leave(next || '/bookings'); } catch (e) { lock(false); fail(e.message); } },
  account: () => run('account', { name: get('ac_n'), phone: get('ac_p'), sms: get('ac_sms', false) === true }, () => clearF('ac_')),
  report: () => { let from = ''; try { const r = new URL(document.referrer); if (r.host === location.host) from = r.pathname; } catch {} run('report', { text: get('hp_t'), email: S.user?.email || get('hp_e'), page: from, device: navigator.userAgent }, () => { clearF('hp_'); S.f.hp_done = 1; }); },
  phonecode: () => run('phonecode', { code: get('pc_code') }, () => clearF('pc_')),
  msg: async (_, side) => { const t = get('msg').trim(); if (!t || busyNow) return; const say = S.f.say || ''; await run('msg', { id, side, text: t, way: side === 'chef' && say === 'way', rebook: side === 'chef' && (say === 'rebook' || /hold a date/.test(t)) }, () => { S.f.msg = ''; S.f.say = ''; $('#msg').value = ''; $('#bar')._h = ''; tabUrl(''); }); $('#msg')?.focus(); scrollTo(0, document.body.scrollHeight); },
  receipt: () => { if (S.ph.rc_p?.busy) return fail('Wait for the photo to finish.'); run('receipt', { store: get('rc_s'), total: n(get('rc_t')), cat: get('rc_c'), date: get('rc_d') || today(), photo: v('rc_p'), jobId: id, parts: [...document.querySelectorAll('[id^=rs_]')].map(e => ({ jobId: e.id.slice(3), amt: r2(n(e.value)) })).filter(p => p.amt > 0) }); },
  menu: () => { if (S.ph.mn_ph?.busy) return fail('Wait for the photo to finish.'); const old = S.d.menus[id] || {}, o = get('mn_s') === 'order'; run('menu', { id, ...(o ? { unit: get('mn_u'), minQty: n(get('mn_q')) || 1, flavors: get('mn_f').split(',').map(x => x.trim()).filter(Boolean), sizes: (S.f.mn_z || []).filter(z => String(z.n).trim() || n(z.p)).map(z => ({ n: String(z.n).trim() || 'Regular', p: n(z.p), x: amt(z.x) || 1, k: n(z.k), m: n(z.m) })), cost: { k: n(get('mn_k', 0)), m: n(get('mn_m', 0)), t: n(get('mn_t', 0)), pay: n(get('mn_pay', 0)), run: n(get('mn_run', 0)) } } : { cost: { k: n(get('mn_vk', 0)), m: r2(amt(get('mn_vm', 0)) * 60), g: n(get('mn_vg', 0)), o: amt(get('mn_vo', 0)), w: r2(amt(get('mn_vw', 0)) * 60), e: minsEach(get('mn_ve')), pay: n(get('mn_pay', 0)), run: n(get('mn_run', 0)) } }), name: get('mn_n'), service: get('mn_s'), price: n(get('mn_p', 0)), desc: get('mn_d'), hidden: get('mn_hid', false) === true, recipeIds: all('recipes', r => r.chefId === me().id).filter(r => get('mr_' + r.id, false) === true).map(r => r.id), img: v('mn_img', old.img || (old.name ? '' : 'table')), photo: v('mn_ph', old.photo || '') }); },
  recipe: () => run('recipe', { id, name: get('r_n'), course: get('r_c'), serves: n(get('r_s')), allergens: picked('r_al', AL), steps: get('r_st'), ing: S.f.r_rows.filter(i => String(i.n).trim()).map(i => ({ q: amt(i.q), u: i.u, n: i.n, a: i.a, c: n(i.c), pc: amt(i.pc), pq: amt(i.pq), pu: i.pu || '' })) }),
  chef: k => {
    if (S.ph.c_ph?.busy) return fail('Wait for the photo to finish.'); const p = 'c_' + k + '_', x = Object.fromEntries(['name', 'tag', 'areas', 'bio', 'pay', 'phone'].map(y => [y, get(p + y)])), old = me() || {};
    for (const y of ['from', 'min', 'prepFrom', 'prepMin', 'travel', 'rushFee', 'rushHours', 'target', 'run', 'mileCost', 'depositPct', 'balanceDays', 'cancelDays', 'eventFrom', 'eventMin', 'classFrom', 'classMin', 'orderMin', 'delivery', 'leadDays', 'ordersADay']) if (document.getElementById(p + y)) x[y] = n(get(p + y)); else if (old[y] !== undefined) x[y] = old[y];
    for (const y of ['trade', 'kitchen', 'homeId', 'homePhone', 'pickupAt', 'area', 'openFrom', 'openTo']) x[y] = document.getElementById(p + y) ? get(p + y) : v(p + y, old[y] ?? (y === 'trade' ? 'chef' : '')); for (const y of ['pickup', 'delivers', 'instant']) x[y] = get(p + y, old[y] ?? y !== 'delivers') === true; x.openDays = document.getElementById(p + 'od_0') ? [0, 1, 2, 3, 4, 5, 6].filter(y => get(p + 'od_' + y, false) === true) : old.openDays;
    run('chef', { ...x, services: KINDS.filter(y => get(p + 'sv_' + y, false) === true), cuisines: picked(p + 'cu', CUIS), color: v(p + 'color', old.color || 'beet'), smsOk: get(p + 'sms', false) === true, payLink: document.getElementById(p + 'payLink') ? get(p + 'payLink') : old.payLink || '', blocked: get(p + 'blocked').split(/[,\s]+/).filter(Boolean), mins: Object.fromEntries([...Object.keys(RUNN), 'o_shop', 'o_cook', 'o_serve', 'o_drive', 'o_clean'].map(y => [y, document.getElementById(p + 'mn_' + y) ? n(get(p + 'mn_' + y)) : old.mins?.[y]]).filter(y => y[1] !== undefined)), photo: v('c_ph', old.photo || '') });
  },
  ai: async () => {
    if (S.ai[id]?.busy) return; const cnt = n(get('a_n')); for (const k of ['a_style', 'a_n', 'a_srv', 'a_cost', 'a_oth', 'a_diet', 'a_ad']) S.f[k] = get(k, ''); const avoid = picked('a_al', AL); for (const a of AL) S.f['a_al_' + slug(a)] = avoid.includes(a);
    delete S.f.a_price; stop = new AbortController(); S.ai[id] = { busy: true, stat: 'Thinking…' }; S.err = ''; render();
    try { S.ai[id] = { res: await draftMenu({ jobId: job(id) ? id : '', service: v('a_sv', 'dinner'), count: cnt, serves: n(S.f.a_srv), style: S.f.a_style, cost: n(S.f.a_cost), avoid, other: S.f.a_oth, diet: S.f.a_diet, adapt: S.f.a_ad === true }, stop.signal, k => { S.ai[id].stat = k ? `Writing dish ${k} of ${cnt}…` : 'Naming the menu…'; const e = $('#aistat'); if (e) e.textContent = S.ai[id].stat; }) }; render(); }
    catch (e) { delete S.ai[id]; e.name === 'AbortError' ? render() : fail(e.message); }
  },
};

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; e.preventDefault();
  if (b.dataset.sure && !b.dataset.armed) { const o = b.textContent; b.dataset.armed = 1; b.textContent = b.dataset.sure; setTimeout(() => { delete b.dataset.armed; b.textContent = o; }, 4000); return; }
  const [k, ...x] = b.dataset.a.split(':'); A[k]?.(...x);
});
document.addEventListener('submit', e => { if (!e.target.dataset.s) return; e.preventDefault(); const s = e.target.dataset.s, i = s.indexOf(':'), k = i < 0 ? s : s.slice(0, i); SUB[k]?.(...(k === 'code' ? [s.slice(i + 1)] : s.split(':').slice(1))); });
document.addEventListener('input', e => {
  const t = e.target; if (t.dataset.row) { const [k, f, w] = t.dataset.row.split('|'); (w === 'q_items' ? qItems() : S.f[w || 'r_rows'])[k][f] = t.value; } else if (t.dataset.g) S.f[t.dataset.g] = t.value; else if (t.id && t.type !== 'file') S.f[t.id] = t.type === 'checkbox' ? t.checked : t.value;
  if ($('#calc')) { document.querySelectorAll('[data-calc]').forEach(e => { const i = e.dataset.calc; e.innerHTML = calcOut(id, /^\d/.test(i) ? +i : i); }); document.querySelectorAll('[data-calcn]').forEach(e => { e.textContent = S.f.mn_z[e.dataset.calcn].n || 'New size'; }); }
  if ($('#rcf') && (t.dataset.row || t.id === 'r_s')) {
    const k = t.dataset.row?.split('|')[0], i = S.f.r_rows[k];
    if (i) { $(`[data-rc="${k}"]`).innerHTML = rowOut(i); const c = $(`[data-row="${k}|c"]`), u = useCost(i)?.c; if (c !== t) { c.readOnly = u != null; c.value = u ?? i.c; } }
    $('#rsum').innerHTML = recSum(S.d.recipes[id]); $('#bar')._h = '';
  }
  if ($('#isum') && /^i_q$/.test(t.id)) { const x = S.d.menus[S.sheet?.[1]]; if (x) { const l = line(x, { s: v('i_s'), q: v('i_q', x.minQty) }); $('#isum').textContent = m(l.p * l.q); } }
  if ($('#qprev') && (t.id?.startsWith('q_') || t.dataset.row?.endsWith('q_items'))) { const j = wip(job(id)); $('#qprev').innerHTML = qPrev(j); $('#qsum').innerHTML = sums(j, qForm(j)); $('#qtot').innerHTML = qTot(j); if ($('#qrisk') && /\|[nt]\|q_items$/.test(t.dataset.row || '')) $('#qrisk').innerHTML = qRisk(job(id)); }
  if (t.id === 'j_q') render(); saveBook();
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.type === 'file') { if (t.files?.[0]) pickPhoto(t.id, t.files[0]); return; }
  if (t.dataset.lab && t.checked) { t.checked = false; return A.sheet('label', t.dataset.lab); }
  if ($('#rcf') && t.dataset.row?.endsWith('|n')) { // a price already given in another recipe saves typing it again
    const i = S.f.r_rows[t.dataset.row.split('|')[0]], s = i.n.trim().toLowerCase(), y = s && !n(i.pc) && !n(i.c) && all('recipes', r => r.chefId === me()?.id).flatMap(r => r.ing).findLast(x => n(x.pc) && x.n.toLowerCase() === s);
    if (y) { Object.assign(i, { pc: y.pc, pq: y.pq, pu: y.pu }); for (const f of ['pc', 'pq', 'pu']) $(`[data-row="${t.dataset.row.split('|')[0]}|${f}"]`).value = y[f] ?? ''; $(`[data-row="${t.dataset.row.split('|')[0]}|pc"]`).dispatchEvent(new Event('input', { bubbles: true })); }
  }
  if (t.dataset.ck) { const [ids, k] = t.dataset.ck.split('|'), all_ = ids.split(','); for (const x of all_) if (S.d.jobs[x]) (S.d.jobs[x].checks ||= {})[k] = t.checked; quiet('check', { id: all_[0], ids: all_, k, on: t.checked, wks: weeks(all_) }); return render(); }
  if (t.dataset.visit) return quiet('visit', { id, date: t.dataset.visit.split('|')[1], on: t.checked });
  if (t.id === 'q_food') return run('saveq', quoteArgs(), () => clearF('q_'));
  if (t.id === 'q_add') { const x = S.d.menus[t.value]; if (x) qItems().push(line({ ...x, id: t.value })); delete S.f.q_add; return render(); }
  if (/^i_/.test(t.dataset.g || t.id)) { if (t.type === 'radio') showSheet(); return; } // redrawing on a typed field would swallow the tap that left it
  if (/^c_.*_trade$/.test(t.id)) { const p = t.id.slice(0, -5); if (id === 'new') { for (const k of KINDS) S.f[p + 'sv_' + k] = TRADE[t.value][2].includes(k); for (const k of ['depositPct', 'cancelDays', 'balanceDays']) delete S.f[p + k]; } return render(); }
  if (t.id === 'jm') { clearF('q_'); delete S.f.jm; return run('menufor', { id, menuId: t.value }); }
  if (/^pm_/.test(t.id)) { const k = t.id.slice(3), x = t.value; delete S.f[t.id]; return run('permit', { id, k, v: x }); }
  if (t.dataset.re !== undefined || /^(b_(sv|menu|how)|a_sv|g_t|c_.*_kitchen)$/.test(t.dataset.g)) render(); else if (/^b_weeks$/.test(t.id)) render();
});
document.addEventListener('focusout', () => setTimeout(() => { if (dirty && !typing()) render(); }, 60));
document.addEventListener('toggle', e => { if (e.target.dataset?.k) S.op[e.target.dataset.k] = e.target.open; }, true);
$('#sheet').addEventListener('close', () => { S.sheet = null; S.err = ''; }); $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') e.target.close(); });
/* Our own script errors go to the owner. Browser add-ons and lost connections do not. */
const ours = e => String(e?.stack || '').includes(location.origin); addEventListener('error', e => { if (ours(e.error)) tellServer(e.error); }); addEventListener('unhandledrejection', e => { if (ours(e.reason) && !/abort|offline|fetch|network|load failed/i.test(`${e.reason.name} ${e.reason.message}`)) tellServer(e.reason); });
addEventListener('pageshow', e => { if (e.persisted) { lock(false); refresh(true); } });

/* ---------- start ---------- */
if (view === 'book') { try { const x = JSON.parse(sessionStorage.getItem('book:' + id) || 'null'); if (x && !location.search) { Object.assign(S.f, x.f); S.bs = x.bs; } else if (x && /[?&](cart=|for=order)/.test(location.search)) Object.assign(S.f, x.f, { b_cart: S.f.b_cart, b_sv: S.f.b_sv }); } catch {}
  // The order kept with this page wins, unless the address brought its own.
  let kept = null; try { kept = sessionStorage.getItem('cart:' + id); } catch {} const q0 = new URLSearchParams(location.search), own = q0.get('cart') || (q0.get('again') && S.again?.service === 'order'); S.f.b_cart = readCart(kept !== null && !own ? kept : JSON.stringify(S.f.b_cart || []), id); if (S.cartLost) S.bs = 0; saveCart(); render(); bookStart(); if (location.search) { saveBook(); history.replaceState(null, '', location.pathname); } }
else if (view === 'chef') { try { S.f.b_cart = readCart(sessionStorage.getItem('cart:' + id), id); } catch {} render(); } else if (view === 'explore') { try { Object.assign(S.f, JSON.parse(sessionStorage.getItem('find') || '{}')); } catch {} render(); } else { draw(view, id); last = view + id + S.jt + S.bs; showTab(); } // draw() fills in form defaults; the server's HTML stays on screen
try { const x = JSON.parse(sessionStorage.getItem('toast') || 'null'); sessionStorage.removeItem('toast'); if (x) toast(...x); } catch {}
{ const q = new URLSearchParams(location.search), paid = view === 'booking' && q.get('paid'), st = q.get('stripe');
  if (paid) toast((job(id)?.payments || []).some(p => !p.ok && p.card) ? 'Your payment is on its way' : 'Payment received. Thank you.'); if (st) toast(st === 'ready' ? 'Stripe is connected' : 'Stripe needs a little more from you');
  if (paid || st || q.get('say')) history.replaceState(null, '', location.pathname); }
seen(); if (view === 'chat' || view === 'reply') scrollTo(0, document.body.scrollHeight);
if (S.user && !['signin', 'account', 'book', 'explore', 'chef', 'recipe', 'menu', 'receipt', 'draft', 'profile', 'terms', 'privacy', 'start', 'gone'].includes(view)) {
  const every = ['chat', 'reply'].includes(view) ? 6000 : 30000; setInterval(() => { if (!document.hidden && !busyNow && !S.sheet) refresh(); }, every); document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
document.documentElement.dataset.ready = '1';
