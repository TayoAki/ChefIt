/** The rules every booking follows. Each function runs inside one change, with the booking row locked. */
import type { Tx } from './db';
import { Oops } from './env';
import * as D from './data';
import { withState, job } from '../core/state.js';
import { calc, cutoff, dates, owedBack } from '../core/maths.js';
import { cents, m, today, fd } from '../core/util.js';
import { tellChef, tellClient } from './notify';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isId = (s: any) => typeof s === 'string' && ID.test(s);
const missing = () => new Oops('That is not here any more.', 404);

/** Lock a booking and check that this person is its client or its chef. */
export async function lock(tx: Tx, id: string, who: { client?: string; chef?: string | null }) {
  if (!isId(id)) throw missing();
  const [b] = await tx`select * from bookings where id = ${id} and ${who.client ? tx`client_id = ${who.client}` : tx`chef_id = ${who.chef || null}`} for update`;
  if (!b) throw missing();
  return b;
}
/** Everything needed to price one booking, then a synchronous look at it. */
export async function see(tx: Tx, chefId: string, id: string | string[]) {
  const d: any = await D.kitchen(tx, chefId, id), tax = await D.tax(tx);
  return <T>(fn: (j: any) => T, more: any = {}): T => withState({ d: more.d ? { ...d, ...more.d } : d, tax, me: chefId }, () => fn(job([id].flat()[0])));
}
export const say = (tx: Tx, id: string, by: 'client' | 'chef', body: string) => tx`insert into messages (booking_id, by, body) values (${id}, ${by}, ${body.slice(0, 4000)})`;

/** Hold the days this booking needs. The database refuses a day another booking already has. */
export async function hold(tx: Tx, b: any) {
  if (b.service === 'order') {
    // An order shares its day. The database counts them and refuses one too many.
    const [had] = await tx`select date from order_days where booking_id = ${b.id}`; if (had?.date === b.date) return;
    await tx`delete from order_days where booking_id = ${b.id}`; await tx`insert into order_days (booking_id, chef_id, date) values (${b.id}, ${b.chef_id}, ${b.date})`; return;
  }
  await tx`delete from chef_dates where booking_id = ${b.id}`;
  for (const date of dates(b)) await tx`insert into chef_dates (chef_id, date, booking_id) values (${b.chef_id}, ${date}, ${b.id})`;
}
export const free = async (tx: Tx, id: string) => { await tx`delete from chef_dates where booking_id = ${id}`; await tx`delete from order_days where booking_id = ${id}`; };
export const step = (tx: Tx, id: string, status: string) => tx`update bookings set status = ${status} where id = ${id}`;

/** Move Approved to Booked once the deposit is in. */
export async function settle(tx: Tx, chefId: string, id: string) {
  const look = await see(tx, chefId, id), r = look(j => ({ status: j.status, c: calc(j), j }));
  if (r.status !== 'approved' || cents(r.c.held) < cents(r.c.dep)) return false;
  await step(tx, id, 'booked');
  const day = fd(r.j.date, { weekday: 'long', month: 'long', day: 'numeric' }), [b] = await tx`select client_id, client_name, service, how from bookings where id = ${id}`, [c] = await tx`select c.name, p.pickup_at from chefs c join chef_private p on p.chef_id = c.id where c.id = ${chefId}`, [a] = await tx`select id from agreements where booking_id = ${id} and not void`;
  // The pickup address is somebody's home, so it goes out only now.
  const at = b.service === 'order' && b.how === 'pickup' ? c.pickup_at : ''; if (at) await tx`update bookings set address = ${at} where id = ${id}`;
  await tellClient(tx, b, { key: `booked:${a?.id || id}`, subject: b.service === 'order' ? 'Your order is confirmed' : 'You are booked', text: b.service === 'order' ? `${c.name} has your payment and will have your order ready on ${day}.${at ? ` Pick it up at ${at}.` : ''}` : `${c.name} has your deposit. ${day} is yours.`, path: '/bookings/' + id });
  await tellChef(tx, chefId, { key: `booked:chef:${a?.id || id}`, subject: `${b.client_name} is booked`, text: `${b.client_name}'s ${b.service === 'order' ? 'payment' : 'deposit'} is in. ${day} is booked.`, path: '/kitchen/jobs/' + id });
  return true;
}

/** Give back anything paid above the total. Returns the whole cents going back. */
export async function giveBack(tx: Tx, chefId: string, id: string, only?: { id: string; cents: number }) {
  const over = (await see(tx, chefId, id))(j => -cents(calc(j).due)), x = only ? Math.min(over, only.cents) : over;
  if (x <= 0) return 0;
  await refundDue(tx, id, x, only?.id); return x;
}

/** A payment has truly arrived: tell both sides, move the booking on, or send it back if the booking is over.
    was: the payment's state before, because money already on its way when a client cancels late still counts as their deposit. */
export async function landed(tx: Tx, bookingId: string, paymentId: string, was = 'pending') {
  const [b] = await tx`select b.*, c.name as chef_name from bookings b join chefs c on c.id = b.chef_id where b.id = ${bookingId}`, [p] = await tx`select * from payments where id = ${paymentId}`, amt = m(p.cents / 100);
  await tellClient(tx, b, { key: 'receipt:' + p.id, subject: `Payment received: ${amt}`, text: `${b.chef_name} received your ${p.kind} of ${amt}. Method: ${p.method}.`, path: '/bookings/' + b.id, sms: false });
  if (p.stripe_session) await tellChef(tx, b.chef_id, { key: 'paid:' + p.id, subject: `${b.client_name} paid ${amt}`, text: `${b.client_name} paid a ${p.kind} of ${amt}.`, path: '/kitchen/jobs/' + b.id });
  if (['cancelled', 'declined'].includes(b.status)) {
    const keep = was === 'pending' && b.cancelled_by === 'client' ? (await see(tx, b.chef_id, b.id))(j => { const c = calc(j); return j.signed && j.cancelled.at.slice(0, 10) > cutoff(j) ? Math.max(0, cents(c.dep) - (cents(c.paid) - p.cents)) : 0; }) : 0;
    if (p.cents > keep) await refundDue(tx, b.id, p.cents - keep, p.id);
    return;
  }
  await settle(tx, b.chef_id, b.id);
  // Paid twice, for example by card and by hand: the extra goes back.
  const extra = p.kind !== 'tip' && ['approved', 'booked', 'done'].includes(b.status) ? await giveBack(tx, b.chef_id, b.id, p as any) : 0;
  if (extra) {
    const t = `The bill was already covered, so ${m(extra / 100)} goes back.`; await say(tx, b.id, 'chef', t);
    await tellClient(tx, b, { key: 'over:' + p.id, subject: `${m(extra / 100)} is coming back to you`, text: t, path: '/bookings/' + b.id });
    await tellChef(tx, b.chef_id, { key: 'over:chef:' + p.id, subject: `${b.client_name} paid too much`, text: `${b.client_name} paid ${m(extra / 100)} more than the bill. ${p.stripe_intent ? 'It goes back to their card.' : 'Send it back the way they paid.'}`, path: '/kitchen/jobs/' + b.id + '?tab=profit' });
  }
}

/** Work out who gets what back. Card payments go back to the same card by themselves; the rest the chef sends by hand. */
export async function refundDue(tx: Tx, id: string, amount: number, only?: string, credit = false) {
  let left = amount;
  const paid = await tx`select p.*, (select coalesce(sum(cents), 0)::int from payments r where r.refund_of = p.id and r.status <> 'failed') as back from payments p where booking_id = ${id} and kind in ('deposit', 'balance') and status = 'received' ${only ? tx`and id = ${only}` : tx``} order by (stripe_intent is null), created_at desc`;
  for (const p of paid) {
    const x = Math.min(left, p.cents - p.back); if (x <= 0) continue; left -= x;
    await tx`insert into payments (booking_id, chef_id, kind, cents, method, status, refund_of, stripe_intent, stripe_account, credit) values (${id}, ${p.chef_id}, 'refund', ${x}, ${p.method}, 'pending', ${p.id}, ${p.stripe_intent}, ${p.stripe_account}, ${credit})`;
  }
}

/** End a live booking and give back what the signed terms say. */
export async function end(tx: Tx, b: any, by: 'client' | 'chef') {
  if (!['new', 'quoted', 'changes', 'approved', 'booked'].includes(b.status)) throw new Oops('This booking is already closed.');
  const look = await see(tx, b.chef_id, b.id), back = look(j => cents(owedBack(j, by)));
  if (by === 'client' && ['approved', 'booked'].includes(b.status) && b.date < today()) throw new Oops('The date has passed. Send a message instead.');
  if (by === 'chef' && b.status === 'booked' && b.date < today()) throw new Oops(b.service === 'prep' ? 'This plan has started. Open Money and end it early, so only the weeks you have not cooked go back.' : 'That date has passed. Mark it as done, or give money back under Money.');
  await tx`update bookings set status = ${by === 'client' ? 'cancelled' : 'declined'}, cancelled_by = ${by}, cancelled_at = now() where id = ${b.id}`;
  await free(tx, b.id);
  if (back > 0) await refundDue(tx, b.id, back);
  return back;
}
