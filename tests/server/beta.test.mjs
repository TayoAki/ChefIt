/* What an open test needs: ways to tell us, and us finding out by ourselves. */
import test, { after, before } from 'node:test'; import assert from 'node:assert/strict';
import { sql, person, ok, BASE, tag } from './lib.mjs';
let ann, own; after(() => sql.end()); before(async () => { [ann, own] = await Promise.all([person('bea'), person('owner', 'owner@example.com')]); });
const post = (path, body, h = {}) => fetch(BASE + path, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', 'x-real-ip': 'beta-' + tag, ...h }, body: JSON.stringify(body) }), say = (args, h) => post('/api/do', { action: 'report', args, path: '/help' }, h).then(async r => ({ status: r.status, ...await r.json() }));
const mails = key => sql`select * from outbox where dedupe like ${key}`;

test('anyone can report a problem, and the owner hears of it', async () => {
  ok(await say({ text: 'The button did nothing ' + tag, email: `out-${tag}@example.com`, page: '/chefs/nia', device: 'Phone' }));
  ok(await ann.act('report', { text: 'My order is gone ' + tag, email: 'someone@else.com', page: '/bookings?x=1' }, '/help'));
  const rs = await sql`select * from reports where body like ${'%' + tag} order by id`; assert.equal(rs.length, 2); assert.deepEqual([rs[0].email, rs[0].page, rs[0].user_id], [`out-${tag}@example.com`, '/chefs/nia', null]);
  assert.deepEqual([rs[1].email, rs[1].page, rs[1].user_id], [ann.email, '', ann.id], 'a signed-in person cannot pose as another');
  const [m] = await mails(`report:${rs[0].id}:%`); assert.equal(m.recipient, 'owner@example.com'); assert.match(m.body, /The button did nothing/);
  assert.match((await say({ text: ' ' })).error, /what went wrong/); assert.match((await say({ text: 'Hello there', email: 'nope' })).error, /email/);
  const w = (await own.page('/owner')).state.watch; assert.ok(w.said.some(r => r.body.includes('The button did nothing ' + tag)));
  assert.match((await ann.act('sorted', { what: 'report', id: rs[0].id })).error, /owner/); ok(await own.act('sorted', { what: 'report', id: String(rs[0].id) }, '/owner')); assert.equal((await sql`select sorted from reports where id = ${rs[0].id}`)[0].sorted, true);
  assert.equal((await ann.page('/owner')).view, 'gone'); await sql`update reports set sorted = true where body like ${'%' + tag}`;
});
test('reports cannot flood in', async () => {
  const h = { 'x-real-ip': 'flood-' + tag }, r = []; for (let i = 0; i < 8; i++) r.push((await say({ text: 'Flood ' + i + tag }, h)).status); assert.deepEqual(r, [200, 200, 200, 200, 200, 200, 429, 429]); await sql`delete from reports where body like ${'Flood %' + tag}`;
});
test('reports and problems stay private', async () => {
  for (const t of ['reports', 'problems']) { const r = await ann.rest(t + '?select=*'); assert.ok(r.status >= 400, t); }
});
test('a script error is saved once, without personal details, and emailed once a day', async () => {
  const go = () => post('/api/oops', { page: '/bookings/3f2b8a44-1111-4222-8333-123456789abc', message: `x-${tag} is not a function for jo@example.com, 404-555-0199, id 3f2b8a44-1111-4222-8333-123456789abc /a?email=jo` });
  for (let i = 0; i < 3; i++) assert.equal((await go()).status, 204);
  const ps = await sql`select * from problems where message like ${'x-' + tag + '%'}`; assert.equal(ps.length, 1); assert.equal(ps[0].count, 3); assert.deepEqual([ps[0].place, ps[0].page, ps[0].browser], ['Browser', '/bookings/[id]', true]); assert.doesNotMatch(ps[0].message, /jo@|0199|3f2b8a44|email=/);
  assert.ok((await mails(`problem:${ps[0].key}:%`)).length <= 1);
  ok(await own.act('sorted', { what: 'problem', id: ps[0].key }, '/owner')); assert.ok(!(await own.page('/owner')).state.watch.bugs.some(b => b.key === ps[0].key)); await go(); assert.ok((await own.page('/owner')).state.watch.bugs.some(b => b.key === ps[0].key), 'it comes back if it happens again');
  await sql`delete from problems where key = ${ps[0].key}`;
  assert.equal((await fetch(BASE + '/api/oops', { method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}' })).status, 403); assert.equal((await post('/api/oops', 'junk')).status, 204);
});
test('browser errors cannot use up the emails', async () => {
  const day = (await sql`select (now() at time zone 'America/New_York')::date::text as d`)[0].d; await sql`delete from usage where what = 'browser mail'`; const n0 = (await mails('problem:%')).length;
  for (let i = 0; i < 13; i++) await post('/api/oops', { page: '/', message: 'cap ' + 'abcdefghijklm'[i] + tag }, { 'x-real-ip': `cap${i}-${tag}` }); assert.equal((await mails('problem:%')).length - n0, 2, day);
  assert.equal((await sql`select 1 from problems where message like ${'cap _' + tag}`).length, 13); await sql`delete from problems where message like ${'cap _' + tag}`; await sql`delete from usage where what = 'browser mail'`;
});
test('a bad address is refused quietly', async () => {
  for (const p of ['//', '//evil.example/x', 'http://x', '/\\\\[']) { const r = await ann.go('/api/page?path=' + encodeURIComponent(p)); assert.ok(r.status < 500, p + r.status); } assert.equal((await ann.act('msg', {}, '//')).status, 404); assert.equal((await sql`select 1 from problems where message like '%Invalid URL%' and last_at > now() - interval '1 minute'`).length, 0);
});
test('report emails stop for the day, reports do not', async () => {
  const what = 'report mail', day = (await sql`select day::text as d, count from usage where what = ${what}`)[0]; await sql`update usage set count = 30 where what = ${what}`; const p = await person('capper'); ok(await p.act('report', { text: 'After the cap ' + tag }, '/help')); const [r] = await sql`select id from reports where body = ${'After the cap ' + tag}`; assert.ok(r); assert.equal((await mails(`report:${r.id}:%`)).length, 0); await sql`update usage set count = ${day.count} where what = ${what}`; await sql`delete from reports where id = ${r.id}`;
});
test('the health check and the timed job answer', async () => {
  const r = await fetch(BASE + '/api/health'); assert.equal(r.status, 200); assert.equal(await r.text(), 'ok'); const c = await fetch(BASE + '/api/cron', { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } }); assert.equal(c.status, 200);
});
test('the beta label, the address and the help page show', async () => {
  const get = async p => (await fetch(BASE + p)).text(); assert.match(await get('/'), /id="beta"/); const help = await get('/help'); assert.match(help, /help@example\.com/); assert.match(help, /Ladle is in beta/); assert.match(await get('/privacy'), /mailto:help@example\.com/); assert.match(await get('/terms'), /This is a beta/);
});
