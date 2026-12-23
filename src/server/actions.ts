/** Every change anyone can make. The browser only names what it wants; the rules, prices and steps are decided here. */
import { sql, change, limit, tried, type Tx } from './db';
import type { Ctx } from './context';
import { Oops, have, origin } from './env';
import * as D from './data';
import * as M from './map';
import { lock, see, say, hold, free, step, settle, landed, giveBack, refundDue, end, isId } from './booking';
import { tellChef, tellClient, tellOwner, e164, askPhone, provePhone, unproved, flushSoon } from './notify';
import { checkout, closeSessions, connect, sendRefunds } from './stripe';
import { room } from './problems';
import { checkLabels, readMenu } from './ai';
import { amt, useCost } from '../core/cost.js';
import { withState, chef, job } from '../core/state.js';
import { calc, dates, freeze, wip, menuOf, recsOf, quote, thaw, groEst, units, line, lines, isOrder, isPrep, thisVisit, weekOf, NOTE } from '../core/maths.js';
import { risks, lineState, riskKeys, passed, detect } from '../core/safety.js';
import { termLines, what, first, title } from '../core/words.js';
import { KINDS, TRADE, UNITS, AL, CUIS, EQUIP, CATS, AISLES, COURSES, METHODS, RUNN, TAX, LIVE } from '../core/facts.js';
import { today, now, addD, cents, m, n, fd, isDate, list, gap, pd, plural, slug as key, r2 } from '../core/util.js';

type Args = Record<string, any>;
type Out = { go?: string; toast?: string; url?: string; undo?: [string, Args]; id?: string } | void;

/* ---------- reading what the browser sent ---------- */
const str = (v: any, max = 300) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const num = (v: any, lo: number, hi: number, what: string) => { const x = v === '' || v == null ? 0 : Number(v); if (!Number.isFinite(x) || x < lo || x > hi) throw new Oops(`${what} should be between ${lo} and ${hi}.`); return x; };
const whole = (v: any, lo: number, hi: number, what: string) => Math.round(num(v, lo, hi, what));
const money = (v: any, what: string, hi = 100000) => cents(num(v, 0, hi, what));
const pick = (v: any, from: string[], dflt: string) => (from.includes(v) ? v : dflt);
const some = (v: any, from: string[]) => from.filter(x => Array.isArray(v) && v.includes(x));
const day = (v: any, what = 'date') => { const s = str(v, 10); if (!isDate(s)) throw new Oops(`Check the ${what}.`); return s; };
const time = (v: any) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(str(v)) ? str(v) : '18:00');
const https = (v: any) => { const s = str(v, 500); if (s && !/^https:\/\/[^\s"'<>]+$/.test(s)) throw new Oops('Paste a full https:// link.'); return s; };
const photo = (v: any, chefId: string) => { const s = str(v, 120); if (s && !new RegExp(`^${chefId}/[0-9a-f-]{36}\\.jpg$`).test(s)) throw new Oops('Add that photo again.'); return s; };
const plus = (a: any) => { if (!a) throw new Oops('That is not here any more.', 404); return a; };

const me = (c: Ctx) => { if (!c.user) throw new Oops('Sign in first.', 401); return c.user; };
const cook = (c: Ctx) => { me(c); if (!c.chefId) throw new Oops('Set up your kitchen first.', 403); return c.chefId; };
const boss = (c: Ctx) => { me(c); if (!c.owner) throw new Oops('Only the owner can do that.', 403); };

/* ---------- small pieces ---------- */
/** Someone ticked the box for texts. A new number has to be confirmed with a code first. */
async function texts(tx: Tx, user: string, phone: string, on: boolean) {
  if (!on || !have.sms()) return '';
  // Too many codes for one day is no reason to lose the rest of what they saved.
  const r = await askPhone(tx, user, phone).catch(e => { if (e instanceof Oops) return e.message; throw e; }); if (r === 'stop') throw new Oops('That number replied STOP. Text START to us from that phone to get texts again.');
  return r === 'sent' ? ' Type the code we texted you to turn on texts.' : r === 'ok' ? '' : ' ' + r;
}
const chefName = async (tx: Tx, id: string) => (await tx`select name from chefs where id = ${id}`)[0].name as string;
const patchPriv = async (tx: Tx, id: string, o: any) => { await tx`update booking_private set ${tx(o)} where booking_id = ${id}`; };
/** The copy of a menu a client sees. Allergens are read from the recipes at that moment. */
function snap(mn: any, d: any) {
  if (!mn) return null;
  if (mn.cart) return { name: mn.name, desc: '', service: 'order', price: 0, img: mn.img, photo: mn.photo, cart: 1, dishes: mn.dishes };
  return withState({ d }, () => { const rs = recsOf(mn); return { name: mn.name, desc: mn.desc, service: mn.service, price: cents(mn.price), img: mn.img, photo: mn.photo, dishes: rs.length ? rs.map((r: any) => ({ name: r.name, course: r.course, allergens: detect(r) })) : mn.dishes }; });
}
const draftSave = (tx: Tx, id: string, draft: any) => tx`update booking_private set draft = ${draft ? tx.json({ ...draft, ...(draft.quote ? { quote: M.quoteIn(draft.quote) } : {}) }) : null} where booking_id = ${id}`;

/** The numbers on the chef's quote form, checked. */
function quoteForm(q: any, base: any) {
  const o: any = { ...base };
  const f = (k: string, what: string, hi = 100000) => { if (q[k] !== undefined) o[k] = r2(num(q[k], 0, hi, what)); };
  f('price', 'The price'); f('min', 'The minimum'); f('travel', 'Travel'); f('rush', 'The short notice fee'); f('helper', 'Extra help'); f('discount', 'The discount'); f('gest', 'The grocery estimate');
  f('depPct', 'The deposit', 100);
  if (q.rate !== undefined) o.rate = q.rate === '' || q.rate == null ? '' : num(q.rate, 0, 15, 'The tax rate');
  if (q.gmode !== undefined) o.gmode = pick(q.gmode, ['in', 'cost'], 'in');
  if (q.taxOn !== undefined) o.taxOn = !!q.taxOn;
  if (q.note !== undefined) o.note = str(q.note, 1000);
  if (base.items && Array.isArray(q.items)) { o.items = q.items.slice(0, 40).map((l: any) => ({ id: isId(l?.id) ? l.id : '', n: str(l?.n, 80), u: pick(l?.u, UNITS, ''), s: str(l?.s, 60), f: str(l?.f, 60), t: long(l?.t), q: whole(l?.q, 0, 500, 'How many'), p: r2(num(l?.p, 0, 20000, 'A price')), x: num(l?.x, 0, 100, 'The recipe amount') || 1 })).filter((l: any) => l.n && l.q > 0); if (!o.items.length) throw new Oops('Keep at least one item on the order.'); }
  return o;
}
async function menuFor(tx: Tx, chefId: string, id: any, service?: string) {
  if (!id) return null;
  if (!isId(id)) throw new Oops('Pick a menu from the list.');
  const [r] = await tx`select * from menus where id = ${id} and chef_id = ${chefId} ${service ? tx`and service = ${service}` : tx``}`;
  return plus(r);
}

/** A request that is too long is refused, never cut, because the end of it may be the part that matters. */
const long = (v: any) => { const t = str(v, 5000); if (t.length > NOTE) throw new Oops(`That request is too long. Keep it under ${NOTE} characters and send the rest as a message.`); return t; };
/** What someone put in their order, at the menu's own prices. Anything not on a menu is left for the maker to price. */
async function basket(tx: Tx, chefId: string, raw: any) {
  const a = (Array.isArray(raw) ? raw : []).slice(0, 30), ids = a.map((l: any) => l?.id).filter(isId);
  const ms = Object.fromEntries((ids.length ? await tx`select * from menus where chef_id = ${chefId} and service = 'order' and deleted_at is null and not hidden and id in ${tx(ids)}` : []).map(r => [r.id, { id: r.id, ...M.menuOut(r) }]));
  const o = a.map((l: any) => {
    if (l?.id) { const mn: any = ms[l.id]; if (!mn) throw new Oops('Something in your order is no longer offered. Remove it and look again.'); if (whole(l.q, 1, 500, 'How many') < mn.minQty) throw new Oops(`The smallest order of ${mn.name} is ${mn.minQty}.`); if (mn.sizes.length && !mn.sizes.some((z: any) => z.n === l.s)) throw new Oops(`Pick a size for ${mn.name}.`); if (mn.flavors.length && !mn.flavors.includes(l.f)) throw new Oops(`Pick a flavor for ${mn.name}.`); return line(mn, { ...l, t: long(l.t) }); }
    const t = long(l?.t); if (!t) throw new Oops('Say what you would like made.'); return { id: '', n: str(l.n, 80) || 'Custom order', u: '', s: '', f: '', t, q: whole(l.q, 1, 500, 'How many'), p: 0, x: 1 };
  });
  if (!o.length) throw new Oops('Add something to your order first.'); return o;
}

/* ---------- actions ---------- */
/** The bookings a tick is for: one, or every order on the same shopping trip. */
const trip = (a: any): string[] => { const ids = Array.isArray(a.ids) && a.ids.length ? [...new Set(a.ids.slice(0, 1000))] : [a.id]; if (!ids.every(isId)) throw new Oops('That is not here any more.', 404); return (ids as string[]).sort(); };
/** Before a tick is saved on a meal prep plan, clear what was ticked for another visit. `seen` is the visit the screen was showing. */
async function thisWeek(tx: any, id: string, seen?: any) {
  const [r] = await tx`select b.service, b.date, b.weeks, p.visits, p.checks from bookings b join booking_private p on p.booking_id = b.id where b.id = ${id}`; if (!r || !isPrep(r)) return;
  const wk = thisVisit(r), had = r.checks.wk; if (seen && seen !== wk) throw new Oops('A new week has started. Look at the list again.', 409);
  if (!had && weekOf(r) === 0) await tx`update booking_private set checks = checks || ${tx.json({ wk })} where booking_id = ${id}`; else if (had !== wk) await tx`update booking_private set checks = ${tx.json({ wk })}, labels = '{}' where booking_id = ${id}`;
}
/** Ticks a line on each booking. A line that waits for a label is refused, or left alone when `skip` is set. On a shared trip, someone who cannot have the item is always left alone. */
async function tickAll(tx: any, chefId: string, ids: string[], k: string, on: boolean, wks: any = {}, skip = false) {
  if (!ids.length) return; for (const x of ids) { await lock(tx, x, { chef: chefId }); await thisWeek(tx, x, wks?.[x]); }
  let use = ids;
  if (k.startsWith('g_') && on) {
    const rows = (await see(tx, chefId, ids))(() => ids.map(x => ({ x, ...lineState(job(x), k.slice(2)) }))), left = ids.length > 1 || skip ? rows.filter(r => r.g && !r.stop) : rows;
    if (!skip && left.some(r => r.need)) throw new Oops('Read that label first.'); use = left.filter(r => !r.need).map(r => r.x);
  }
  if (use.length) await tx`update booking_private set checks = checks || ${tx.json({ [k]: on })} where booking_id in ${tx(use)}`;
}
export const ACTIONS: Record<string, (c: Ctx, a: Args) => Promise<Out>> = {
  /* client */
  async book(c, a) {
    const u = me(c), id = str(a.id, 36); if (!isId(id) || !isId(a.chefId)) throw new Oops('Start the request again.'); let ready = false;
    await change(async tx => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`; // a double tap waits here, then finds the first one
      const [had] = await tx`select id from bookings where id = ${id}`; if (had) return;
      const [ch] = await tx`select * from chefs where id = ${a.chefId} and approved and not hidden`; if (!ch) throw new Oops('This chef is not taking bookings right now.'); if (ch.user_id === u.id) throw new Oops('This is your own kitchen, so you cannot book it.');
      await limit(tx, u.id, 'book', 12, 'That is a lot of requests for one day. Try again tomorrow.', today());
      const service = pick(a.service, ch.services, ch.services[0]), prep = service === 'prep', order = service === 'order', date = day(a.date);
      if (date < today()) throw new Oops('Pick a date from today on.');
      if (date > addD(today(), 730)) throw new Oops('Pick a date in the next two years.');
      const j = { id, chef_id: ch.id, service, date, guests: order ? 1 : whole(a.guests, 1, 500, 'The number of people'), meals: prep ? whole(a.meals, 1, 50, 'Meals each') : 1, weeks: prep ? whole(a.weeks, 1, 52, 'Weeks') : 1 };
      const how = !order ? '' : pick(a.how, [ch.pickup ? 'pickup' : '', ch.delivers ? 'delivery' : ''].filter(Boolean), ch.delivers && !ch.pickup ? 'delivery' : 'pickup'), items = order ? await basket(tx, ch.id, a.items) : [], at = time(a.time);
      if (order) {
        if (gap(date) < ch.lead_days) throw new Oops(ch.lead_days === 1 ? 'Orders need a day’s notice. Pick a later date.' : `Orders need ${ch.lead_days} days’ notice. Pick a later date.`);
        if (!ch.open_days.includes(pd(date).getDay())) throw new Oops('There are no orders on that weekday. Pick another date.');
        if (at < ch.open_from.slice(0, 5) || at > ch.open_to.slice(0, 5)) throw new Oops('Pick a time inside the opening hours.');
        if (date === today() && at <= now().slice(11, 16)) throw new Oops('That time has passed. Pick a later time or another day.');
        const [{ k }] = await tx`select count(*)::int as k from order_days where chef_id = ${ch.id} and date = ${date}`; if (k >= ch.orders_a_day) throw new Oops('That day is full. Pick another.');
      }
      if (dates(j).some((x: string) => ch.blocked?.includes(x))) throw new Oops(prep ? 'One of those weeks is not free. Pick another start or fewer weeks.' : 'That date is taken. Pick another.');
      const [clash] = await tx`select date from chef_dates where chef_id = ${ch.id} and date in ${tx(dates(j))} order by date limit 1`;
      if (clash && !order) throw new Oops(clash.date === date ? 'That date is taken. Pick another.' : `${ch.name} is booked on ${fd(clash.date)}. Pick another start or fewer weeks.`);
      const name = str(a.name, 80), phone = str(a.phone, 30), address = str(a.address, 300);
      if (!name) throw new Oops('Add your name.'); if (!address && how !== 'pickup') throw new Oops(order ? 'Add the address for the delivery.' : service === 'event' ? 'Add the address of the event.' : service === 'class' ? 'Add the address for the class.' : 'Add the address where the chef will cook.');
      const mn = order ? null : await menuFor(tx, ch.id, a.menuId, service); if (mn && (mn.hidden || mn.deleted_at)) throw new Oops('That menu is no longer offered. Pick another.');
      const menu = mn ? { name: mn.name, desc: mn.descr, service: mn.service, price: mn.price_cents, img: mn.img, photo: mn.photo, dishes: mn.dishes } : null, notes = str(a.notes, 3000);
      await tx`insert into bookings ${tx({ ...j, items: tx.json(M.itemsIn(items)), how, time: at, client_id: u.id, client_name: name, client_email: u.email, client_phone: phone, occasion: order ? '' : prep ? 'Weekly meal prep' : str(a.occasion, 120), budget_cents: money(a.budget, 'The budget', 1000000),
        menu_id: mn?.id || null, menu: menu && tx.json(menu), allergies: some(a.allergies, AL), other: str(a.other, 300), severe: a.severe === true, diet: str(a.diet, 300), equip: some(a.equip, EQUIP), food: order || service === 'event' ? 'chef' : pick(a.food, ['chef', 'host'], 'chef'), gear: pick(a.gear, ['chef', 'host'], 'host'),
        address: how === 'pickup' ? '' : address, area: how === 'pickup' ? ch.area : pick(a.area, Object.keys(TAX), 'atlF'), notes } as any)}`;
      await tx`insert into booking_private (booking_id, chef_id) values (${id}, ${ch.id})`;
      if (notes) await say(tx, id, 'client', notes);
      const sms = a.sms === true && !!e164(phone);
      await tx`insert into profiles (user_id, name, phone, sms_ok, sms_at) values (${u.id}, ${name}, ${phone}, ${sms}, ${sms ? new Date() : null}) on conflict (user_id) do update set name = excluded.name, phone = excluded.phone, sms_ok = excluded.sms_ok, sms_at = excluded.sms_at`;
      if (sms) await texts(tx, u.id, phone, true).catch(e => { if (!(e instanceof Oops)) throw e; }); // a problem with texts never stops a request
      if (order) {
        const seen = await see(tx, ch.id, id), mine = await D.kitchen(tx, ch.id, id);
        // With no notes, allergies or special requests there is nothing to talk over, so the client gets the total straight away and can pay.
        const [visit] = await tx`select 1 from chef_dates where chef_id = ${ch.id} and date = ${date}`;
        const plain = ch.instant && !visit && !notes && !str(a.other, 300) && !str(a.diet, 300) && !some(a.allergies, AL).length && items.every(l => l.id && l.p > 0 && !l.t);
        const r = seen(y => { const c0: any = calc(y); return { snap: snap(menuOf(y), mine), ok: plain && !c0.miss && c0.total > 0, q: freeze(y), total: c0.total, name: title(y), what: what(y) }; });
        await tx`update bookings set menu = ${tx.json(r.snap as any)} where id = ${id}`;
        if (r.ok) {
          await tx`update bookings set quote = ${tx.json(M.quoteIn({ ...r.q, auto: true }) as any)}, status = 'quoted' where id = ${id}`; ready = true;
          await tellClient(tx, { client_id: u.id }, { key: `total:${id}`, subject: `Your order with ${ch.name}: ${m(r.total)}`, text: `${r.name} for ${fd(date)} comes to ${m(r.total)}. Approve it and pay to hold your place.`, path: '/bookings/' + id, sms: false });
        } else await tellClient(tx, { client_id: u.id }, { key: 'sent:' + id, subject: `${ch.name} has your request`, text: `You asked ${ch.name} for ${r.name} on ${fd(date)}. There is nothing to pay until you approve the total.`, path: '/bookings/' + id, sms: false });
        await tellChef(tx, ch.id, { key: 'new:' + id, subject: `New order from ${name}`, text: `${name} asked for ${r.name} on ${fd(date)}, ${what({ ...j, items, how })}. ${r.ok ? `They have the total of ${m(r.total)} and can pay now.` : 'Check it and send the total.'}`, path: '/kitchen/jobs/' + id });
        return;
      }
      await tellChef(tx, ch.id, { key: 'new:' + id, subject: `New request from ${name}`, text: `${name} asked about ${fd(date)} for ${what(j)}. Send a quote to hold their interest.`, path: '/kitchen/jobs/' + id });
      await tellClient(tx, { client_id: u.id }, { key: 'sent:' + id, subject: `${ch.name} has your request`, text: `You asked ${ch.name} about ${fd(date)}. There is nothing to pay until you approve a quote.`, path: '/bookings/' + id, sms: false });
    });
    return { go: '/bookings/' + id, toast: ready ? 'Check the total, then approve it' : 'Request sent' };
  },
  async approve(c, a) {
    const u = me(c); let booked = false, order = false;
    if (a.allergies !== true) throw new Oops('Tick the line that says your allergy list is complete.');
    const name = str(a.name, 80); if (name.length < 2) throw new Oops('Type your name to sign.');
    await change(async tx => {
      const b = await lock(tx, a.id, { client: u.id }); if (b.status !== 'quoted') throw new Oops('This quote changed. Look at it again.', 409);
      if (b.date < today()) throw new Oops('That date has passed. Ask for a new one.'); await still(tx, b);
      const look = await see(tx, b.chef_id, b.id), x = look(j => ({ c: calc(j), terms: termLines(j) }));
      if (cents(a.total) !== cents(x.c.total)) throw new Oops('The price changed while you were reading. Check the new total, then sign.', 409);
      order = b.service === 'order'; await hold(tx, b);
      await tx`update agreements set void = true where booking_id = ${b.id} and not void`;
      const { quote: _q, menu: _m, ...rest } = b;
      const [g] = await tx`insert into agreements (booking_id, name, ip, terms, total_cents, dep_cents, quote, menu, booking) values (${b.id}, ${name}, ${c.ip}, ${x.terms}, ${cents(x.c.total)}, ${cents(x.c.dep)}, ${tx.json(b.quote)}, ${b.menu && tx.json(b.menu)}, ${tx.json(JSON.parse(JSON.stringify(rest)))}) returning id, signed_at`;
      await step(tx, b.id, 'approved'); await say(tx, b.id, 'client', 'I approved the quote.');
      const ch = await chefName(tx, b.chef_id), day_ = fd(b.date, { weekday: 'long', month: 'long', day: 'numeric' });
      await tellClient(tx, b, { key: 'signed:' + g.id, subject: 'Your signed agreement', path: '/bookings/' + b.id, sms: false, text: '',
        body: [`This is your copy of the agreement with ${ch} for ${day_}.`, `${order ? 'Order' : 'Menu'}: ${b.menu?.name || 'As quoted'}\nTotal: ${m(x.c.total)}\n${x.c.dep < x.c.total ? 'Deposit' : 'Payment'}: ${m(x.c.dep)}`, x.terms.map((t: string) => '• ' + t).join('\n'), `Allergies you listed: ${list([...b.allergies, ...String(b.other).split(/[,;]+/).map((s: string) => s.trim()).filter(Boolean)]) || 'none'}`, `Signed by ${name} on ${new Date(g.signed_at).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'long', timeStyle: 'short' })}, Atlanta time.`].join('\n\n') });
      await tellChef(tx, b.chef_id, { key: 'approved:' + g.id, subject: `${b.client_name} approved your quote`, text: `${b.client_name} signed for ${day_}. The ${order ? 'payment' : 'deposit'} of ${m(x.c.dep)} is next.`, path: '/kitchen/jobs/' + b.id });
      booked = await settle(tx, b.chef_id, b.id);
      const over = await giveBack(tx, b.chef_id, b.id); if (over) { const t = `The new total is lower than what you paid, so ${m(over / 100)} goes back to you.`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: 'over:' + g.id, subject: `${m(over / 100)} is coming back to you`, text: t, path: '/bookings/' + b.id }); await tellChef(tx, b.chef_id, { key: 'over:chef:' + g.id, subject: `${b.client_name} is owed ${m(over / 100)}`, text: `The new total is lower than what ${b.client_name} paid. Card money goes back by itself. Send the rest the way they paid.`, path: `/kitchen/jobs/${b.id}?tab=profit` }); }
      if (!booked) await tellClient(tx, b, { key: 'depdue:' + g.id, subject: `Pay to hold ${fd(b.date)}`, text: `Your ${order ? 'payment' : 'deposit'} of ${m(x.c.dep)} holds ${fd(b.date)} with ${ch}.`, path: '/bookings/' + b.id, email: false });
    });
    await sendRefunds();
    return { toast: booked ? (order ? 'Your order is confirmed.' : 'Signed. You are booked.') : order ? 'Approved. Pay to hold your place.' : 'Signed. Pay the deposit to hold the date.' };
  },
  async change(c, a) {
    const u = me(c), t = str(a.text, 1000); if (!t) throw new Oops('Say what you would like changed.');
    await change(async tx => {
      const b = await lock(tx, a.id, { client: u.id }); if (b.status !== 'quoted') throw new Oops('This quote changed. Look at it again.', 409);
      await tx`update bookings set status = 'changes', change = ${t} where id = ${b.id}`; await say(tx, b.id, 'client', t);
      await tellChef(tx, b.chef_id, { key: `change:${b.id}:${Date.now()}`, subject: `${b.client_name} asked for a change`, text: `${b.client_name}: ${t.slice(0, 200)}`, path: '/kitchen/jobs/' + b.id });
    });
    return { toast: 'Your change was sent' };
  },
  async cancel(c, a) {
    const u = me(c); let back = 0;
    await change(async tx => {
      const b = await lock(tx, a.id, { client: u.id }); back = await end(tx, b, 'client');
      if (cents(a.back) < back || cents(a.back) > back) throw new Oops('Your refund amount changed. Look again before you cancel.', 409);
      await say(tx, b.id, 'client', `I cancelled this booking.${back > 0 ? ` You owe me ${m(back / 100)} back.` : ''}`);
      await tellChef(tx, b.chef_id, { key: 'cancel:' + b.id, subject: `${b.client_name} cancelled`, text: `${b.client_name} cancelled ${fd(b.date)}.${back ? ` ${m(back / 100)} goes back to them.` : ''}`, path: '/kitchen/jobs/' + b.id });
    });
    await closeSessions(a.id); await sendRefunds();
    return { toast: 'Booking cancelled' };
  },
  async pay(c, a) {
    const u = me(c), kind = pick(a.kind, ['deposit', 'balance', 'tip'], ''); if (!kind) throw new Oops('Pick what this pays for.');
    const x = await change(async tx => {
      const b = await lock(tx, a.id, { client: u.id }), look = await see(tx, b.chef_id, b.id), c0 = look(j => calc(j));
      const [p] = await tx`select * from chef_private where chef_id = ${b.chef_id}`; if (!have.stripe() || !p.stripe_ready) throw new Oops('Cards are not taken here yet. Use another way to pay.');
      const [waiting] = await tx`select 1 from payments where booking_id = ${b.id} and kind = ${kind} and status = 'pending'`; if (waiting && kind !== 'tip') throw new Oops('A payment is already on its way.'); if (kind === 'deposit') await still(tx, b, true);
      return { b, account: p.stripe_account, name: await chefName(tx, b.chef_id), cents: owed(b, kind, c0, a.amount) };
    });
    return { url: await checkout({ booking: x.b, kind, cents: x.cents, account: x.account, email: u.email, name: `${kind === 'tip' ? 'Tip for' : kind === 'deposit' ? 'Deposit to' : 'Balance to'} ${x.name}, ${fd(x.b.date)}`, back: origin(c.host) }) };
  },
  /** The client says they paid by hand. It only counts once the chef confirms it. */
  async sent(c, a) {
    const u = me(c), kind = pick(a.kind, ['deposit', 'balance', 'tip'], ''), amt = money(a.amount, 'The amount'); if (!kind || !amt) throw new Oops('Enter the amount.');
    await change(async tx => {
      const b = await lock(tx, a.id, { client: u.id }), look = await see(tx, b.chef_id, b.id), c0 = look(j => calc(j)); if (amt > owed(b, kind, c0, amt / 100)) throw new Oops('That is more than what is due.');
      const [waiting] = await tx`select 1 from payments where booking_id = ${b.id} and kind = ${kind} and status = 'pending'`; if (waiting) throw new Oops('You already marked this as sent. They will confirm it.'); if (kind === 'deposit') await still(tx, b, true);
      const method = pick(a.method, METHODS, 'Zelle');
      const [p] = await tx`insert into payments (booking_id, chef_id, kind, cents, method, status) values (${b.id}, ${b.chef_id}, ${kind}, ${amt}, ${method}, 'pending') returning id`;
      await say(tx, b.id, 'client', kind === 'tip' ? `I sent a tip of ${m(amt / 100)} by ${method}.` : `I sent ${m(amt / 100)} by ${method}.`);
      await tellChef(tx, b.chef_id, { key: 'sentpay:' + p.id, subject: `${b.client_name} says they paid ${m(amt / 100)}`, text: `${b.client_name} sent ${m(amt / 100)} by ${method}. Confirm it when it arrives.`, path: '/kitchen/jobs/' + b.id + '?tab=profit' });
    });
    if (kind !== 'tip') await closeSessions(a.id); // so a card page left open cannot take the same money again
    return { toast: kind === 'tip' ? 'Thank you. They will confirm it.' : 'They will confirm it arrived.' };
  },
  async review(c, a) {
    const u = me(c), stars = whole(a.stars, 0, 5, 'Stars'); if (!stars) throw new Oops('Tap a star first.');
    await change(async tx => {
      const b = await lock(tx, a.id, { client: u.id }); if (b.status !== 'done') throw new Oops('You can review this once it is done.'); if (b.chef_id === c.chefId) throw new Oops('You cannot review your own kitchen.');
      const [was] = await tx`select removed from reviews where booking_id = ${b.id}`; if (was?.removed) throw new Oops('This review was taken down. Write to us if you think that is wrong.');
      await tx`insert into reviews (booking_id, chef_id, stars, body, name) values (${b.id}, ${b.chef_id}, ${stars}, ${str(a.text, 1500)}, ${first({ client: { name: b.client_name } }).replace(/^there$/, 'a client')}) on conflict (booking_id) do update set stars = excluded.stars, body = excluded.body`;
    });
    return { toast: 'Review posted on the chef’s page' };
  },
  async account(c, a) {
    const u = me(c), phone = str(a.phone, 30), sms = a.sms === true; if (sms && !e164(phone)) throw new Oops('Add a mobile number to get texts.');
    let more = '';
    await change(async tx => {
      await tx`insert into profiles (user_id, name, phone, sms_ok, sms_at) values (${u.id}, ${str(a.name, 80)}, ${phone}, ${sms}, ${sms ? new Date() : null}) on conflict (user_id) do update set name = excluded.name, phone = excluded.phone, sms_ok = excluded.sms_ok, sms_at = excluded.sms_at`;
      more = await texts(tx, u.id, phone, sms);
    });
    return { toast: 'Saved.' + more };
  },
  async phonecode(c, a) { const u = me(c), bad = await change(tx => provePhone(tx, u.id, str(a.code, 12).replace(/[^0-9]/g, ''))); if (bad) throw new Oops(bad); return { toast: 'Texts are on' }; },
  async phoneagain(c, a) {
    const u = me(c); if (a.off) { await change(async tx => { const phone = await unproved(tx, u.id), digits = phone.slice(-10); if (!phone) return;
      await tx`update profiles set sms_ok = false where user_id = ${u.id} and right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = ${digits}`; await tx`update chef_private p set sms_ok = false from chefs c where c.id = p.chef_id and c.user_id = ${u.id} and right(regexp_replace(p.phone, '[^0-9]', '', 'g'), 10) = ${digits}`;
      await tx`delete from phones where user_id = ${u.id} and phone = ${phone}`; }); return { toast: 'No texts, then' }; }
    await change(async tx => { const phone = await unproved(tx, u.id); if (phone && await askPhone(tx, u.id, phone, true) === 'stop') throw new Oops('That number replied STOP. Text START to us from that phone to get texts again.'); }); return { toast: 'New code sent' };
  },

  /* both */
  async msg(c, a) {
    const u = me(c), t = str(a.text, 4000), side = a.side === 'chef' ? 'chef' : 'client'; if (!t) return;
    await change(async tx => {
      const b = await lock(tx, a.id, side === 'chef' ? { chef: cook(c) } : { client: u.id }); await limit(tx, u.id, 'msg', 400, 'That is a lot of messages for one day.', today());
      // One alert per unread run, so a fast chat does not send ten texts.
      const [un] = await tx`select 1 from messages where booking_id = ${b.id} and by = ${side} and chef_id = ${b.chef_id} and seen_at is null and created_at > now() - interval '3 hours'`;
      await say(tx, b.id, side, t); if (side === 'chef' && a.rebook) await patchPriv(tx, b.id, { rebooked: true });
      if (a.way) { await tellClient(tx, b, { key: `way:${b.id}:${today()}`, subject: `${await chefName(tx, b.chef_id)} is on the way`, text: t.slice(0, 300), path: `/bookings/${b.id}/chat`, mins: 30 }); return; }
      if (un) return;
      const o = { key: `msg:${b.id}:${side}:${Date.now()}`, text: t.slice(0, 200) };
      if (side === 'client') await tellChef(tx, b.chef_id, { ...o, subject: `Message from ${b.client_name}`, text: `${b.client_name}: ${o.text}`, path: '/kitchen/inbox/' + b.id });
      else { const nm = await chefName(tx, b.chef_id); await tellClient(tx, b, { ...o, subject: `Message from ${nm}`, text: `${nm}: ${o.text}`, path: `/bookings/${b.id}/chat` }); }
    });
  },
  async seen(c, a) {
    const u = me(c), side = a.side === 'chef' ? 'chef' : 'client'; if (!isId(a.id)) return;
    await change(async tx => { const b = await lock(tx, a.id, side === 'chef' ? { chef: cook(c) } : { client: u.id }); await tx`update messages set seen_at = now() where booking_id = ${b.id} and by = ${side === 'chef' ? 'client' : 'chef'} and seen_at is null ${side === 'chef' ? tx`and chef_id = ${b.chef_id}` : tx``}`; });
  },

  /* chef: quotes */
  async saveq(c, a) { const id = cook(c); await change(async tx => { const b = await lock(tx, a.id, { chef: id }); if (!LIVE.includes(b.status)) throw new Oops('This booking is closed.'); await keepDraft(tx, b, a); }); return { toast: 'Saved. The client does not see it until you send it.' }; },
  async menufor(c, a) {
    const id = cook(c);
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (!LIVE.includes(b.status)) throw new Oops('This booking is closed.');
      if (b.service === 'order') throw new Oops('Change the items on the Quote tab.');
      const mn = await menuFor(tx, id, a.menuId, b.service), [p] = await tx`select draft from booking_private where booking_id = ${b.id}`;
      const gest = (await see(tx, id, b.id))(j => groEst({ ...j, menuId: mn?.id || '' })); // the new menu's food cost, not the old one's
      const old = p.draft ? { ...p.draft, quote: M.quoteOut(p.draft.quote) } : {}, q = old.quote || {};
      await draftSave(tx, b.id, { ...old, menuId: mn?.id || '', alOk: '', alFor: [], blindOk: false, blindFor: [], quote: { ...q, gest, ...(mn ? { price: mn.price_cents / 100 } : {}) } });
      await patchPriv(tx, b.id, { ai_flags: tx.json([]), ai_checked: null });
    });
  },
  async dropq(c, a) { const id = cook(c); await change(async tx => { await lock(tx, a.id, { chef: id }); await draftSave(tx, a.id, null); }); return { toast: 'Changes dropped' }; },
  async sendq(c, a) {
    const id = cook(c); let msg = '';
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (!LIVE.includes(b.status)) throw new Oops('This booking is closed.');
      const [ap] = await tx`select approved from chefs where id = ${id}`; if (!ap.approved) throw new Oops('Your kitchen has to be approved before you can send quotes.');
      if (b.date < today()) throw new Oops('The date has passed. Change it under Edit details first.');
      await keepDraft(tx, b, a);
      const own = new Set((await tx`select id from menus where chef_id = ${id}`).map(r => r.id));
      const look = await see(tx, id, b.id);
      const r = look(j => {
        const w: any = wip(j), k = risks(w), mn: any = menuOf(w), dr = j.draft || {};
        if (!mn || mn.gone) throw new Oops('Attach a menu before you send the quote.');
        if (k.clash.length && !dr.alOk) throw new Oops('The menu has an allergen this client listed. Change the menu or write what you will swap.');
        if (k.blind.length && !dr.blindOk) throw new Oops(`Add ingredients for ${list(k.blind)}, or tick that you checked ${k.blind.length > 1 ? 'them' : 'it'} yourself.`);
        const q: any = quote(w), cx: any = calc(w, q), free0 = isOrder(w) && lines(w).find((l: any) => !(l.p > 0)); if (free0) throw new Oops(`Set a price for ${free0.n}.`); if (!isOrder(w) && !q.price) throw new Oops('Set a price.');
        const lost = isOrder(w) && lines(w).find((l: any) => l.id && j.items.every((y: any) => y.id !== l.id) && !own.has(l.id)); if (lost) throw new Oops(`${lost.n} is not on your list any more. Remove it and add it again.`);
        if (q.discount > cx.food + n(q.travel) + n(q.helper) + n(q.rush)) throw new Oops('The discount is bigger than the price.');
        if (cx.miss) throw new Oops(`The sales tax rate for ${fd(cx.miss)} is not confirmed yet, so this quote has to wait.`);
        return { q: freeze(w), food: w.food, menuId: w.menuId, mn, alOk: k.clash.length ? dr.alOk : '', keys: riskKeys(k), blind: k.blind.length > 0, total: cx.total, tax: cx.tax };
      });
      const d: any = await D.kitchen(tx, id, b.id);
      const [{ held }] = await tx`select exists (select 1 from payments where booking_id = ${b.id} and kind <> 'tip' and status in ('received', 'pending')) as held`;
      await tx`update agreements set void = true where booking_id = ${b.id} and not void`;
      await tx`update bookings set quote = ${tx.json(M.quoteIn(r.q) as any)}, menu_id = ${r.menuId || null}, menu = ${tx.json(snap(r.mn, d) as any)}, al_ok = ${r.alOk}, food = ${r.food}, change = '', trued_cents = null, status = 'quoted' where id = ${b.id}`;
      await tx`update booking_private set draft = null, blind_ok = ${r.blind}, sent_for = ${tx.json(r.keys)} where booking_id = ${b.id}`;
      if (!held) await free(tx, b.id);
      const nm = await chefName(tx, id);
      msg = `Your quote is ready: ${m(r.total)}${r.tax ? ' with tax' : ''}. Approve it on your booking page and I will hold ${b.service === 'order' ? 'your place' : 'the date'}.`; await say(tx, b.id, 'chef', msg);
      await tellClient(tx, b, { key: `quote:${b.id}:${Date.now()}`, subject: `Your quote from ${nm} is ready`, text: `${nm} quoted ${m(r.total)} for ${fd(b.date)}. Look it over and approve it to hold the date.`, path: '/bookings/' + b.id });
    });
    await closeSessions(a.id);
    return { toast: 'Quote sent' };
  },
  async editjob(c, a) {
    const id = cook(c); let again = false, note = '';
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (!LIVE.includes(b.status)) throw new Oops('This booking is closed.');
      const prep = b.service === 'prep', order = b.service === 'order', x: any = { ...(order ? { how: pick(a.how, ['pickup', 'delivery'], b.how) } : {}), date: day(a.date), time: time(a.time), guests: order ? 1 : whole(a.guests, 1, 500, 'The number of people'), meals: prep ? whole(a.meals, 1, 50, 'Meals each') : 1, weeks: prep ? whole(a.weeks, 1, 52, 'Weeks') : 1, area: pick(a.area, Object.keys(TAX), b.area), address: str(a.address, 300), allergies: some(a.allergies, AL), other: str(a.other, 300), severe: a.severe === true };
      const same = (p: any, q: any) => JSON.stringify(p) === JSON.stringify(q), moved = !same(dates(b), dates({ ...b, ...x })), KEEP = ['date', 'time', 'guests', 'meals', 'weeks', 'area', 'how'];
      const less = b.allergies.some((y: string) => !x.allergies.includes(y)) || (!!b.other && b.other !== x.other) || (b.severe && !x.severe), more = x.allergies.some((y: string) => !b.allergies.includes(y)) || (!!x.other && b.other !== x.other) || (x.severe && !b.severe);
      const deal = moved || ['guests', 'meals', 'weeks', 'area', ...(order ? ['how'] : [])].some(k => b[k] !== x[k]) || String(b.time).slice(0, 5) !== x.time;
      if (moved && x.date < today()) throw new Oops('Pick a date from today on.');
      if (order && x.how === 'delivery' && !x.address) throw new Oops('Add the address for the delivery.');
      if (order && x.how === 'pickup' && b.how === 'delivery') { const [w] = await tx`select c.area, p.pickup_at from chefs c join chef_private p on p.chef_id = c.id where c.id = ${id}`; x.area = w.area; x.address = b.status === 'booked' ? w.pickup_at : ''; }
      if (order && x.how === 'pickup' && b.how === 'pickup') { x.address = b.address; x.area = b.area; } // the form does not show them
      // Once cooking has begun the client can no longer sign a new version, so the deal stays as signed.
      const begun = b.date < today() && (b.status === 'booked' || (!moved && ['quoted', 'approved'].includes(b.status)));
      if (begun && (deal || less)) throw new Oops(b.status !== 'booked' ? 'The date has passed. Pick a new one first.' : `This has already started, so you can only add allergies or fix the address.${prep ? ' To stop early, end the plan under Money.' : ' To change what they pay, use Money.'}`);
      await tx`update bookings set ${tx(x)} where id = ${b.id}`; await patchPriv(tx, b.id, { miles: a.miles === '' || a.miles == null ? null : num(a.miles, 0, 1000, 'Miles') });
      // A swap note written for the old list says nothing about a new allergy.
      if (more) await tx`update booking_private set draft = draft || '{"alOk": "", "alFor": [], "blindOk": false, "blindFor": []}'::jsonb where booking_id = ${b.id} and draft is not null`;
      const live = ['quoted', 'approved', 'booked'].includes(b.status), listed = (y: any) => list([...y.allergies, y.other].filter(Boolean)) || 'none', nm = await chefName(tx, id);
      if (!live && more) { await tx`update bookings set al_ok = '' where id = ${b.id}`; await patchPriv(tx, b.id, { blind_ok: false }); }
      const [own] = await tx`select delivery_cents from chefs where id = ${id}`, fee = order && x.how === 'delivery' ? own.delivery_cents : 0, swap = order && b.how !== x.how;
      const redraft = () => tx`update booking_private set draft = jsonb_set(draft, '{quote,travel}', ${tx.json(fee)}) where booking_id = ${b.id} and draft -> 'quote' is not null and jsonb_typeof(draft -> 'quote') = 'object'`;
      if (!live && swap) { await tx`update bookings set quote = jsonb_set(quote, '{travel}', ${tx.json(fee)}) where id = ${b.id} and quote is not null`; await redraft(); }
      if (!live || !(deal || less || more || b.address !== x.address)) return;
      const news = (y: any) => `${same([y.allergies, y.other, y.severe], [b.allergies, b.other, b.severe]) ? '' : ` Allergies on file: ${listed(y)}${y.severe ? ', severe' : ''}.`}${b.address === (y.address ?? x.address) ? '' : ` Address: ${(y.address ?? x.address) || 'none'}.`}`;
      const look = await see(tx, id, b.id), r = look(j => {
        const k = risks(j), was = new Set(risks({ ...j, allergies: b.allergies, other: b.other }).clash.map((y: any) => y.dish + y.a)), fresh = k.clash.some((y: any) => !was.has(y.dish + y.a));
        // Groceries billed at cost grow with the number of plates.
        if (order && b.how !== x.how && j.quote) j.quote = { ...j.quote, travel: fee / 100 };
        const g = j.quote?.gmode === 'cost' ? { ...j.quote, gest: r2(n(j.quote.gest) * units(j) / units(b)) } : j.quote, q = freeze({ ...j, quote: g }), y = { ...j, quote: q, trued: null };
        return { fresh, bad: (k.clash.length && (!j.alOk || fresh)) || (k.blind.length && (!j.blindOk || more)), miss: (calc({ ...y, quote: { ...q, rates: undefined } }) as any).miss, q, total: calc(y).total };
      });
      if ((less || more) && r.bad) {
        // A new allergy is always kept, even when the menu has to change first. Nothing is taken off, and the deal stays as it was.
        const safe = { ...Object.fromEntries(KEEP.map(k => [k, b[k]])), allergies: AL.filter(y => b.allergies.includes(y) || x.allergies.includes(y)), other: !b.other || x.other.includes(b.other) ? x.other : [b.other, x.other].filter(Boolean).join(', ').slice(0, 300), severe: b.severe || x.severe, ...(swap ? { address: b.address } : {}), al_ok: r.fresh ? '' : b.al_ok };
        await tx`update bookings set ${tx(safe)} where id = ${b.id}`; if (more) await patchPriv(tx, b.id, { blind_ok: false });
        const t = `I updated your booking.${news(safe)} I will adjust the menu and send it to you.`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: `food:${b.id}:${Date.now()}`, subject: `${nm} updated your booking`, text: t, path: '/bookings/' + b.id });
        note = `Allergies saved. The menu clashes with them, ${begun ? 'so change what you cook and message the client.' : 'so fix it on the Quote tab and send it again.'}${deal || less ? ' Your other changes were not saved. Enter them again after that.' : ''}`; return;
      }
      if (!(deal || less)) { const t = `I updated your booking.${news(x)}`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: `food:${b.id}:${Date.now()}`, subject: `${nm} updated your booking`, text: `${t} Message me if that is not right.`, path: '/bookings/' + b.id }); note = 'Saved. The client was told.'; return; }
      if (r.miss) throw new Oops(`The sales tax rate for ${fd(r.miss)} is not confirmed yet, so this change has to wait.`);
      again = true; if (swap) await redraft();
      const paid = look(j => calc(j).paid + calc(j).pend) > 0;
      if (paid) await hold(tx, { ...b, ...x }); else await free(tx, b.id);
      await tx`update agreements set void = true where booking_id = ${b.id} and not void`;
      await tx`update bookings set quote = ${tx.json(M.quoteIn(r.q) as any)}, trued_cents = null, status = 'quoted' where id = ${b.id}`;
      const t = `I updated your booking: ${fd(x.date)}, ${what({ ...b, ...x })}, ${m(r.total)}.${news(x)} Please approve it again.`; await say(tx, b.id, 'chef', t);
      await tellClient(tx, b, { key: `edit:${b.id}:${Date.now()}`, subject: 'Your booking changed', text: t, path: '/bookings/' + b.id });
    });
    if (again) await closeSessions(a.id);
    return { toast: again ? 'Saved and sent to the client to approve again' : note || 'Saved' };
  },
  async permit(c, a) {
    const id = cook(c), ok: any = { food: ['chef', 'host'], gear: ['chef', 'host'], cook: ['home', 'away'] }; if (!ok[a.k]?.includes(a.v)) throw new Oops('Pick one from the list.');
    await change(async tx => { const b = await lock(tx, a.id, { chef: id }); if (a.k === 'food' && ['quoted', 'approved', 'booked', 'done'].includes(b.status)) throw new Oops('Who buys the groceries is part of the quote. Change it on the Quote tab, then send the quote again.'); await tx`update bookings set ${tx({ [a.k]: a.v })} where id = ${b.id}`; if (a.k === 'food') await tx`update booking_private set draft = draft || ${tx.json({ food: a.v })} where booking_id = ${b.id} and draft is not null`; });
  },
  async hand(c, a) {
    const id = cook(c); let to = '';
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (!['new', 'quoted', 'changes'].includes(b.status)) throw new Oops('Only a request that is not signed yet can be passed on.');
      const [money] = await tx`select 1 from payments where booking_id = ${b.id} and status in ('open', 'pending', 'received')`; if (money) throw new Oops('They have paid you, so this one cannot be passed on. Decline it and the money goes back.');
      const [n2] = isId(a.to) ? await tx`select id, name, services, area, pickup, delivers from chefs where id = ${a.to} and approved and not hidden and id <> ${id}` : []; if (!n2) throw new Oops('Choose a chef first.'); if (!n2.services.includes(b.service)) throw new Oops(`${n2.name} does not offer that.`);
      const collect = b.service === 'order' && b.how === 'pickup'; if (b.service === 'order' && !(collect ? n2.pickup : n2.delivers)) throw new Oops(`${n2.name} does not offer ${collect ? 'pickup' : 'delivery'}.`);
      to = n2.name; const old = await chefName(tx, id);
      await say(tx, b.id, 'chef', `${old} is booked, so ${to} will quote you instead.`);
      await tx`update bookings set chef_id = ${n2.id}, area = ${collect ? n2.area : b.area}, address = ${collect ? '' : b.address}, menu_id = null, menu = null, quote = null, items = ${tx.json(b.items.map((l: any) => ({ ...l, id: '', p: 0 })))}, al_ok = '', change = '', pay_link = '', status = 'new' where id = ${b.id}`;
      await free(tx, b.id); await tx`delete from booking_private where booking_id = ${b.id}`; await tx`insert into booking_private (booking_id, chef_id) values (${b.id}, ${n2.id})`;
      await tellChef(tx, n2.id, { key: `hand:${b.id}:${n2.id}`, subject: `${old} passed you a request`, text: `${old} passed you ${b.client_name}'s request for ${fd(b.date)}.`, path: '/kitchen/jobs/' + b.id });
      await tellClient(tx, b, { key: `handed:${b.id}:${n2.id}`, subject: `${to} will quote you instead`, text: `${old} is booked, so ${to} will send your quote.`, path: '/bookings/' + b.id });
    });
    return { go: '/kitchen/jobs', toast: 'Passed to ' + to };
  },
  async decline(c, a) {
    const id = cook(c);
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }), back = await end(tx, b, 'chef'), nm = await chefName(tx, id);
      await say(tx, b.id, 'chef', `I can’t take this one, sorry.${back > 0 ? ` I will return the ${m(back / 100)} you paid.` : ''}`);
      await tellClient(tx, b, { key: 'decline:' + b.id, subject: `${nm} cannot take ${fd(b.date)}`, text: `${nm} cannot take ${fd(b.date)}.${back > 0 ? ` You get back the ${m(back / 100)} you paid.` : ''}`, path: '/bookings/' + b.id });
    });
    await closeSessions(a.id); await sendRefunds();
    return { go: '/kitchen/jobs', toast: 'Declined' };
  },
  async repeat(c, a) {
    const id = cook(c), k = crypto.randomUUID();
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }), date = addD(b.date > today() ? b.date : today(), b.service === 'prep' ? 7 * b.weeks : 28), { id: _i, status: _s, quote: _q, trued_cents: _t, al_ok: _a, change: _c, pay_link: _p, cancelled_by: _x, cancelled_at: _y, created_at: _z, menu, items, ...x } = b;
      await tx`insert into bookings ${tx({ ...x, id: k, date, address: b.how === 'pickup' ? '' : b.address, items: tx.json(b.quote?.items || items), menu: menu && tx.json(menu) } as any)}`;
      await tx`insert into booking_private (booking_id, chef_id, miles) select ${k}, chef_id, miles from booking_private where booking_id = ${b.id}`;
      if (b.status === 'done') await patchPriv(tx, b.id, { rebooked: true });
    });
    return { go: '/kitchen/jobs/' + k, toast: 'Copied. Set the new date, then send the quote.' };
  },
  async archive(c, a) { const id = cook(c); await change(async tx => { const b = await lock(tx, a.id, { chef: id }); if (LIVE.includes(b.status)) throw new Oops('Decline it first.'); const [owe] = await tx`select 1 from payments where booking_id = ${b.id} and kind = 'refund' and status = 'pending'`; if (owe) throw new Oops('Send the refund first.'); await patchPriv(tx, b.id, { archived: a.back !== true }); }); return a.back ? { toast: 'Job restored' } : { go: '/kitchen/jobs', toast: 'Job removed from your list', undo: ['archive', { id: a.id, back: true }] }; },

  /* chef: money */
  async conf(c, a) {
    const id = cook(c); let now = '';
    await change(async tx => { const b = await lock(tx, a.id, { chef: id }); const [p] = isId(a.pay) ? await tx`update payments set status = 'received', settled_at = now() where id = ${a.pay} and booking_id = ${b.id} and status = 'pending' and stripe_session is null and kind <> 'refund' returning *` : []; plus(p); await landed(tx, b.id, p.id); [{ status: now }] = await tx`select status from bookings where id = ${b.id}` as any; if (b.status !== 'approved') now = ''; });
    await closeSessions(a.id);
    return { toast: now === 'booked' ? 'Payment confirmed. It is booked.' : 'Payment confirmed' };
  },
  async notcome(c, a) { const id = cook(c); await change(async tx => { const b = await lock(tx, a.id, { chef: id }); const [p] = isId(a.pay) ? await tx`update payments set status = 'failed' where id = ${a.pay} and booking_id = ${b.id} and status = 'pending' and stripe_session is null and kind <> 'refund' returning *` : []; plus(p); const t = `The ${m(p.cents / 100)} by ${p.method} has not arrived. Can you check it?`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: 'notcome:' + p.id, subject: 'Your payment has not arrived', text: t, path: '/bookings/' + b.id }); }); return { toast: 'The client has been told' }; },
  async rec(c, a) {
    const id = cook(c), amt = money(a.amount, 'The amount'); if (!amt) throw new Oops('Enter the amount.');
    await change(async tx => { const b = await lock(tx, a.id, { chef: id }); if (['new', 'cancelled', 'declined'].includes(b.status)) throw new Oops('Send a quote before you record a payment.'); const kind = pick(a.kind, ['deposit', 'balance', 'tip'], 'balance'), due = (await see(tx, id, b.id))(j => cents(calc(j).due)); if (kind !== 'tip' && amt > due) throw new Oops(due > 0 ? `Only ${m(due / 100)} is left to pay. Record anything extra as a tip.` : 'This is already paid in full. Record anything extra as a tip.'); const [p] = await tx`insert into payments (booking_id, chef_id, kind, cents, method, status, settled_at) values (${b.id}, ${id}, ${kind}, ${amt}, ${pick(a.method, METHODS, 'Zelle')}, 'received', now()) returning id`; await landed(tx, b.id, p.id); });
    await closeSessions(a.id);
    return { toast: 'Payment recorded' };
  },
  /** Take back a by-hand payment that was recorded or confirmed by mistake. */
  async unrec(c, a) {
    const id = cook(c);
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }), [p] = isId(a.pay) ? await tx`update payments p set status = 'failed' where id = ${a.pay} and booking_id = ${b.id} and status = 'received' and stripe_session is null and kind <> 'refund' and not exists (select 1 from payments r where r.refund_of = p.id and r.status <> 'failed') returning *` : [];
      if (!p) throw new Oops('This payment cannot be undone, because part of it was already given back.');
      const c0 = (await see(tx, id, b.id))(j => calc(j)); if (b.status === 'booked' && cents(c0.held) < cents(c0.dep)) await step(tx, b.id, 'approved');
      const t = `The ${m(p.cents / 100)} by ${p.method} was marked as received by mistake, so I took it off.`; await say(tx, b.id, 'chef', t);
      await tellClient(tx, b, { key: 'unrec:' + p.id, subject: 'A payment was corrected', text: t, path: '/bookings/' + b.id });
    });
    return { toast: 'Payment taken off' };
  },
  /** Give some money back without asking for it again, such as after a problem with the meal. */
  async giveback(c, a) {
    const id = cook(c), amt = money(a.amount, 'The amount'); if (!amt) throw new Oops('Enter the amount.');
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (!['booked', 'done'].includes(b.status)) throw new Oops('Decline the booking instead, and everything goes back.');
      const paid = (await see(tx, id, b.id))(j => cents(calc(j).paid)); if (amt > paid) throw new Oops(`They have paid ${m(paid / 100)}, so you cannot give back more than that.`);
      await refundDue(tx, b.id, amt, undefined, true);
      const t = `I am giving you ${m(amt / 100)} back.`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: `give:${b.id}:${Date.now()}`, subject: `${m(amt / 100)} is coming back to you`, text: t, path: '/bookings/' + b.id });
    });
    await sendRefunds();
    return { toast: 'Card money goes back by itself. Send the rest, then mark it here.' };
  },
  /** Stop a meal prep plan part way. The weeks already cooked are paid for; the rest goes back. */
  async endplan(c, a) {
    const id = cook(c); let back = 0;
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (b.service !== 'prep' || b.status !== 'booked') throw new Oops('Only a booked meal prep plan can end early.');
      const [p] = await tx`select visits from booking_private where booking_id = ${b.id}`, all = dates(b), done = all.filter((d: string) => d < today() || (d === today() && p.visits.includes(d)));
      if (!done.length) throw new Oops('No visit has happened yet. Decline the booking instead, and everything goes back.'); if (done.length === all.length) throw new Oops('Every visit has happened. Mark it as served.');
      if (cents(a.weeks) !== done.length * 100) throw new Oops('The number of visits changed. Look again before you end the plan.', 409);
      await tx`update bookings set weeks = ${done.length} where id = ${b.id}`; await tx`delete from chef_dates where booking_id = ${b.id} and date > ${done.at(-1)!}`;
      await step(tx, b.id, 'done'); await patchPriv(tx, b.id, { visits: done });
      back = await giveBack(tx, id, b.id); const c0 = (await see(tx, id, b.id))(j => calc(j));
      const t = `The plan ends after ${done.length} visit${done.length > 1 ? 's' : ''}. The total is now ${m(c0.total)}.${back ? ` ${m(back / 100)} goes back to you.` : c0.due > .009 ? ` ${m(c0.due)} is left to pay.` : ''}`; await say(tx, b.id, 'chef', t);
      await tellClient(tx, b, { key: 'endplan:' + b.id, subject: 'Your meal prep plan has ended', text: t, path: '/bookings/' + b.id });
    });
    await closeSessions(a.id); await sendRefunds();
    return { toast: back ? `Plan ended. ${m(back / 100)} goes back.` : 'Plan ended' };
  },
  async paylink(c, a) { const id = cook(c), u = https(a.link); await change(async tx => { await lock(tx, a.id, { chef: id }); await tx`update bookings set pay_link = ${u} where id = ${a.id}`; }); return { toast: 'Link saved' }; },
  async refunded(c, a) {
    const id = cook(c);
    await change(async tx => { const b = await lock(tx, a.id, { chef: id }); const rs = await tx`update payments set status = 'received', settled_at = now() where booking_id = ${b.id} and kind = 'refund' and status = 'pending' and stripe_intent is null returning id, cents`; if (!rs.length) throw new Oops('There is no refund to mark.'); const t = `I sent your ${m(rs.reduce((x, r) => x + r.cents, 0) / 100)} back.`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: 'refunded:' + rs[0].id, subject: 'Your refund was sent', text: t, path: '/bookings/' + b.id }); });
    return { toast: 'Marked as refunded' };
  },
  async done(c, a) {
    const id = cook(c);
    await change(async tx => { const b = await lock(tx, a.id, { chef: id }); if (b.status !== 'booked') throw new Oops('This one is not booked.'); const ds = dates(b); if (ds.at(-1)! > today()) throw new Oops(b.service === 'prep' ? `The last visit is ${fd(ds.at(-1))}. Mark it served after that.` : `This is ${b.service === 'order' ? 'for' : 'on'} ${fd(b.date)}. Mark it done after that.`); await step(tx, b.id, 'done'); if (b.service === 'prep') await patchPriv(tx, b.id, { visits: ds }); });
    return { toast: 'Marked as done. Add your receipts next.' };
  },
  async hrs(c, a) { const id = cook(c); await change(async tx => { await lock(tx, a.id, { chef: id }); await patchPriv(tx, a.id, { hours: num(a.hours, 0, 2000, 'Hours') || null, miles: num(a.miles, 0, 1000, 'Miles') || null }); }); return { toast: 'Saved' }; },
  async true(c, a) {
    const id = cook(c); let t = 0;
    await change(async tx => {
      const b = await lock(tx, a.id, { chef: id }); if (!['booked', 'done'].includes(b.status) || b.quote?.gmode !== 'cost') throw new Oops('Groceries are part of the price on this booking.');
      const rs = await tx`select parts from receipts where chef_id = ${id} and cat = 'Groceries' and deleted_at is null`; t = rs.flatMap(r => r.parts).filter((p: any) => p.jobId === b.id).reduce((x: number, p: any) => x + p.cents, 0); if (!t) throw new Oops('Add the grocery receipts first.');
      await tx`update bookings set trued_cents = ${t} where id = ${b.id}`; const total = (await see(tx, id, b.id))(j => calc(j)), over = await giveBack(tx, id, b.id);
      const w = `Groceries came to ${m(t / 100)}, so your total is now ${m(total.total)}. ${total.due > 0 ? `${m(total.due)} is left to pay.` : over ? `${m(over / 100)} goes back to you.` : 'Nothing is left to pay.'}`; await say(tx, b.id, 'chef', w); await tellClient(tx, b, { key: `true:${b.id}:${Date.now()}`, subject: 'Your groceries are settled', text: w, path: '/bookings/' + b.id });
    });
    await closeSessions(a.id); await sendRefunds();
    return { toast: `Groceries set to ${m(t / 100)}` };
  },

  /* chef: shopping and cooking */
  async label(c, a) { const id = cook(c), k = key(a.k), st = pick(a.state, ['ok', 'bad'], ''); if (!st) throw new Oops('Pick safe or not safe.'); const all_ = [...new Set([a.id, ...trip(a)])].sort(); await change(async tx => { for (const x of all_) await lock(tx, x, { chef: id }); await thisWeek(tx, a.id, a.wks?.[a.id]); await tx`update booking_private set labels = labels || ${tx.json({ [k]: st })}, checks = checks || ${tx.json({ ['g_' + k]: st === 'ok' })} where booking_id = ${a.id}`; if (st === 'ok') await tickAll(tx, id, all_.filter(x => x !== a.id), 'g_' + k, true, a.wks, true); }); return { toast: st === 'ok' ? 'Label checked' : 'Marked unsafe. Pick a swap before you cook.' }; },
  async check(c, a) { const id = cook(c), k = str(a.k, 80); if (!/^(g_[a-z0-9_]+|r_(shop|prep|drive|cook|serve|clean)\d)$/.test(k)) return; await change(tx => tickAll(tx, id, trip(a), k, a.on === true, a.wks)); },
  async visit(c, a) { const id = cook(c), d = day(a.date); await change(async tx => { const b = await lock(tx, a.id, { chef: id }); if (!dates(b).includes(d)) return; const [p] = await tx`select visits from booking_private where booking_id = ${b.id}`, s = new Set(p.visits); a.on ? s.add(d) : s.delete(d); await patchPriv(tx, b.id, { visits: [...s].sort() }); }); },
  async resetg(c, a) { const id = cook(c); await change(async tx => { await lock(tx, a.id, { chef: id }); await patchPriv(tx, a.id, { checks: tx.json({}), labels: tx.json({}) }); }); return { toast: 'Fresh list for the new week' }; },
  async receipt(c, a) {
    const id = cook(c), store = str(a.store, 120), total = money(a.total, 'The total'); if (!store) throw new Oops('Where was it from?'); if (!total) throw new Oops('Enter the total.');
    const parts = (Array.isArray(a.parts) ? a.parts.slice(0, 60) : []).filter((p: any) => isId(p?.jobId)).map((p: any) => ({ jobId: p.jobId, cents: money(p.amt, 'The split') })).filter((p: any) => p.cents > 0);
    if (!parts.length && isId(a.jobId)) parts.push({ jobId: a.jobId, cents: total });
    if (parts.reduce((x: number, p: any) => x + p.cents, 0) > total) throw new Oops('The split adds up to more than the total.');
    await change(async tx => { if (parts.length) { const own = await tx`select id from bookings where chef_id = ${id} and id in ${tx(parts.map((p: any) => p.jobId))}`; if (own.length !== new Set(parts.map((p: any) => p.jobId)).size) throw new Oops('One of those jobs is not yours.'); } await tx`insert into receipts (chef_id, store, cat, total_cents, date, parts, photo) values (${id}, ${store}, ${pick(a.cat, CATS, 'Other')}, ${total}, ${day(a.date)}, ${tx.json(parts)}, ${photo(a.photo, id)})`; });
    return { go: isId(a.jobId) ? `/kitchen/jobs/${a.jobId}?tab=profit` : '/kitchen/money', toast: 'Receipt saved' };
  },
  async bin(c, a) {
    const id = cook(c), t = pick(a.what, ['receipts', 'menus', 'recipes'], ''); if (!t || !isId(a.id)) throw new Oops('That is not here any more.', 404);
    if (t === 'recipes' && !a.back) { const [on] = await sql()`select b.client_name, b.date from bookings b join booking_private p on p.booking_id = b.id join menus m on m.id in (b.menu_id, nullif(p.draft->>'menuId', '')::uuid) or m.id::text in (select l->>'id' from jsonb_array_elements(b.items || coalesce(b.quote->'items', '[]') || coalesce(p.draft->'quote'->'items', '[]')) l) where b.chef_id = ${id} and b.status in ${sql()(LIVE)} and ${a.id}::uuid = any (m.recipe_ids) order by b.date limit 1`; if (on) throw new Oops(`This is on the menu for ${on.client_name} on ${fd(on.date)}. Their grocery list and allergy checks need it, so change that first.`); }
    await sql()`update ${sql()(t)} set deleted_at = ${a.back ? null : new Date()} where id = ${a.id} and chef_id = ${id}`; if (t === 'recipes') await change(tx => refreshMenus(tx, id, a.id));
    const nm = ({ receipts: 'Receipt', menus: 'Menu', recipes: 'Recipe' } as any)[t];
    return a.back ? { toast: nm + ' restored' } : { toast: nm + ' deleted', undo: ['bin', { what: t, id: a.id, back: true }], ...(t === 'receipts' ? {} : { go: t === 'recipes' ? '/kitchen/menus?tab=recipes' : '/kitchen/menus' }) };
  },
  async menu(c, a) {
    const id = cook(c), name = str(a.name, 80); if (!name) throw new Oops('Give it a name.'); const service = pick(a.service, KINDS, 'dinner'), order = service === 'order';
    const sizes = order ? (Array.isArray(a.sizes) ? a.sizes.slice(0, 12) : []).map((z: any) => ({ n: str(z?.n, 60), p: money(z?.p, 'A size price', 20000), x: num(z?.x, 0, 100, 'The recipe amount') || 1, k: money(z?.k, 'Packaging', 10000), m: r2(num(z?.m, 0, 6000, 'Minutes')) })).filter((z: any) => z.n) : []; if (sizes.some((z: any) => !z.p)) throw new Oops('Set a price for every size.');
    const price = sizes.length ? Math.min(...sizes.map((z: any) => z.p)) : money(a.price, 'The price', 20000); if (!price) throw new Oops('Set a price.');
    const flavors = order ? [...new Set((Array.isArray(a.flavors) ? a.flavors : []).map((f: any) => str(f, 60)).filter(Boolean))].slice(0, 30) as string[] : [];
    await change(async tx => {
      const ids = (Array.isArray(a.recipeIds) ? a.recipeIds : []).filter(isId).slice(0, 30), own = ids.length ? await tx`select id from recipes where chef_id = ${id} and deleted_at is null and id in ${tx(ids)}` : [], keep = ids.filter((x: string) => own.some(o => o.id === x));
      const row: any = { name, descr: str(a.desc, 400), service, unit: order ? pick(a.unit, UNITS, 'each') : '', sizes: tx.json(sizes.map(({ k, m, ...z }: any) => z)), flavors, min_qty: order ? whole(a.minQty || 1, 1, 500, 'The smallest order') : 1, price_cents: price, recipe_ids: keep, img: str(a.img, 20).replace(/[^a-z]/g, ''), photo: photo(a.photo, id), hidden: a.hidden === true };
      if (a.id === 'new') { const [r] = await tx`insert into menus ${tx({ ...row, chef_id: id })} returning id`; a.id = r.id; } else plus((await tx`update menus set ${tx(row)} where id = ${isId(a.id) ? a.id : null} and chef_id = ${id} returning id`)[0]);
      await refreshMenus(tx, id, undefined, a.id);
      if (a.cost) {
        const time = (x: any, what: string) => (order ? r2(num(x, 0, 6000, 'Minutes')) : r2(num(n(x) / 60, 0, 100, what) * 60)), w = order ? 0 : time(a.cost.w, 'Hours in a kitchen you pay for'), m = sizes.length ? 0 : time(a.cost.m, 'Your hours'); if (m && w > m) throw new Oops('Time in a kitchen you pay for cannot be more than your own time.');
        const k = { usual: order ? 0 : whole(a.cost.g, 0, 5000, 'The usual number'), other_cents: order ? 0 : money(a.cost.o, 'Rentals and other costs'), kitchen_mins: w, wait_mins: order ? r2(num(a.cost.t, 0, 4320, 'Baking and cooling minutes')) : 0, each_mins: order || a.cost.e == null || a.cost.e === '' ? null : r2(num(a.cost.e, 0, 600, 'Minutes for each one more')), pack_cents: sizes.length ? 0 : money(a.cost.k, 'Packaging', 10000), mins: m, sizes: tx.json(sizes.map((z: any) => ({ n: z.n, k: z.k, m: z.m }))) };
        await tx`insert into menu_costs ${tx({ ...k, menu_id: a.id, chef_id: id } as any)} on conflict (menu_id) do update set ${tx(k as any)}`;
        await tx`update chef_private set target_cents = ${money(a.cost.pay, 'Your pay an hour', 10000)}, run_cents = ${money(a.cost.run, 'Running costs an hour', 10000)} where chef_id = ${id}`;
      }
    });
    return { go: '/kitchen/menus', toast: order ? 'Item saved' : 'Menu saved' };
  },
  async recipe(c, a) {
    const id = cook(c), row = recipeForm(a);
    await change(async tx => {
      if (a.id === 'new') await tx`insert into recipes ${tx({ ...row, ing: tx.json(row.ing), chef_id: id } as any)}`;
      else { plus((await tx`update recipes set ${tx({ ...row, ing: tx.json(row.ing) } as any)} where id = ${isId(a.id) ? a.id : null} and chef_id = ${id} returning id`)[0]); await refreshMenus(tx, id, a.id); }
    });
    return { go: '/kitchen/menus?tab=recipes', toast: 'Recipe saved' };
  },
  async aisave(c, a) {
    const id = cook(c), x = readMenu(a.menu, pick(a.menu?.service, KINDS, 'dinner'), num(a.menu?.dishes?.[0]?.serves, 1, 500, 'Portions')), price = money(a.price, 'The price', 10000); if (!price) throw new Oops('Set a price.');
    let mid = '';
    await change(async tx => {
      const ids: string[] = []; for (const r of x.dishes) { const [k] = await tx`insert into recipes ${tx({ chef_id: id, name: r.name, course: r.course, serves: r.serves, steps: r.steps, allergens: detect(r), ing: tx.json(M.ingIn(r.ing)) } as any)} returning id`; ids.push(k.id); }
      const [mn] = await tx`insert into menus ${tx({ chef_id: id, name: x.name, descr: x.desc, service: x.service, unit: x.service === 'order' ? 'each' : '', price_cents: price, recipe_ids: ids } as any)} returning id`; mid = mn.id; await refreshMenus(tx, id, undefined, mid);
    });
    if (isId(a.jobId)) { await ACTIONS.menufor(c, { id: a.jobId, menuId: mid }); return { go: `/kitchen/jobs/${a.jobId}?tab=quote`, toast: 'Menu saved' }; }
    return { go: '/kitchen/menus/' + mid, toast: 'Menu saved' };
  },
  async aicheck(c, a) { const id = cook(c), k = await checkLabels(id, a.id); return { toast: k ? `Claude added ${k} label${k > 1 ? 's' : ''} to read` : 'Claude found nothing extra. Read the labels anyway.' }; },

  /* chef: profile */
  async chef(c, a) {
    const u = me(c), name = str(a.name, 80); if (!name) throw new Oops('Add a name.'); const services = some(a.services, KINDS); if (!services.length) throw new Oops('Choose at least one thing you offer.');
    const phone = str(a.phone, 30), sms = a.smsOk === true; if (sms && !e164(phone)) throw new Oops('Add a mobile number to get texts.');
    const row: any = { trade: pick(a.trade, Object.keys(TRADE), 'chef'), name, tag: str(a.tag, 140), areas: str(a.areas, 200), bio: str(a.bio, 2000), cuisines: some(a.cuisines, CUIS), services, color: pick(a.color, ['beet', 'leaf', 'ember', 'slate'], 'beet'), from_cents: money(a.from, 'The dinner price'), min_cents: money(a.min, 'The dinner minimum'), prep_from_cents: money(a.prepFrom, 'The meal price'), prep_min_cents: money(a.prepMin, 'The weekly minimum'), travel_cents: money(a.travel, 'The travel fee'), rush_fee_cents: money(a.rushFee, 'The short notice fee'), rush_hours: whole(a.rushHours, 0, 720, 'Short notice hours'), deposit_pct: whole(a.depositPct, 0, 100, 'The deposit'), balance_days: whole(a.balanceDays, 0, 60, 'Balance days'), cancel_days: whole(a.cancelDays, 0, 90, 'The refund cut-off'), blocked: [...new Set((Array.isArray(a.blocked) ? a.blocked : []).filter(isDate))].slice(0, 400).sort() };
    if (services.includes('order')) {
      Object.assign(row, { order_min_cents: money(a.orderMin, 'The smallest order'), delivery_cents: money(a.delivery, 'The delivery fee'), pickup: a.pickup !== false, delivers: a.delivers === true, lead_days: whole(a.leadDays ?? 3, 0, 180, 'Days of notice'), orders_a_day: whole(a.ordersADay ?? 5, 1, 200, 'Orders a day'), open_days: Array.isArray(a.openDays) ? [0, 1, 2, 3, 4, 5, 6].filter(x => a.openDays.includes(x)) : [0, 1, 2, 3, 4, 5, 6], open_from: a.openFrom ? time(a.openFrom) : '09:00', open_to: a.openTo ? time(a.openTo) : '18:00', instant: a.instant !== false, area: pick(a.area, Object.keys(TAX), 'atlF'), kitchen: pick(a.kitchen, ['home', 'licensed'], ''), home_id: str(a.homeId, 160), home_phone: str(a.homePhone, 30) });
      if (!row.pickup && !row.delivers) throw new Oops('Choose pickup, delivery or both.'); if (!row.open_days.length) throw new Oops('Choose at least one day you take orders.'); if (row.open_to <= row.open_from) throw new Oops('The closing time has to be after the opening time.');
    }
    if (services.includes('event')) Object.assign(row, { event_from_cents: money(a.eventFrom, 'The catering price'), event_min_cents: money(a.eventMin, 'The catering minimum') });
    if (services.includes('class')) Object.assign(row, { class_from_cents: money(a.classFrom, 'The class price'), class_min_cents: money(a.classMin, 'The class minimum') });
    const priv: any = { target_cents: money(a.target, 'Your goal'), mile_cents: money(a.mileCost, 'Your cost a mile', 10), mins: Object.fromEntries([...Object.keys(RUNN), 'o_shop', 'o_cook', 'o_serve', 'o_drive', 'o_clean'].filter(k => a.mins?.[k] !== undefined).map(k => [k, whole(a.mins[k], 0, 1440, 'Minutes')])), ...(a.run === undefined ? {} : { run_cents: money(a.run, 'Running costs an hour', 10000) }), ...(services.includes('order') ? { pickup_at: str(a.pickupAt, 300) } : {}), phone, sms_ok: sms }, pay = { pay: str(a.pay, 300), pay_link: https(a.payLink) };
    const fresh = !c.chefId; let more = '';
    await change(async tx => {
      let id = c.chefId;
      if (!id) {
        const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'chef', first_ = base.split('-')[0];
        for (const s of [first_, base, ...Array.from({ length: 6 }, () => `${base}-${Math.random().toString(36).slice(2, 6)}`)]) { if (s.length < 2 || TAKEN.has(s)) continue; const [r] = await tx`insert into chefs ${tx({ ...row, user_id: u.id, slug: s, art: 1 })} on conflict (slug) do nothing returning id`; if (r) { id = r.id; break; } }
        if (!id) throw new Oops('Try a slightly different name.');
        await tx`insert into chef_private (chef_id) values (${id})`; await tx`insert into chef_pay (chef_id) values (${id})`;
        await tellOwner(tx, { key: 'chef:' + id, subject: `${name} wants to cook on Ladle`, text: `${name} (${u.email}) set up a kitchen. Look at their page, then approve it.`, path: '/owner' });
      } else await tx`update chefs set ${tx({ ...row, photo: photo(a.photo, id) })} where id = ${id}`;
      await tx`update chef_private set ${tx({ ...priv, mins: tx.json(priv.mins) })} where chef_id = ${id}`; await tx`update chef_pay set ${tx(pay)} where chef_id = ${id}`;
      // Orders already booked for pickup move with the address.
      if (priv.pickup_at && !fresh) for (const b of await tx`update bookings set address = ${priv.pickup_at} where chef_id = ${id} and service = 'order' and how = 'pickup' and status = 'booked' and date >= ${today()} and address <> ${priv.pickup_at} returning id, client_id, date`) {
        const t = `Pick up your order on ${fd(b.date)} at ${priv.pickup_at}.`; await say(tx, b.id, 'chef', t); await tellClient(tx, b, { key: `pickup:${b.id}:${Date.now()}`, subject: `Where to pick up your order`, text: t, path: '/bookings/' + b.id });
      }
      more = await texts(tx, u.id, phone, sms);
    });
    return { go: '/kitchen', toast: (fresh ? 'Your kitchen is ready.' : 'Saved.') + more };
  },
  async hide(c, a) { const id = cook(c); await sql()`update chefs set hidden = ${a.on === true} where id = ${id}`; return { toast: a.on ? 'Nobody new can book you now' : 'You are taking bookings again' }; },
  async connect(c) { const id = cook(c); if (!have.stripe()) throw new Oops('Card payments are not set up on this site yet.'); return { url: await connect(id, c.user!.email) }; },

  /* owner */
  async openchef(c, a) {
    boss(c); if (!isId(a.id)) throw new Oops('That is not here any more.');
    await change(async tx => { const [r] = await tx`update chefs set approved = ${a.on === true} where id = ${a.id} returning id, slug`; plus(r); if (a.on) await tellChef(tx, r.id, { key: 'open:' + r.id, subject: 'Your kitchen is open', text: 'Clients can now find and book you on Ladle.', path: '/chefs/' + r.slug }); });
    return { toast: a.on ? 'Approved. Their page is live.' : 'Their page is off' };
  },
  /** Anyone can say something is wrong, signed in or not. */
  async report(c, a) {
    const text = str(a.text, 3000), email = c.user?.email || str(a.email, 254).toLowerCase(); if (text.length < 5) throw new Oops('Say what went wrong.'); if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Oops('Check your email address.');
    const page = /^\/[\w\-/]{0,200}$/.test(String(a.page)) ? String(a.page) : '', who = c.user ? 'user:' + c.user.id : 'ip:' + c.ip;
    await tried(sql(), [['report:' + who, 6, 60], c.user ? ['report:in', 200, 60] : ['report:out', 60, 60]], 'That is a lot of reports. Try again in an hour.');
    await change(async tx => {
      const [r] = await tx`insert into reports (user_id, email, page, device, body) values (${c.user?.id || null}, ${email}, ${page}, ${str(a.device, 300)}, ${text}) returning id`;
      const left = await room(tx, 'report'); if (left) await tellOwner(tx, { key: 'report:' + r.id, subject: 'Someone reported a problem', text: `From: ${email || 'no email given'}${c.chefId ? ', a cook' : ''}\nPage: ${page || 'not known'}\n\n${text}${left === 'last' ? '\n\nThat is the last report we email today. The rest are on the owner page.' : ''}`, path: '/owner' });
    });
    return { toast: 'Sent. Thank you.' };
  },
  async sorted(c, a) { boss(c); if (a.what === 'report') { if (/^\d{1,15}$/.test(String(a.id))) await sql()`update reports set sorted = true where id = ${String(a.id)}`; } else await sql()`update problems set sorted = true where key = ${str(a.id, 40)}`; return { toast: 'Marked as sorted' }; },
  async delreview(c, a) { boss(c); if (isId(a.id)) await sql()`update reviews set removed = true where booking_id = ${a.id}`; return { toast: 'Review taken down' }; },
  async domain(c, a) {
    boss(c); if (!isId(a.id)) throw new Oops('That is not here any more.'); const slug = str(a.slug, 40).toLowerCase(), dom = str(a.domain, 200).toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    if (!/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/.test(slug) || TAKEN.has(slug)) throw new Oops('Use letters, numbers and dashes for the address.'); if (dom && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(dom)) throw new Oops('That does not look like a web address.');
    try { await sql()`update chefs set slug = ${slug}, domain = ${dom || null} where id = ${a.id}`; } catch (e: any) { if (e.code === '23505') throw new Oops('Another chef already uses that address.'); throw e; }
    return { toast: 'Address saved' };
  },
  async saverates(c, a) {
    boss(c); const from = day(a.from, 'dates'), to = day(a.to, 'dates'); if (to < from) throw new Oops('Check the dates.');
    await change(async tx => {
      const [{ end: last }] = await tx`select max(to_date) as end from tax_rates`; if (from !== addD(last, 1)) throw new Oops(`Start from ${fd(addD(last, 1))} so no days are missed or changed.`);
      for (const k of Object.keys(TAX)) { const r = Number(a.rates?.[k]); if (!(r >= 4 && r <= 10)) throw new Oops(`${(TAX as any)[k][0]} looks wrong. Georgia totals run from 4% to about 9%.`); await tx`insert into tax_rates (area, from_date, to_date, rate) values (${k}, ${from}, ${to}, ${r})`; }
    });
    return { toast: 'Rates saved' };
  },
  async droprates(c) {
    boss(c);
    await change(async tx => { const [{ from }] = await tx`select max(from_date) as from from tax_rates`; if (from <= today()) throw new Oops('The rates in use now cannot be removed.'); if (from <= '2027-01-01') throw new Oops('These came with the app and stay.'); await tx`delete from tax_rates where from_date = ${from}`; });
    return { toast: 'Last period removed' };
  },
};
const TAKEN = new Set(['www', 'api', 'app', 'admin', 'owner', 'kitchen', 'mail', 'email', 'help', 'support', 'chefs', 'book', 'bookings', 'messages', 'account', 'signin', 'auth', 'static', 'status', 'blog', 'ladle', 'img', 'pay', 'send']);

/** A total the app sent by itself was never seen by the maker, so it is only good while a new order for that day would still be. */
async function still(tx: Tx, b: any, paying = false) {
  if (!b.quote?.auto || (paying && b.status !== 'approved')) return;
  const [c] = await tx`select name, approved, hidden, lead_days, blocked, open_days, rush_fee_cents, rush_hours, services, pickup, delivers, open_from, open_to from chefs where id = ${b.chef_id}`, left = gap(b.date), at = String(b.time).slice(0, 5);
  const ids = [...new Set(b.quote.items.map((l: any) => l.id))] as string[], [{ on }] = await tx`select count(*)::int as on from menus where chef_id = ${b.chef_id} and not hidden and deleted_at is null and id in ${tx(ids)}`, [visit] = paying ? [] : await tx`select 1 from chef_dates where chef_id = ${b.chef_id} and date = ${b.date}`;
  const sells = c.services.includes('order') && (b.how === 'delivery' ? c.delivers : c.pickup) && at >= c.open_from.slice(0, 5) && at <= c.open_to.slice(0, 5) && on === ids.length && !visit;
  if (sells && c.approved && !c.hidden && left >= c.lead_days && !c.blocked?.includes(b.date) && c.open_days.includes(pd(b.date).getDay()) && !(left <= 0 && at <= now().slice(11, 16)) && !(left * 24 < c.rush_hours && c.rush_fee_cents > (b.quote.rush || 0))) return;
  throw new Oops(paying ? `${c.name} needs to check this date again. Send a message before you pay.` : `${c.name} needs to check this date again. Ask for a change below and they will send a new total.`);
}
/** What a client may pay right now, and how much. The browser never sets a deposit or balance. */
function owed(b: any, kind: string, c: any, amount: any) {
  if (kind === 'tip') { if (b.status !== 'done') throw new Oops('Tips open once it is done.'); const x = money(amount, 'The tip', 10000); if (x < 100) throw new Oops('The smallest tip is $1.'); return x; }
  if (kind === 'deposit' ? b.status !== 'approved' : !['booked', 'done'].includes(b.status)) throw new Oops('There is nothing to pay on this right now.');
  const x = kind === 'deposit' ? cents(c.dep) - cents(c.held) : cents(c.due); if (x < 50) throw new Oops('There is nothing left to pay.'); return x;
}
/** Save the chef's quote form as a draft only they can see. */
async function keepDraft(tx: Tx, b: any, a: Args) {
  const look = await see(tx, b.chef_id, b.id);
  const d: any = look(j => { const w: any = wip(j); const food = pick(a.food, ['chef', 'host'], w.food); return { menuId: w.menuId || '', food, quote: { ...quoteForm(a.q || {}, thaw(quote(w))), ...(food === 'host' ? { gmode: 'in' } : {}) } }; });
  // A swap note or a tick covers only what it was written for. Anything added since has to be looked at again.
  const ok = look(j => { const k = riskKeys(risks({ ...wip(j), ...d })), was = passed(j), names = (x: any, all: string[]) => Array.isArray(x) ? x.slice(0, 200).map(y => str(y, 2000)) : all;
    const alFor = a.alOk === undefined ? was.clash : names(a.alFor, k.clash), blindFor = a.blindOk === undefined ? was.blind : a.blindOk === true ? names(a.blindFor, k.blind) : [];
    return { alFor, blindFor, alOk: k.clash.every((y: string) => alFor.includes(y)) ? a.alOk === undefined ? j.draft?.alOk ?? j.alOk ?? '' : str(a.alOk, 500) : '', blindOk: k.blind.every((y: string) => blindFor.includes(y)) }; });
  Object.assign(d, ok);
  await draftSave(tx, b.id, d); if (a.miles !== undefined && a.miles !== '') await patchPriv(tx, b.id, { miles: num(a.miles, 0, 1000, 'Miles') });
}
/** Public menus carry a copy of each dish's name and allergens. Refresh it when a recipe changes. */
async function refreshMenus(tx: Tx, chefId: string, recipe?: string, menu?: string) {
  const ms = await tx`select id, recipe_ids from menus where chef_id = ${chefId} and ${menu ? tx`id = ${menu}` : tx`${recipe!} = any (recipe_ids)`}`; if (!ms.length) return;
  const rs = Object.fromEntries((await tx`select * from recipes where chef_id = ${chefId} and deleted_at is null`).map(r => [r.id, M.recipeOut(r)]));
  for (const x of ms) if (x.recipe_ids.length) await tx`update menus set dishes = ${tx.json(x.recipe_ids.filter((i: string) => rs[i]).map((i: string) => ({ name: rs[i].name, course: rs[i].course, allergens: detect(rs[i]) })))} where id = ${x.id}`;
}
function recipeForm(a: Args) {
  const name = str(a.name, 120); if (!name) throw new Oops('Name the recipe.');
  const ing = (Array.isArray(a.ing) ? a.ing.slice(0, 80) : []).map((i: any) => {
    const x: any = { q: num(amt(i?.q), 0, 100000, 'An amount'), u: str(i?.u, 20), n: str(i?.n, 80), a: pick(i?.a, AISLES, 'Other') }, pc = money(i?.pc, 'A package price', 10000), pq = num(amt(i?.pq), 0, 100000, 'A package size');
    const p = pc ? { pc, pq, pu: str(i?.pu, 20) } : {}, k = pc ? useCost({ ...x, ...p, pc: pc / 100 }) : null; return { ...x, ...p, c: money(k?.c ?? i?.c, 'A cost') };
  }).filter((i: any) => i.n); if (!ing.length) throw new Oops('Add at least one ingredient.');
  return { name, course: pick(a.course, COURSES, 'Main'), serves: num(a.serves, 0, 1000, 'Serves') || 1, allergens: some(a.allergens, AL), ing, steps: str(a.steps, 5000) };
}

export async function act(c: Ctx, name: string, args: Args): Promise<Out> {
  const fn = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null; if (!fn) throw new Oops('Unknown action.', 404);
  const out = await fn(c, args || {}); await flushSoon(); return out;
}
