import type { APIRoute } from 'astro';
import { draftMenu } from '../../server/ai';
import { Oops } from '../../server/env';
import { broke } from '../../server/problems';
import { safely, body } from '../../server/reply';

/** Draft a menu, sending progress as lines of JSON while Claude writes. */
export const POST: APIRoute = ({ request, locals }) => safely(async () => {
  const id = locals.ctx.chefId; if (!id) throw new Oops('Set up your kitchen first.', 403);
  const a = await body(request, 20000), stop = new AbortController(), enc = new TextEncoder();
  request.signal?.addEventListener('abort', () => stop.abort());
  return new Response(new ReadableStream({
    async start(out) {
      const line = (x: any) => { try { out.enqueue(enc.encode(JSON.stringify(x) + '\n')); } catch {} }; let last = -1;
      const beat = setInterval(() => line({}), 10000); line({});
      try { line({ menu: await draftMenu(id, a, stop.signal, t => { const k = (t.match(/"course"/g) || []).length; if (k !== last) line({ dish: last = k }); }) }); }
      catch (e: any) { if (!stop.signal.aborted) { if (!(e instanceof Oops)) await broke('Menu draft', e); line({ error: e instanceof Oops ? e.message : 'The draft did not come through. Try again, or ask for fewer dishes.' }); } }
      clearInterval(beat); try { out.close(); } catch {}
    },
    cancel() { stop.abort(); },
  }), { headers: { 'content-type': 'application/x-ndjson', 'x-accel-buffering': 'no' } });
});
