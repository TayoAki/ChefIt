import type { APIRoute } from 'astro';
import { json, safely, body } from '../../server/reply';
import { Oops } from '../../server/env';
import { sql, tried } from '../../server/db';
import { broke } from '../../server/problems';

/** Email a six-digit code, or check one. */
export const POST: APIRoute = ({ request, locals }) => safely(async () => {
  const { email: raw, code } = await body(request, 2000), email = String(raw || '').trim().toLowerCase(), auth = locals.ctx.auth.auth, ip = locals.ctx.ip;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Oops('Check your email address.');
  if (!code) {
    await tried(sql(), [...(ip ? [['send:ip:' + ip, 20, 60], ['sendday:ip:' + ip, 60, 1440], [`send:${email}:${ip}`, 5, 60]] : []), ['send:' + email, 20, 60]] as any, 'That is a lot of codes. Wait an hour, or use the newest one we sent.');
    const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) { if (error.status !== 429 && !['email_address_invalid', 'validation_failed'].includes(String(error.code))) await broke('Sign-in email', error); throw new Oops(error.status === 429 ? 'We just sent you a code. Wait a minute before you ask for another.' : 'The code did not send. Check the address and try again.'); }
    return json({ sent: true });
  }
  const token = String(code).replace(/\D/g, ''); if (token.length !== 6) throw new Oops('The code has six numbers.');
  // Six digits are only safe if nobody can keep guessing.
  await tried(sql(), [...(ip ? [['check:ip:' + ip, 60, 60]] : []), [`check:${email}:${ip}`, 10, 60], ['check:' + email, 30, 60]] as any, 'Too many tries. Wait an hour, then ask for a new code.');
  const { data, error } = await auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.user) throw new Oops(error?.status === 429 ? 'Too many tries. Wait a few minutes.' : 'That code did not work. Check it, or ask for a new one.');
  const [c] = await sql()`select id from chefs where user_id = ${data.user.id}`;
  return json({ ok: true, chef: !!c });
});
export const DELETE: APIRoute = ({ locals }) => safely(async () => { await locals.ctx.auth.auth.signOut({ scope: 'local' }); return json({ ok: true }); });
