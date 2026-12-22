import type { APIRoute } from 'astro';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../../server/env';
import { daily } from '../../server/daily';
import { flush } from '../../server/notify';
import { sendRefunds } from '../../server/stripe';
import { json } from '../../server/reply';

/** The timed job. Vercel calls it with CRON_SECRET. Running it twice sends nothing twice. */
export const GET: APIRoute = async ({ request }) => {
  const want = Buffer.from('Bearer ' + env('CRON_SECRET')), got = Buffer.from(request.headers.get('authorization') || '');
  if (!env('CRON_SECRET') || got.length !== want.length || !timingSafeEqual(got, want)) return new Response('No', { status: 401 });
  const made = await daily(); await sendRefunds(); const sent = await flush(200);
  return json({ checked: made, sent });
};
