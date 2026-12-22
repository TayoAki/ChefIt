import type { APIRoute } from 'astro';
import { stripe, sessionDone } from '../../../server/stripe';
import { asUser } from '../../../server/db';
import { isId } from '../../../server/booking';
import { flushSoon } from '../../../server/notify';

/** Where Stripe sends people back. Asks Stripe what happened, in case its message to us is late. */
export const GET: APIRoute = async ({ url, locals, redirect }) => {
  const id = url.searchParams.get('p'), u = locals.ctx.user;
  if (!u) return redirect('/signin?next=/bookings');
  const [p] = isId(id) ? await asUser(u, tx => tx`select * from payments where id = ${id}`) : []; if (!p) return redirect('/bookings');
  if (p.status === 'open' && p.stripe_session) try { const s = await stripe().checkout.sessions.retrieve(p.stripe_session, {}, { stripeAccount: p.stripe_account }); if (s.status === 'complete') { await sessionDone(s, p.stripe_account); await flushSoon(); } } catch (e: any) { console.error('Return', e.message); }
  return redirect(`/bookings/${p.booking_id}?paid=1`);
};
