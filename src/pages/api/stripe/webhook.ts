import type { APIRoute } from 'astro';
import { stripe, onEvent } from '../../../server/stripe';
import { sql } from '../../../server/db';
import { env } from '../../../server/env';
import { flushSoon } from '../../../server/notify';
import { broke } from '../../../server/problems';

/** The only thing that marks a card payment as paid. Stripe signs each call; anything unsigned is refused. */
export const POST: APIRoute = async ({ request }) => {
  const raw = await request.text(), sig = request.headers.get('stripe-signature') || ''; let e: any;
  for (const secret of env('STRIPE_WEBHOOK_SECRET').split(/[,\s]+/).filter(Boolean)) try { e = await stripe().webhooks.constructEventAsync(raw, sig, secret); break; } catch {}
  if (!e) return new Response('Bad signature', { status: 400 });
  try {
    const [seen] = await sql()`select 1 from stripe_events where id = ${e.id}`; if (seen) return new Response('ok');
    await onEvent(e);
    await sql()`insert into stripe_events (id) values (${e.id}) on conflict do nothing`; await flushSoon();
  } catch (x: any) { await broke('Stripe event ' + e.type, x); return new Response('Try again', { status: 500 }); }
  return new Response('ok');
};
