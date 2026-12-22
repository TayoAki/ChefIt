/** Texts and emails. Each one is saved with the change that caused it, then sent. Anything that fails is tried again by the timed job. */
import { sql, type Tx } from './db';
import { env, have, origin, siteHost, isLocal } from './env';
import { h } from '../core/util.js';

type Note = { key: string; subject: string; text: string; path?: string; sms?: boolean; email?: boolean; body?: string };

async function add(tx: Tx, to: { email?: string; phone?: string; smsOk?: boolean }, o: Note) {
  const link = o.path ? origin() + o.path : '';
  if (to.email && o.email !== false) await tx`insert into outbox (dedupe, channel, recipient, subject, body, link) values (${o.key + ':email'}, 'email', ${to.email}, ${o.subject}, ${o.body || o.text}, ${link}) on conflict (dedupe) do nothing`;
  const phone = to.smsOk && o.sms !== false && e164(to.phone);
  if (phone) await tx`insert into outbox (dedupe, channel, recipient, body, link) values (${o.key + ':sms'}, 'sms', ${phone}, ${'Ladle: ' + o.text}, ${link}) on conflict (dedupe) do nothing`;
}
export async function tellChef(tx: Tx, chefId: string, o: Note) {
  const [c] = await tx`select u.email, p.phone, p.sms_ok from chefs c join auth.users u on u.id = c.user_id join chef_private p on p.chef_id = c.id where c.id = ${chefId}`;
  if (c) await add(tx, { email: c.email, phone: c.phone, smsOk: c.sms_ok }, o);
}
/** The client's sign-in email, never an address someone else typed. Texts need their own yes in their account. */
export async function tellClient(tx: Tx, booking: { client_id?: any }, o: Note) {
  if (!booking.client_id) return;
  const [u] = await tx`select u.email, p.phone, p.sms_ok from auth.users u left join profiles p on p.user_id = u.id where u.id = ${booking.client_id}`;
  if (u) await add(tx, { email: u.email, phone: u.phone, smsOk: u.sms_ok }, o);
}
export const tellOwner = async (tx: Tx, o: Note) => { for (const email of env('OWNER_EMAILS').split(/[,\s]+/).filter(Boolean)) await add(tx, { email }, { ...o, key: o.key + ':' + email }); };

export function e164(p?: string | null) { const x = String(p || '').replace(/[^\d+]/g, ''); return /^\+[1-9]\d{7,14}$/.test(x) ? x : /^1?\d{10}$/.test(x) ? '+1' + x.slice(-10) : ''; }

const html = (r: any) => `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#2d0d1a;font-size:16px;line-height:1.5"><h1 style="font-size:22px;margin:0 0 14px">${h(r.subject)}</h1>${r.body.split('\n\n').map((p: string) => `<p style="margin:0 0 14px">${h(p).replace(/\n/g, '<br>')}</p>`).join('')}${r.link ? `<p style="margin:20px 0"><a href="${h(r.link)}" style="background:#8a1240;color:#fff;padding:13px 22px;border-radius:14px;text-decoration:none;font-weight:700">Open Ladle</a></p>` : ''}</div>`;

async function email(r: any) {
  const text = r.body + (r.link ? '\n\n' + r.link : ''), from = env('EMAIL_FROM') || `Ladle <hello@${isLocal(siteHost()) ? 'example.com' : siteHost()}>`;
  if (env('RESEND_API_KEY')) return post('https://api.resend.com/emails', { authorization: 'Bearer ' + env('RESEND_API_KEY'), 'idempotency-key': 'ladle-' + r.id }, JSON.stringify({ from, to: [r.recipient], subject: r.subject, text, html: html(r) }), 'application/json');
  const [, name, addr] = from.match(/^(.*?)\s*<(.+)>$/) || [, '', from];
  return post(env('MAILPIT_URL') + '/api/v1/send', {}, JSON.stringify({ From: { Email: addr, Name: name }, To: [{ Email: r.recipient }], Subject: r.subject, Text: text, HTML: html(r) }), 'application/json');
}
async function sms(r: any) {
  const id = env('TWILIO_ACCOUNT_SID'), from = env('TWILIO_MESSAGING_SERVICE_SID') ? { MessagingServiceSid: env('TWILIO_MESSAGING_SERVICE_SID') } : { From: env('TWILIO_FROM') };
  return post(`${env('TWILIO_API') || 'https://api.twilio.com'}/2010-04-01/Accounts/${id}/Messages.json`, { authorization: 'Basic ' + Buffer.from(id + ':' + env('TWILIO_AUTH_TOKEN')).toString('base64') }, new URLSearchParams({ To: r.recipient, Body: r.body + (r.link ? ' ' + r.link : ''), ...from } as any).toString(), 'application/x-www-form-urlencoded');
}
async function post(url: string, headers: any, body: string, type: string) {
  const r = await fetch(url, { method: 'POST', headers: { ...headers, 'content-type': type }, body, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
}

/** Send what is waiting. Safe to run twice at once: each message is claimed by one run. */
export async function flush(max = 20) {
  const rows = await sql()`update outbox set status = 'sending', tries = tries + 1, next_at = now() + interval '5 minutes' where id in (select id from outbox where status in ('waiting', 'sending') and next_at <= now() order by id limit ${max} for update skip locked) returning *`;
  await Promise.all(rows.map(async r => {
    const on = r.channel === 'email' ? have.email() : have.sms();
    try {
      if (on) await (r.channel === 'email' ? email(r) : sms(r));
      await sql()`update outbox set status = ${on ? 'sent' : 'skipped'}, sent_at = now(), error = ${on ? '' : r.channel + ' is not set up'} where id = ${r.id}`;
    } catch (e: any) {
      console.error('Alert not sent', r.id, r.channel, e.message);
      await sql()`update outbox set status = ${r.tries >= 6 ? 'failed' : 'waiting'}, error = ${String(e.message).slice(0, 300)}, next_at = now() + ${r.tries * r.tries * 5} * interval '1 minute' where id = ${r.id}`;
    }
  }));
  return rows.length;
}
/** After a change: give sending a moment, but never fail the change over it. */
export const flushSoon = () => Promise.race([flush().catch(e => console.error('Alerts', e.message)), new Promise(r => setTimeout(r, 5000))]);
