import type { APIRoute } from 'astro';
import { sql, tried } from '../../server/db';
import { broke } from '../../server/problems';
import { body } from '../../server/reply';
/** A script error in somebody's browser. Always answers the same, and only a few an hour from one place count. */
export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const x = await body(request, 5000);
    await tried(sql(), [['oops:' + locals.ctx.ip, 10, 60], ['oops:all', 200, 60]], 'Enough');
    await broke('Browser', { message: String(x.message || '').slice(0, 300) }, String(x.page || '/').slice(0, 200), true);
  } catch {}
  return new Response(null, { status: 204 });
};
