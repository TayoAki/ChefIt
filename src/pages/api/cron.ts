import type { APIRoute } from 'astro';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../../server/env';
import { daily } from '../../server/daily';
import { flush } from '../../server/notify';
import { sendRefunds } from '../../server/stripe';
import { json } from '../../server/reply';
import { broke } from '../../server/problems';

/** One part failing never stops the others. */
const part = async <T>(name: string, fn: () => Promise<T>) => { try { return await fn(); } catch (e) { await broke('Timed job: ' + name, e); return false; } };
/** The timed job, every ten minutes. scripts/start.mjs calls it with CRON_SECRET. Running it twice sends nothing twice.
    Retries always run. Reminders go out in the daytime only, on the first run of each hour. */
export const GET: APIRoute = async ({ request, url }) => {
  const want = Buffer.from('Bearer ' + env('CRON_SECRET')), got = Buffer.from(request.headers.get('authorization') || '');
  if (!env('CRON_SECRET') || got.length !== want.length || !timingSafeEqual(got, want)) return new Response('No', { status: 401 });
  const [hour, minute] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/New_York' }).split(':').map(Number);
  const made = url.searchParams.has('all') || (hour >= 9 && hour < 18 && minute < 10) ? await part('Reminders', daily) : 0; const paid = await part('Refunds', sendRefunds), sent = await part('Sending alerts', () => flush(60));
  return json({ checked: made, sent }, [made, paid, sent].includes(false) ? 500 : 200);
};
