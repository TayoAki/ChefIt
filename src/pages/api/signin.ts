import type { APIRoute } from 'astro';
import { json, safely, body } from '../../server/reply';
import { Oops } from '../../server/env';
import { sql } from '../../server/db';

/** Email a six-digit code, or check one. */
export const POST: APIRoute = ({ request, locals }) => safely(async () => {
  const { email: raw, code } = await body(request, 2000), email = String(raw || '').trim().toLowerCase(), auth = locals.ctx.auth.auth;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Oops('Check your email address.');
  if (!code) {
    const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) { console.error('Sign-in email', error.status, error.message); throw new Oops(error.status === 429 ? 'We just sent you a code. Wait a minute before you ask for another.' : 'The code did not send. Check the address and try again.'); }
    return json({ sent: true });
  }
  const token = String(code).replace(/\D/g, ''); if (token.length !== 6) throw new Oops('The code has six numbers.');
  const { data, error } = await auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.user) throw new Oops(error?.status === 429 ? 'Too many tries. Wait a few minutes.' : 'That code did not work. Check it, or ask for a new one.');
  const [c] = await sql()`select id from chefs where user_id = ${data.user.id}`;
  return json({ ok: true, chef: !!c });
});
export const DELETE: APIRoute = ({ locals }) => safely(async () => { await locals.ctx.auth.auth.signOut({ scope: 'local' }); return json({ ok: true }); });
