/** Card and bank payments. Money goes straight into the chef's own Stripe account (direct charges). */
import { broke } from './problems';
import Stripe from 'stripe';
import { sql, change } from './db';
import { env, need, origin, Oops } from './env';
import { tellChef, tellClient } from './notify';
import { landed } from './booking';
import { m } from '../core/util.js';

let one: Stripe;
export const stripe = () => (one ??= new Stripe(need('STRIPE_SECRET_KEY'), { maxNetworkRetries: 2, timeout: 15000, ...(env('STRIPE_API_HOST') ? { host: env('STRIPE_API_HOST'), port: Number(env('STRIPE_API_PORT')), protocol: 'http' as const } : {}) }));

/** Start or continue connecting a chef's account. Stripe collects its own fees and carries the losses, so Ladle pays no Connect fee. */
export async function connect(chefId: string, email: string) {
  const [x] = await sql()`select stripe_account, stripe_no from chef_private where chef_id = ${chefId}`;
  let account = x.stripe_account;
  if (!account) {
    const a = await stripe().accounts.create({ country: 'US', email, controller: { fees: { payer: 'account' }, losses: { payments: 'stripe' }, requirement_collection: 'stripe', stripe_dashboard: { type: 'full' } }, metadata: { chef_id: chefId } }, { idempotencyKey: `connect-${chefId}-${x.stripe_no}` });
    account = a.id;
    await sql()`update chef_private set stripe_account = ${account} where chef_id = ${chefId}`;
  }
  const l = await stripe().accountLinks.create({ account, type: 'account_onboarding', refresh_url: origin() + '/kitchen/profile?stripe=again', return_url: origin() + '/api/stripe/connected' });
  return l.url;
}
export async function syncAccount(account: string, a?: Stripe.Account) {
  a ||= await stripe().accounts.retrieve(account);
  const ready = !!(a.charges_enabled && a.details_submitted);
  const [r] = await sql()`update chef_private set stripe_ready = ${ready} where stripe_account = ${account} returning chef_id`;
  if (r) await sql()`update chef_pay set card = ${ready} where chef_id = ${r.chef_id}`;
  return ready;
}

/** The chef removed Ladle inside Stripe. Stop offering cards, and let them send any refund still owed by hand. */
export async function dropAccount(account: string) {
  if (account) await change(async tx => {
    const [x] = await tx`update chef_private set stripe_account = null, stripe_ready = false, stripe_no = stripe_no + 1 where stripe_account = ${account} returning chef_id, stripe_no`;
    await tx`update payments set status = 'failed' where stripe_account = ${account} and status = 'open'`;
    const owed = await tx`update payments set stripe_intent = null where stripe_account = ${account} and kind = 'refund' and status = 'pending' and stripe_refund is null returning id, chef_id, booking_id, cents`;
    for (const r of owed) await tellChef(tx, r.chef_id, { key: 'byhand:' + r.id, subject: 'Send a refund yourself', text: `Ladle can no longer send ${m(r.cents / 100)} back through Stripe, because that Stripe account is disconnected. Send it another way, then mark it as sent.`, path: `/kitchen/jobs/${r.booking_id}?tab=profit` });
    if (!x) return; // an older account, already replaced
    await tx`update chef_pay set card = false where chef_id = ${x.chef_id}`;
    await tellChef(tx, x.chef_id, { key: `unlinked:${x.chef_id}:${x.stripe_no}`, subject: 'Stripe is disconnected', text: `Clients cannot pay you by card until you connect Stripe again.`, path: '/kitchen/profile' });
  });
}
const lost = (e: any) => e?.code === 'account_invalid' || e?.type === 'StripePermissionError';

/** A Stripe page for one exact amount that the server worked out. */
export async function checkout(o: { booking: any; kind: string; cents: number; name: string; email: string; account: string; back: string }) {
  const { booking: b, kind } = o;
  const opts = { stripeAccount: o.account };
  // Reuse the page they already have open, so a second tap cannot pay twice.
  const open = await sql()`select * from payments where booking_id = ${b.id} and kind = ${kind} and status = 'open'`;
  for (const p of open) {
    if (!p.stripe_session) { if (Date.now() - p.created_at.getTime() < 30000) throw new Oops('Your payment page is already opening. Try again in a moment.'); await sql()`update payments set status = 'failed' where id = ${p.id}`; continue; }
    const s = await stripe().checkout.sessions.retrieve(p.stripe_session, {}, { stripeAccount: p.stripe_account }).catch(() => null);
    if (s?.status === 'complete') { await sessionDone(s, p.stripe_account); throw new Oops('That payment already went through.'); }
    if (s?.status === 'open' && p.cents === o.cents && s.url && s.success_url?.startsWith(o.back)) return s.url;
    if (s?.status === 'open') await stripe().checkout.sessions.expire(p.stripe_session, {}, { stripeAccount: p.stripe_account }).catch(() => {});
    await sql()`update payments set status = 'failed' where id = ${p.id} and status = 'open'`;
  }
  const [row] = await sql()`insert into payments (booking_id, chef_id, kind, cents, method, status, stripe_account) values (${b.id}, ${b.chef_id}, ${kind}, ${o.cents}, 'Apple Pay, Google Pay or card', 'open', ${o.account}) on conflict do nothing returning id`;
  if (!row) throw new Oops('Your payment page is already opening. Try again in a moment.');
  const meta = { payment_id: row.id, booking_id: b.id, kind };
  const s = await stripe().checkout.sessions.create({
    mode: 'payment', customer_email: o.email || undefined, client_reference_id: b.id, metadata: meta, payment_intent_data: { metadata: meta },
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: o.cents, product_data: { name: o.name } } }],
    success_url: `${o.back}/api/stripe/return?p=${row.id}`, cancel_url: `${o.back}/bookings/${b.id}`,
  }, { ...opts, idempotencyKey: 'pay-' + row.id }).catch(async e => {
    await sql()`update payments set status = 'failed' where id = ${row.id}`;
    if (lost(e)) { await dropAccount(o.account); throw new Oops('Cards are not taken here right now. Use another way to pay.'); } throw e;
  });
  await sql()`update payments set stripe_session = ${s.id} where id = ${row.id}`;
  return s.url!;
}
/** Close any payment page that is still open, for example when a booking is cancelled or its price changes. */
export async function closeSessions(bookingId: string) {
  if (!env('STRIPE_SECRET_KEY')) return;
  const open = await sql()`select * from payments where booking_id = ${bookingId} and status = 'open' and stripe_session is not null`;
  await Promise.all(open.map(p => stripe().checkout.sessions.expire(p.stripe_session, {}, { stripeAccount: p.stripe_account }).then(() => sql()`update payments set status = 'failed' where id = ${p.id} and status = 'open'`, e => console.error('Could not close a payment page', p.id, e.message))));
}

/** Stripe says a payment page finished. Runs from the webhook and from the return page, in any order, any number of times. */
export async function sessionDone(s: Stripe.Checkout.Session, account: string, failed = false) {
  const id = s.metadata?.payment_id; if (!id) return;
  await change(async tx => {
    const [b] = await tx`select b.* from bookings b join payments p on p.booking_id = b.id where p.id = ${id} for update of b`;
    if (!b) return;
    const [p] = await tx`select * from payments where id = ${id} for update`;
    if (p.stripe_account !== account || (p.stripe_session && p.stripe_session !== s.id) || p.status === 'received') return;
    const status = failed ? 'failed' : s.payment_status === 'paid' ? 'received' : 'pending';
    const method = status === 'pending' ? 'Bank transfer (ACH)' : p.status === 'pending' ? p.method : 'Apple Pay, Google Pay or card';
    await tx`update payments set status = ${status}, method = ${method}, cents = ${s.amount_total ?? p.cents}, stripe_session = ${s.id}, stripe_intent = ${typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null}, settled_at = ${status === 'received' ? new Date() : null} where id = ${id}`;
    if (failed) await tellChef(tx, b.chef_id, { key: 'payfail:' + id, subject: 'A bank payment failed', text: `The bank payment from ${b.client_name} did not go through.`, path: '/kitchen/jobs/' + b.id });
    if (status === 'received') await landed(tx, b.id, id, p.status);
  });
  await sendRefunds();
}

/** Send card refunds that are due. The payment id keeps a repeat from refunding twice. */
export async function sendRefunds() {
  if (!env('STRIPE_SECRET_KEY')) return;
  const due = await sql()`select r.*, p.stripe_account as acct from payments r join payments p on p.id = r.refund_of where r.kind = 'refund' and r.status = 'pending' and r.stripe_intent is not null and r.stripe_refund is null order by r.tries, r.created_at limit 20`;
  for (const r of due) try {
    const x = await stripe().refunds.create({ payment_intent: r.stripe_intent, amount: r.cents, metadata: { payment_id: r.id, booking_id: r.booking_id } }, { stripeAccount: r.acct, idempotencyKey: `refund-${r.id}-${r.tries}` });
    await sql()`update payments set stripe_refund = ${x.id}, status = 'received', settled_at = now() where id = ${r.id}`;
    if (x.status === 'failed' || x.status === 'canceled') await bounced(x.id);
  } catch (e: any) {
    if (lost(e)) { await dropAccount(r.acct); continue; } if (e?.type !== 'StripeInvalidRequestError') await broke('Refund', e);
    // Only a clear "no" gets a new key. After a lost connection the same key makes sure it cannot go out twice.
    if (e?.type === 'StripeInvalidRequestError') await sql()`update payments set tries = tries + 1 where id = ${r.id} and tries = ${r.tries}`;
    await change(tx => tellChef(tx, r.chef_id, { key: 'refundfail:' + r.id, subject: 'A refund needs you', text: 'Stripe could not send a refund, often because the balance is too low. Ladle keeps trying. You can also refund it in Stripe.', path: '/kitchen/jobs/' + r.booking_id }));
  }
}

/** The bank sent a refund back, such as when the card is closed. The chef has to send it another way, and both sides hear about it. */
const bounced = (refund: string) => change(async tx => {
  const [r] = await tx`update payments set status = 'pending', stripe_refund = null, stripe_intent = null, settled_at = null where stripe_refund = ${refund} returning *`; if (!r) return;
  const [b] = await tx`select b.id, b.client_id, b.client_name, c.name as chef from bookings b join chefs c on c.id = b.chef_id where b.id = ${r.booking_id}`, amt = m(r.cents / 100);
  await tellChef(tx, r.chef_id, { key: 'bounce:chef:' + r.id, subject: `${b.client_name}'s refund came back`, text: `Their bank did not take the ${amt} refund. Send it another way, then mark it as sent.`, path: `/kitchen/jobs/${b.id}?tab=profit` });
  await tellClient(tx, b, { key: 'bounce:' + r.id, subject: 'Your refund did not go through', text: `Your bank did not take the ${amt} refund to your card. ${b.chef} will send it another way.`, path: '/bookings/' + b.id });
});

export async function onEvent(e: Stripe.Event) {
  const account = e.account || '';
  switch (e.type) {
    case 'checkout.session.completed': case 'checkout.session.async_payment_succeeded': return sessionDone(e.data.object, account);
    case 'checkout.session.async_payment_failed': return sessionDone(e.data.object, account, true);
    case 'checkout.session.expired': await sql()`update payments set status = 'failed' where stripe_session = ${e.data.object.id} and stripe_account = ${account} and status = 'open'`; return;
    case 'account.updated': await syncAccount(e.data.object.id, e.data.object); return;
    case 'charge.refunded': return outsideRefund(e.data.object, account);
    case 'refund.failed': await bounced(e.data.object.id); return;
    case 'account.application.deauthorized': return dropAccount(account);
    case 'charge.dispute.created': {
      const pi = e.data.object.payment_intent, [p] = await sql()`select p.*, b.client_name from payments p join bookings b on b.id = p.booking_id where p.stripe_intent = ${String(pi)} and p.kind <> 'refund'`;
      if (p) await change(tx => tellChef(tx, p.chef_id, { key: 'dispute:' + e.data.object.id, subject: 'A client disputed a payment', text: `${p.client_name} disputed a card payment. Answer it in your Stripe account before the deadline.`, path: '/kitchen/jobs/' + p.booking_id }));
    }
  }
}
/** The chef refunded inside Stripe. Close a refund we owed; otherwise record it. */
async function outsideRefund(c: Stripe.Charge, account: string) {
  const pi = typeof c.payment_intent === 'string' ? c.payment_intent : c.payment_intent?.id; if (!pi) return;
  await change(async tx => {
    const [p] = await tx`select p.*, b.status as stage from payments p join bookings b on b.id = p.booking_id where p.stripe_intent = ${pi} and p.stripe_account = ${account} and p.kind <> 'refund' for update of p`; if (!p) return;
    const [{ sent }] = await tx`select coalesce(sum(cents), 0)::int as sent from payments where refund_of = ${p.id} and status = 'received'`;
    const extra = c.amount_refunded - sent; if (extra <= 0) return;
    const [owed] = await tx`select id from payments where refund_of = ${p.id} and status = 'pending' and cents = ${extra} limit 1`;
    if (owed) await tx`update payments set status = 'received', settled_at = now() where id = ${owed.id}`;
    else await tx`insert into payments (booking_id, chef_id, kind, cents, method, status, refund_of, stripe_account, settled_at, credit) values (${p.booking_id}, ${p.chef_id}, 'refund', ${extra}, 'Refunded in Stripe', 'received', ${p.id}, ${account}, now(), ${p.stage === 'done' && p.kind !== 'tip'})`;
  });
}
