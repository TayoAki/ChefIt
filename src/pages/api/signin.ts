import type { APIRoute } from 'astro';
import { json, safely, body } from '../../server/reply';
import { Oops } from '../../server/env';
import { sql, tried } from '../../server/db';
import { sendCode, useCode, signOut } from '../../server/signin';

/** Email a six-digit code, or check one. */
export const POST: APIRoute = ({ request, locals, cookies }) => safely(async () => {
  const { email: raw, code } = await body(request, 2000), email = String(raw || '').trim().toLowerCase(), ip = locals.ctx.ip;
  if (!/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/.test(email) || email.length > 254) throw new Oops('Check your email address.');
  if (!code) {
    await tried(sql(), [...(ip ? [['send:ip:' + ip, 20, 60], ['sendday:ip:' + ip, 60, 1440], [`send:${email}:${ip}`, 5, 60]] : []), ['send:' + email, 20, 60], ['sendday:' + email, 40, 1440]] as any, 'That is a lot of codes. Wait an hour, or use the newest one we sent.');
    await sendCode({ cookies }, locals.ctx.host, email);
    return json({ sent: true });
  }
  const token = String(code).replace(/\D/g, ''); if (token.length !== 6) throw new Oops('The code has six numbers.');
  // Six digits are only safe if nobody can keep guessing. Each code takes five tries, and the limits on sending cap the codes.
  // Nothing here counts against the address alone, or a stranger could lock its owner out.
  await tried(sql(), [...(ip ? [['check:ip:' + ip, 60, 60]] : []), [`check:${email}:${ip}`, 10, 60]] as any, 'Too many tries. Wait an hour, then ask for a new code.');
  return json({ ok: true, chef: !!await useCode({ cookies }, locals.ctx.host, email, token) });
}, 'Signing in');
export const DELETE: APIRoute = ({ locals, cookies }) => safely(async () => { await signOut({ cookies }, locals.ctx.host); return json({ ok: true }); });
