/** The rules every booking follows. Each function runs inside one change, with the booking row locked. */
import type { Tx } from './db';
import { Oops } from './env';
import * as D from './data';
import { withState, job } from '../core/state.js';
import { calc, dates, owedBack } from '../core/maths.js';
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
export async function see(tx: Tx, chefId: string, id: string) {
  const d: any = await D.kitchen(tx, chefId, id), tax = await D.tax(tx);
  return <T>(fn: (j: any) => T, more: any = {}): T => withState({ d: more.d ? { ...d, ...more.d } : d, tax, me: chefId }, () => fn(job(id)));
}
export const say = (tx: Tx, id: string, by: 'client' | 'chef', body: string) => tx`insert into messages (booking_id, by, body) values (${id}, ${by}, ${body.slice(0, 4000)})`;

/** Hold the days this booking needs. The database refuses a day another booking already has. */
export async function hold(tx: Tx, b: any) {
  await tx`delete from chef_dates where booking_id = ${b.id}`;
  for (const date of dates(b)) await tx`insert into chef_dates (chef_id, date, booking_id) values (${b.chef_id}, ${date}, ${b.id})`;
}
export const free = (tx: Tx, id: string) => tx`delete from chef_dates where booking_id = ${id}`;
export const step = (tx: Tx, id: string, status: string) => tx`update bookings set status = ${status} where id = ${id}`;

/** Move Approved to Booked once the deposit is in. */
export async function settle(tx: Tx, chefId: string, id: string) {
  const look = await see(tx, chefId, id), r = look(j => ({ status: j.status, c: calc(j), j }));
  if (r.status !== 'approved' || cents(r.c.paid) < cents(r.c.dep)) return false;
  await step(tx, id, 'booked');
  const day = fd(r.j.date, { weekday: 'long', month: 'long', day: 'numeric' }), [b] = await tx`select client_id, client_name from bookings where id = ${id}`, [c] = await tx`select name from chefs where id = ${chefId}`, [a] = await tx`select id from agreements where booking_id = ${id} and not void`;
  await tellClient(tx, b, { key: `booked:${a?.id || id}`, subject: 'You are booked', text: `${c.name} has your deposit. ${day} is yours.`, path: '/bookings/' + id });
  await tellChef(tx, chefId, { key: `booked:chef:${a?.id || id}`, subject: `${b.client_name} is booked`, text: `${b.client_name}'s deposit is in. ${day} is booked.`, path: '/kitchen/jobs/' + id });
  return true;
}

/** A payment has truly arrived: tell both sides, move the booking on, or send it back if the booking is over. */
export async function landed(tx: Tx, bookingId: string, paymentId: string) {
  const [b] = await tx`select b.*, c.name as chef_name from bookings b join chefs c on c.id = b.chef_id where b.id = ${bookingId}`, [p] = await tx`select * from payments where id = ${paymentId}`, amt = m(p.cents / 100);
  await tellClient(tx, b, { key: 'receipt:' + p.id, subject: `Payment received: ${amt}`, text: `${b.chef_name} received your ${p.kind} of ${amt}. Method: ${p.method}.`, path: '/bookings/' + b.id, sms: false });
  if (p.stripe_session) await tellChef(tx, b.chef_id, { key: 'paid:' + p.id, subject: `${b.client_name} paid ${amt}`, text: `${b.client_name} paid a ${p.kind} of ${amt}.`, path: '/kitchen/jobs/' + b.id });
  if (['cancelled', 'declined'].includes(b.status)) return refundDue(tx, b.id, p.cents, p.id);
  await settle(tx, b.chef_id, b.id);
}

/** Work out who gets what back. Card payments go back to the same card by themselves; the rest the chef sends by hand. */
export async function refundDue(tx: Tx, id: string, amount: number, only?: string) {
  let left = amount;
  const paid = await tx`select p.*, (select coalesce(sum(cents), 0)::int from payments r where r.refund_of = p.id and r.status <> 'failed') as back from payments p where booking_id = ${id} and kind in ('deposit', 'balance') and status = 'received' ${only ? tx`and id = ${only}` : tx``} order by (stripe_intent is null), created_at desc`;
  for (const p of paid) {
    const x = Math.min(left, p.cents - p.back); if (x <= 0) continue; left -= x;
    await tx`insert into payments (booking_id, chef_id, kind, cents, method, status, refund_of, stripe_intent, stripe_account) values (${id}, ${p.chef_id}, 'refund', ${x}, ${p.method}, 'pending', ${p.id}, ${p.stripe_intent}, ${p.stripe_account})`;
  }
}

/** End a live booking and give back what the signed terms say. */
export async function end(tx: Tx, b: any, by: 'client' | 'chef') {
  if (!['new', 'quoted', 'changes', 'approved', 'booked'].includes(b.status)) throw new Oops('This booking is already closed.');
  const look = await see(tx, b.chef_id, b.id), back = look(j => cents(owedBack(j, by)));
  if (by === 'client' && ['approved', 'booked'].includes(b.status) && b.date < today()) throw new Oops('The date has passed. Message the chef instead.');
  await tx`update bookings set status = ${by === 'client' ? 'cancelled' : 'declined'}, cancelled_by = ${by}, cancelled_at = now() where id = ${b.id}`;
  await free(tx, b.id);
  if (back > 0) await refundDue(tx, b.id, back);
  return back;
}
