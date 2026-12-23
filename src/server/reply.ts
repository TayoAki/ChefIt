import { Oops } from './env';
import { broke } from './problems';
export const json = (x: any, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
/** Problems worth telling the person keep their words. Anything else is logged and stays vague. */
export async function safely(fn: () => Promise<Response>, name = 'Saving') {
  try { return await fn(); } catch (e: any) {
    if (e instanceof Oops) return json({ error: e.message }, e.status);
    await broke(e?.place || name, e); return json({ error: 'That did not save. Try again in a moment.' }, 500);
  }
}
export async function body(r: Request, max = 400_000) {
  const t = await r.text().catch(() => { throw new Oops('That did not arrive in one piece. Try again.'); }); if (t.length > max) throw new Oops('That is too much to send at once.', 413);
  try { const x = JSON.parse(t); if (x && typeof x === 'object') return x; } catch {} throw new Oops('That did not arrive in one piece. Try again.');
}
/** The address a screen says it is on. */
export const where = (x: unknown) => { const p = String(x || '/'); if (!/^\/(?!\/)/.test(p) || p.length > 20_000) throw new Oops('That page is not here.', 404); try { return new URL(p, 'http://x'); } catch { throw new Oops('That page is not here.', 404); } };
