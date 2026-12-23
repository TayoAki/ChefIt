import type { APIRoute } from 'astro';
import { savePhoto, readPhoto } from '../../server/photos';
import { Oops } from '../../server/env';
import { sql, asUser, limit } from '../../server/db';
import { today } from '../../core/util.js';
import { isId } from '../../server/booking';
import { json, safely } from '../../server/reply';

export const POST: APIRoute = ({ request, url, locals }) => safely(async () => {
  const id = locals.ctx.chefId; if (!id) throw new Oops('Set up your kitchen first.', 403);
  if (Number(request.headers.get('content-length')) > 4_400_000) throw new Oops('That photo is too large.', 413);
  await limit(sql(), id, 'photo', 100, 'That is a lot of photos for one day. Try again tomorrow.', today());
  return json({ id: await savePhoto(url.searchParams.get('for') === 'receipt' ? 'receipts' : 'photos', id, await request.arrayBuffer().catch(() => { throw new Oops('The photo did not arrive in one piece. Try again.'); })) });
}, 'Photo');
/** A receipt photo, only for the chef who owns that receipt. */
export const GET: APIRoute = async ({ url, locals }) => {
  const id = url.searchParams.get('receipt') || '', u = locals.ctx.user, no = () => new Response('Not found', { status: 404 });
  if (!u || !isId(id)) return no();
  const [r] = await asUser(u, tx => tx`select photo from receipts where id = ${id}`); if (!r?.photo) return no();
  const f = await readPhoto('receipts', r.photo); return f ? new Response(f, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' } }) : no();
};
