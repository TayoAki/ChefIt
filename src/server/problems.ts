/** Things that broke. Each kind is saved once with a count, and the owner gets one email a day about it. Nothing here may ever fail the page it reports on. */
import { createHash } from 'node:crypto';
import { sql, change, type Tx } from './db';
import { env } from './env';
import { emailNow, tellOwner } from './notify';
import { today } from '../core/util.js';

/** Take out anything that could point to a person: emails, phone numbers, ids, values the database quotes back, and what follows a question mark. */
export const clean = (x: unknown, max = 300) => String(x ?? '').slice(0, 2000).replace(/\u0000/g, '').replace(/%40/gi, '@').replace(/: "[^"\n]*"?/g, ': [value]').replace(/[^\s@"'<>()/]{1,100}@[^\s@"'<>()/]+/g, '[email]').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '[id]').replace(/\?[^\s:)]*/g, '').replace(/\+?\d[\d\s().-]{5,30}\d/g, '[number]').trim().slice(0, max);
/** Emails to the owner in one day, so nobody can fill the inbox or use up what sign-in codes need. Browser errors have their own count, because anyone can send those. */
const MAILS = { server: 10, browser: 2, report: 30 };
/** Counts one email. Returns false when today's are used up, and 'last' for the final one. */
export async function room(tx: Tx, what: keyof typeof MAILS): Promise<boolean | 'last'> {
  const [u] = await tx`insert into usage (who, what, day, count) values ('00000000-0000-0000-0000-000000000000', ${what + ' mail'}, ${today()}, 1) on conflict (who, what, day) do update set count = usage.count + 1 returning count`;
  return u.count === MAILS[what] ? 'last' : u.count < MAILS[what];
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function save(place: string, message: string, page: string, browser: boolean) {
  const key = createHash('sha256').update(place + '|' + message.replace(/\d+/g, '#')).digest('hex').slice(0, 24), day = today();
  await change(async tx => {
    const [p] = await tx`insert into problems (key, place, message, page, browser) values (${key}, ${place}, ${message}, ${page}, ${browser}) on conflict (key) do update set count = problems.count + 1, last_at = now(), sorted = false, message = excluded.message, page = excluded.page returning count`;
    const [had] = await tx`select 1 from outbox where dedupe like ${`problem:${key}:${day}:%`} limit 1`; if (had) return;
    const left = await room(tx, browser ? 'browser' : 'server'); if (!left) return;
    await tellOwner(tx, { key: `problem:${key}:${day}`, subject: 'Something broke on Ladle', text: `Where: ${place}${page ? `, ${page}` : ''}\nWhat: ${message}\nTimes so far: ${p.count}${left === 'last' ? '\n\nThat is the last of these emails today. The rest are on the owner page.' : ''}`, path: '/owner' });
  });
}
let told = 0;
/** The problem could not be saved. If the database does not answer at all, email straight away, at most once an hour. */
async function shout(why: any) {
  console.error('Problem not saved', clean(why?.message)); const hour = Math.floor(Date.now() / 36e5); if (told === hour) return;
  if (await Promise.race([sql()`select 1`.then(() => true, () => false), wait(2000).then(() => false)])) return;
  await Promise.all(env('OWNER_EMAILS').split(/[,\s]+/).filter(Boolean).map(to => emailNow('down-' + hour + '-' + createHash('sha256').update(to).digest('hex').slice(0, 12), to, 'Ladle’s database is not answering', 'People may be seeing an error page. Check that the database is running on Railway, then open the site.\n\nYou get this at most once an hour while it lasts.')));
  told = hour;
}
/** Save a problem. `place` names the kind, `page` is only a detail. Waits a moment, because the server may sleep as soon as the page is sent. */
export async function broke(place: string, e: any, page = '', browser = false) {
  const at = String(e?.stack || '').split('\n').find(l => /^\s*at /.test(l) && !/node:|node_modules/.test(l))?.match(/[^/\s()]+:\d+(?=:\d+\)?$)/)?.[0] || '', message = clean([e?.message ?? e, at].filter(Boolean).join(' at ')) || 'No message';
  console.error(place, clean(page, 120), browser ? message : clean(e?.stack || message, 2000));
  const saved = save(clean(place, 120), message, clean(page, 120), browser);
  await Promise.race([Promise.race([saved, wait(4000).then(() => { throw Error('Too slow'); })]).catch(shout).catch(x => console.error('Email not sent', clean(x?.message))), wait(9000)]);
}
