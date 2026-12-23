/* Signing in: codes that arrive by email, and the cookie that follows. */
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http';
import { sql, person, kitchen, giveCode, hash, BASE, tag, COOKIE, ASK, BROWSER, until } from './lib.mjs';
const MAIL = process.env.MAILPIT_URL, ip = () => `192.0.2.${Math.floor(Math.random() * 250)}-${Math.random()}`; after(() => sql.end());
const post = async (body, h = {}) => { const r = await fetch(BASE + '/api/signin', { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', 'x-real-ip': ip(), cookie: `${ASK}=${BROWSER}`, ...h }, body: JSON.stringify(body) }); return { status: r.status, cookie: r.headers.getSetCookie().find(x => x.startsWith(COOKIE + '=')) || '', ...await r.json() }; };
const me = async cookie => (await (await fetch(BASE + '/api/page?path=/account', { headers: { cookie: cookie.split(';')[0] } })).json()).state?.user ?? null;
const inbox = async to => { for (let i = 0; i < 40; i++) { const x = (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:"' + to + '"')}`)).json()).messages; if (x.length) return Promise.all(x.map(async m => (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json())); await new Promise(r => setTimeout(r, 100)); } return []; };
const mail = n => `${n}-${tag}@example.com`;

test('a code arrives by email and signs the person in', async () => {
  const email = mail('new'); assert.equal((await post({ email: '  ' + email.toUpperCase() + ' ' })).sent, true); const [m] = await inbox(email), code = m.Text.match(/\b\d{6}\b/)[0]; assert.ok(m.HTML.includes(code) && !m.Subject.includes(code));
  assert.equal((await sql`select 1 from auth.users where email = ${email}`).length, 0, 'nobody is added before the code is used');
  const r = await post({ email, code }); assert.equal(r.ok, true); assert.match(r.cookie, /^ladle_\w{6}=[\w-]{43};/); assert.match(r.cookie, /HttpOnly/i); assert.match(r.cookie, /SameSite=Lax/i); assert.match(r.cookie, /Max-Age=5184000/i); assert.equal((await me(r.cookie)).email, email);
});
test('a code works once, even when used twice at the same moment', async () => {
  const email = mail('twice'); await giveCode(email, '111222'); const rs = await Promise.all(Array.from({ length: 6 }, () => post({ email, code: '111222' }))); assert.equal(rs.filter(r => r.ok).length, 1); assert.equal((await post({ email, code: '111222' })).status, 400); assert.equal((await sql`select 1 from auth.sessions s join auth.users u on u.id = s.user_id where u.email = ${email}`).length, 1);
});
test('wrong, old and other people’s codes are refused', async () => {
  const a = mail('mine'), b = mail('theirs'); await giveCode(a, '333444'); assert.equal((await post({ email: a, code: '333445' })).status, 400); assert.equal((await post({ email: b, code: '333444' })).status, 400);
  await giveCode(b, '555666', -1); const late = await post({ email: b, code: '555666' }); assert.equal(late.status, 400); assert.equal(late.cookie, ''); assert.equal((await post({ email: a, code: '333444' })).ok, true);
});
test('a code stops working after five wrong tries', async () => {
  const email = mail('guess'); await giveCode(email, '777888'); for (let i = 0; i < 5; i++) assert.equal((await post({ email, code: String(100000 + i) })).status, 400); assert.equal((await post({ email, code: '777888' })).status, 400);
});
test('a second code has to wait a minute, and takes the place of the first', async () => {
  const email = mail('again'); assert.equal((await post({ email })).sent, true); const [m] = await inbox(email), first = m.Text.match(/\b\d{6}\b/)[0]; assert.match((await post({ email })).error, /Wait a minute/); assert.equal((await inbox(email)).length, 1);
  await sql`update auth.codes set sent_at = now() - interval '2 minutes' where email = ${email}`; assert.equal((await post({ email })).sent, true); const find = async () => (await inbox(email)).map(x => x.Text.match(/\b\d{6}\b/)[0]).find(x => x !== first), second = await until(find, 'the second code'); { assert.equal((await post({ email, code: first })).status, 400); assert.equal((await post({ email, code: second })).ok, true); }
});
test('signing out ends it on the server too', async () => {
  const p = await person('leaver'), key = p.jar.get(COOKIE), cookie = COOKIE + '=' + key; assert.ok(await me(cookie)); const r = await p.go('/api/signin', { method: 'DELETE' }); assert.match(r.headers.getSetCookie()[0], /^ladle_\w{6}=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i); assert.equal(await me(cookie), null, 'the old cookie is dead');
});
test('made-up, old and stolen-from-the-database keys do nothing', async () => {
  const p = await person('keys'), key = p.jar.get(COOKIE); for (const x of ['', 'x', 'a'.repeat(43), hash(key), key + 'a', "' or 1=1 --"]) assert.equal(await me(COOKIE + '=' + encodeURIComponent(x)), null);
  const rows = await sql`select hash from auth.sessions where user_id = ${p.id}`; assert.deepEqual(rows.map(r => r.hash), [hash(key)]); assert.ok(!JSON.stringify(await sql`select * from auth.codes`).includes('246810'));
  await sql`update auth.sessions set expires_at = now() - interval '1 second' where user_id = ${p.id}`; assert.equal(await me(COOKIE + '=' + key), null);
});
test('someone who keeps coming back stays signed in', async () => {
  const p = await person('regular'), cookie = COOKIE + '=' + p.jar.get(COOKIE), left = async () => (await sql`select extract(epoch from expires_at - now()) / 86400 as d from auth.sessions where user_id = ${p.id}`)[0].d, load = () => fetch(BASE + '/account', { headers: { cookie } }); assert.equal((await load()).headers.getSetCookie().length, 0);
  await sql`update auth.sessions set seen_at = now() - interval '2 days', expires_at = now() + interval '5 days' where user_id = ${p.id}`; const r = await load(); assert.match(r.headers.getSetCookie()[0] || '', /^ladle_\w{6}=/); assert.ok(await left() > 59);
});
test('a sign-in is never set or read on a cook’s own domain, or from another site', async () => {
  const k = await kitchen('own'), d = `own-${tag}.example.net`; await sql`update chefs set domain = ${d} where id = ${k.chef}`; const u = new URL(BASE), cookie = COOKIE + '=' + k.jar.get(COOKIE);
  const t = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port: u.port, path: '/api/page?path=/', headers: { host: d, cookie } }, r => { let x = ''; r.on('data', c => x += c).on('end', () => ok({ x, set: r.headers['set-cookie'] })); }).on('error', no)); assert.equal(JSON.parse(t.x).state.user, null); assert.equal(t.set, undefined);
  assert.equal((await fetch(BASE + '/api/signin', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' })).status, 403);
});
test('a code works only in the browser that asked for it', async () => {
  const email = mail('place'); await giveCode(email, '909090'); for (const cookie of ['', `${ASK}=${'c'.repeat(43)}`]) assert.equal((await post({ email, code: '909090' }, { cookie })).status, 400);
  await giveCode(email, '101010', 10, 'c'.repeat(43)); assert.equal((await post({ email, code: '101010' })).status, 400); assert.equal((await post({ email, code: '909090' })).ok, true, 'someone else asking does not cancel mine');
});
test('odd characters in an address are refused quietly', async () => { for (const e of ['a\u0000b@example.com', 'a\nb@example.com', 'a@b@example.com', '']) assert.equal((await post({ email: e })).status, 400); });
