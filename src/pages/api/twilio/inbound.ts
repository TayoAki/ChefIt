import type { APIRoute } from 'astro';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env, origin } from '../../../server/env';
import { sql } from '../../../server/db';
import { broke } from '../../../server/problems';
import { e164 } from '../../../server/notify';

const STOP = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|revoke|optout)\s*[.!]?\s*$/i, START = /^\s*(start|unstop|yes)\s*[.!]?\s*$/i;
/** Texts sent to our number. STOP turns texts off at once; START turns them back on. */
export const POST: APIRoute = async ({ request }) => {
  const f = Object.fromEntries((await request.formData()).entries()) as Record<string, string>, token = env('TWILIO_AUTH_TOKEN'); if (!token) return new Response('Off', { status: 404 });
  const want = createHmac('sha1', token).update(origin() + '/api/twilio/inbound' + Object.keys(f).sort().map(k => k + f[k]).join('')).digest(), got = Buffer.from(request.headers.get('x-twilio-signature') || '', 'base64');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return new Response('Bad signature', { status: 403 });
  const on = f.OptOutType === 'START' || START.test(f.Body || ''), off = f.OptOutType === 'STOP' || STOP.test(f.Body || ''), phone = e164(f.From);
  if (phone && (on || off)) try {
    if (off) await sql()`insert into sms_stop (phone) values (${phone}) on conflict do nothing`; else await sql()`delete from sms_stop where phone = ${phone}`;
    const bare = phone.replace(/^\+1/, '');
    await sql()`update profiles set sms_ok = ${on}, sms_at = now() where right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = ${bare}`;
    await sql()`update chef_private set sms_ok = ${on} where right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = ${bare}`;
  } catch (e) { await broke('Text message reply', e); return new Response('Try again', { status: 500 }); }
  return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { headers: { 'content-type': 'text/xml' } });
};
