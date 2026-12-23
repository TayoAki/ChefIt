/** Signing in: a six-digit code by email, then a random key in a cookie. The database keeps only scrambled copies of both. */
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { APIContext } from 'astro';
import { sql, change } from './db';
import { siteHost, isLocal, isRailway, Oops } from './env';
import { emailNow } from './notify';
import { broke } from './problems';

const hash = (x: string) => createHash('sha256').update(x).digest('hex'), DAYS = 60, MINUTES = 10, TRIES = 5;
/** The main address is part of each name, so a cookie left from an earlier address is never mistaken for this one. */
const tail = () => hash(siteHost()).slice(0, 6), NAME = () => 'ladle_' + tail(), ASK = () => 'ladle_ask_' + tail(), random = () => randomBytes(32).toString('base64url');
type C = Pick<APIContext, 'cookies'>;

/** One sign-in covers the main address and every cook's address under it. */
const options = (host: string) => { const main = siteHost(), under = !isLocal(main) && !isRailway(main) && (host === main || host.endsWith('.' + main)); return { path: '/', sameSite: 'lax' as const, secure: !isLocal(host) && !/^127\.0\.0\.1(:|$)/.test(host), httpOnly: true, ...(under ? { domain: main } : {}) }; };
const keep = (c: C, host: string, key: string) => c.cookies.set(NAME(), key, { ...options(host), maxAge: DAYS * 86400 });
const read = (c: C, name: string) => { const v = c.cookies.get(name)?.value || ''; return /^[\w-]{43}$/.test(v) ? v : ''; };

/** Email a new code. It works only in the browser that asked, and takes the place of any older one there. */
export async function sendCode(c: C, host: string, email: string) {
  const ask = read(c, ASK()) || random(); c.cookies.set(ASK(), ask, { ...options(host), maxAge: 86400 });
  const code = String(randomInt(0, 1e6)).padStart(6, '0'), h = hash(email + ':' + code);
  const [mine] = await sql()`insert into auth.codes (email, ask, hash, expires_at) values (${email}, ${hash(ask)}, ${h}, now() + ${MINUTES} * interval '1 minute')
    on conflict (email, ask) do update set hash = excluded.hash, tries = 0, sent_at = now(), expires_at = excluded.expires_at where codes.sent_at < now() - interval '1 minute' returning 1`;
  if (!mine) throw new Oops('We just sent you a code. Wait a minute before you ask for another.');
  try { await emailNow('code-' + randomUUID(), email, 'Your Ladle sign-in code', `Type this code on the page you came from. It works for ${MINUTES} minutes.\n\n${code}\n\nIf you did not ask for this, ignore it. Nobody can sign in without the code.`, code); } catch (e: any) {
    // Nothing arrived, so nobody has to wait a minute before trying again.
    await sql()`delete from auth.codes where email = ${email} and hash = ${h}`;
    // An address that cannot exist is a typing mistake, not something for the owner to fix.
    if (!/^4(00|22) .*(invalid|not valid).*\bto\b|^4(00|22) .*\bto\b.*(invalid|not valid)/is.test(String(e?.message))) await broke('Sign-in email', e);
    throw new Oops('The code did not send. Check the address and try again.');
  }
}

/** Check a code. Each one works once. Returns the cook's id when this person has a kitchen. */
export async function useCode(c: C, host: string, email: string, code: string) {
  const ask = hash(read(c, ASK()));
  const [r] = await sql()`update auth.codes set tries = tries + 1 where email = ${email} and ask = ${ask} and expires_at > now() and tries < ${TRIES} returning hash`;
  const good = !!r && timingSafeEqual(Buffer.from(r.hash), Buffer.from(hash(email + ':' + code))), key = random();
  const chef = good && await change(async tx => {
    const [mine] = await tx`delete from auth.codes where email = ${email} and ask = ${ask} and hash = ${r.hash} returning 1`; if (!mine) return false;
    const [u] = await tx`insert into auth.users (email) values (${email}) on conflict (email) do update set email = excluded.email returning id`;
    await tx`insert into auth.sessions (hash, user_id, expires_at) values (${hash(key)}, ${u.id}, now() + ${DAYS} * interval '1 day')`;
    const [k] = await tx`select id from chefs where user_id = ${u.id}`; return { id: k?.id as string | undefined };
  });
  if (!chef) throw new Oops('That code did not work. Check it, or ask for a new one here.');
  keep(c, host, key); return chef.id;
}

/** Who this browser is signed in as. Someone who keeps coming back stays signed in. */
export async function whoIs(c: C, host: string, stay: boolean) {
  const key = read(c, NAME()); if (!key) return null;
  const [u] = await sql()`select u.id, u.email, k.id as chef, s.seen_at < now() - interval '1 day' as old from auth.sessions s join auth.users u on u.id = s.user_id left join chefs k on k.user_id = u.id where s.hash = ${hash(key)} and s.expires_at > now()`;
  if (!u) return null;
  if (u.old && stay) { await sql()`update auth.sessions set seen_at = now(), expires_at = now() + ${DAYS} * interval '1 day' where hash = ${hash(key)}`; keep(c, host, key); }
  return { user: { id: u.id as string, email: u.email as string }, chefId: (u.chef as string) ?? null };
}
export async function signOut(c: C, host: string) {
  const key = read(c, NAME()); if (key) await sql()`delete from auth.sessions where hash = ${hash(key)}`;
  c.cookies.delete(NAME(), options(host));
}
