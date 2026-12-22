import type { APIRoute } from 'astro';
import { syncAccount } from '../../../server/stripe';
import { sql } from '../../../server/db';
export const GET: APIRoute = async ({ locals, redirect }) => {
  const id = locals.ctx.chefId; if (!id) return redirect('/kitchen');
  const [x] = await sql()`select stripe_account from chef_private where chef_id = ${id}`; let ok = false;
  if (x?.stripe_account) try { ok = await syncAccount(x.stripe_account); } catch (e: any) { console.error('Connect', e.message); }
  return redirect('/kitchen/profile?stripe=' + (ok ? 'ready' : 'wait'));
};
