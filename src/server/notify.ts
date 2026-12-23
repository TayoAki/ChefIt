/** Texts and emails. Each one is saved with the change that caused it, then sent. Anything that fails is tried again by the timed job. */
import { createHash, randomInt } from 'node:crypto';
import { sql, tried, type Tx } from './db';
import { env, have, origin, siteHost, isLocal } from './env';
import { h } from '../core/util.js';

type Note = { key: string; subject: string; text: string; path?: string; sms?: boolean; email?: boolean; body?: string; mins?: number };

async function add(tx: Tx, to: { email?: string; phone?: string; smsOk?: boolean; user?: string }, o: Note) {
  const late = o.mins ? new Date(Date.now() + o.mins * 6e4) : null;
  const link = o.path ? origin() + o.path : '';
  if (to.email && o.email !== false) await tx`insert into outbox (dedupe, channel, recipient, subject, body, link, expires_at) values (${o.key + ':email'}, 'email', ${to.email}, ${o.subject}, ${o.body || o.text}, ${link}, ${late}) on conflict (dedupe) do nothing`;
  const phone = to.smsOk && o.sms !== false && e164(to.phone);
  // Only a number this person proved is theirs, and never one that replied STOP.
  const [yes] = phone ? await tx`select 1 from phones where user_id = ${to.user!} and phone = ${phone} and verified_at is not null and not exists (select 1 from sms_stop where phone = ${phone})` : [];
  if (yes) await tx`insert into outbox (dedupe, channel, recipient, body, link, expires_at) values (${o.key + ':sms'}, 'sms', ${phone as string}, ${'Ladle: ' + o.text}, ${link}, ${late}) on conflict (dedupe) do nothing`;
}
export async function tellChef(tx: Tx, chefId: string, o: Note) {
  const [c] = await tx`select u.id, u.email, p.phone, p.sms_ok from chefs c join auth.users u on u.id = c.user_id join chef_private p on p.chef_id = c.id where c.id = ${chefId}`;
  if (c) await add(tx, { email: c.email, phone: c.phone, smsOk: c.sms_ok, user: c.id }, o);
}
/** The client's sign-in email, never an address someone else typed. Texts need their own yes in their account. */
export async function tellClient(tx: Tx, booking: { client_id?: any }, o: Note) {
  if (!booking.client_id) return;
  const [u] = await tx`select u.id, u.email, p.phone, p.sms_ok from auth.users u left join profiles p on p.user_id = u.id where u.id = ${booking.client_id}`;
  if (u) await add(tx, { email: u.email, phone: u.phone, smsOk: u.sms_ok, user: u.id }, o);
}
export const tellOwner = async (tx: Tx, o: Note) => { for (const email of env('OWNER_EMAILS').split(/[,\s]+/).filter(Boolean)) await add(tx, { email }, { ...o, key: o.key + ':' + email }); };

/** A US number, written the way Twilio wants it. Anything else gets no texts. */
export function e164(p?: string | null) { const x = String(p || '').replace(/[^\d+]/g, ''); return /^(\+?1)?[2-9]\d{2}[2-9]\d{6}$/.test(x) ? '+1' + x.slice(-10) : ''; }

const hash = (user: string, code: string) => createHash('sha256').update(user + ':' + code).digest('hex');
/** Text a code to a new number. Returns 'ok' when the number was already proved, 'stop' when it replied STOP. */
export async function askPhone(tx: Tx, user: string, raw: string, again = false): Promise<'ok' | 'stop' | 'sent'> {
  const phone = e164(raw), [stop] = await tx`select 1 from sms_stop where phone = ${phone}`; if (stop) return 'stop';
  const [had] = await tx`select * from phones where user_id = ${user} and phone = ${phone} for update`; if (had?.verified_at) return 'ok';
  if (had && !again && Date.now() - had.sent_at.getTime() < 9 * 6e4) return 'sent';
  await tried(tx, [['phone:user:' + user, 5, 1440], ['phone:to:' + phone, 5, 1440]], 'That is a lot of codes for one day. Try texts again tomorrow.');
  const code = String(randomInt(100000, 1000000));
  await tx`insert into phones (user_id, phone, code) values (${user}, ${phone}, ${hash(user, code)}) on conflict (user_id, phone) do update set code = excluded.code, tries = 0, sent_at = now()`;
  await tx`insert into outbox (channel, recipient, body, expires_at) values ('sms', ${phone}, ${`${code} is your Ladle code. It turns on texts about your bookings. If you did not ask for it, ignore this.`}, now() + interval '10 minutes')`;
  return 'sent';
}
/** A number this person wants texts on, as a client or as a chef, that they have not proved is theirs yet. */
export async function unproved(tx: Tx | ReturnType<typeof sql>, user: string) {
  const want = [...await tx`select p.phone from chef_private p join chefs c on c.id = p.chef_id where c.user_id = ${user} and p.sms_ok`, ...await tx`select phone from profiles where user_id = ${user} and sms_ok`].map(r => e164(r.phone)).filter(Boolean); if (!want.length) return '';
  const rows = await tx`select phone, verified_at, sent_at from phones where user_id = ${user} and phone = any (${want})`, open = want.filter(x => !rows.find(r => r.phone === x)?.verified_at);
  const age = (x: string) => rows.find(r => r.phone === x)?.sent_at.getTime() || 0; return open.sort((a, b) => age(b) - age(a))[0] || '';
}
export async function provePhone(tx: Tx, user: string, code: string): Promise<string> {
  const phone = await unproved(tx, user); if (!phone) return 'That number is already confirmed.';
  const [p] = await tx`update phones set tries = tries + 1 where user_id = ${user} and phone = ${phone} returning *`; if (!p) return 'Ask for a new code first.'; if (p.tries > 5 || Date.now() - p.sent_at.getTime() > 10 * 6e4) return 'That code has run out. Ask for a new one.';
  if (p.code !== hash(user, code)) return 'That code did not work. Check it, or ask for a new one.';
  await tx`update phones set verified_at = now(), code = '' where user_id = ${user} and phone = ${p.phone}`; return '';
}

const html = (r: any) => `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#2d0d1a;font-size:16px;line-height:1.5"><h1 style="font-size:22px;margin:0 0 14px">${h(r.subject)}</h1>${r.body.split('\n\n').map((p: string) => `<p style="margin:0 0 14px${p === r.code ? ';font-size:34px;font-weight:800;letter-spacing:6px;color:#8a1240' : ''}">${h(p).replace(/\n/g, '<br>')}</p>`).join('')}${r.link ? `<p style="margin:20px 0"><a href="${h(r.link)}" style="background:#8a1240;color:#fff;padding:13px 22px;border-radius:14px;text-decoration:none;font-weight:700">Open Ladle</a></p>` : ''}</div>`;

async function email(r: any) {
  const text = r.body + (r.link ? '\n\n' + r.link : ''), from = env('EMAIL_FROM') || `Ladle <hello@${isLocal(siteHost()) ? 'example.com' : siteHost()}>`;
  if (env('RESEND_API_KEY')) return post('https://api.resend.com/emails', { authorization: 'Bearer ' + env('RESEND_API_KEY'), 'idempotency-key': 'ladle-' + r.id }, JSON.stringify({ from, to: [r.recipient], subject: r.subject, text, html: html(r) }), 'application/json');
  const [, name, addr] = from.match(/^(.*?)\s*<(.+)>$/) || [, '', from];
  return post(env('MAILPIT_URL') + '/api/v1/send', {}, JSON.stringify({ From: { Email: addr, Name: name }, To: [{ Email: r.recipient }], Subject: r.subject, Text: text, HTML: html(r) }), 'application/json');
}
/** One email sent at once, without the database. Resend sends each id only once. */
export const emailNow = async (id: string, recipient: string, subject: string, body: string, code = '') => { if (!have.email()) throw new Error('Email is not set up. See SETUP.md.'); await email({ id, recipient, subject, body, link: '', code }); };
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
  await sql()`update outbox set status = 'failed', error = 'Too late to be useful' where status in ('waiting', 'sending') and expires_at < now()`;
  const rows = await sql()`update outbox set status = 'sending', tries = tries + 1, next_at = now() + interval '5 minutes' where id in (select id from outbox where status in ('waiting', 'sending') and next_at <= now() order by id limit ${max} for update skip locked) returning *`;
  // Resend takes a few emails a second, so a busy day goes out two at a time.
  for (let i = 0; i < rows.length; i += 2) { if (i && env('RESEND_API_KEY')) await new Promise(r => setTimeout(r, 1000)); await Promise.all(rows.slice(i, i + 2).map(async r => {
    const on = r.channel === 'email' ? have.email() : have.sms();
    try {
      if (on) await (r.channel === 'email' ? email(r) : sms(r));
      await sql()`update outbox set status = ${on ? 'sent' : 'skipped'}, sent_at = now(), error = ${on ? '' : r.channel + ' is not set up'} where id = ${r.id}`;
    } catch (e: any) {
      console.error('Alert not sent', r.id, r.channel, e.message);
      await sql()`update outbox set status = ${r.tries >= 6 ? 'failed' : 'waiting'}, error = ${String(e.message).slice(0, 300)}, next_at = now() + ${r.tries * r.tries * 5} * interval '1 minute' where id = ${r.id}`;
    }
  })); }
  return rows.length;
}
/** After a change: give sending a moment, but never fail the change over it. */
export const flushSoon = () => Promise.race([flush().catch(e => console.error('Alerts', e.message)), new Promise(r => setTimeout(r, 5000))]);
