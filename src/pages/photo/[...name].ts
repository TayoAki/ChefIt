import type { APIRoute } from 'astro';
import { readPhoto } from '../../server/photos';
import { broke } from '../../server/problems';
/** Menu and cover photos, for anyone. A name is never used twice, so browsers can keep them. */
export const GET: APIRoute = async ({ params }) => {
  const no = (status: number) => new Response('Not found', { status, headers: { 'cache-control': 'no-store' } });
  try { const b = await readPhoto('photos', params.name || ''); return b ? new Response(b, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } }) : no(404); }
  catch (e) { await broke('Photo', e); return no(502); }
};
