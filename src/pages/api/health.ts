import type { APIRoute } from 'astro';
import { sql } from '../../server/db';
/** For an uptime monitor: 200 when the site and its database answer, 503 when they do not. */
export const GET: APIRoute = async () => {
  let ok = false; try { ok = await Promise.race([sql()`select 1`.then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 5000))]); } catch {}
  return new Response(ok ? 'ok' : 'down', { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain' } });
};
