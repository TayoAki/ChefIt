import test, { after, before } from 'node:test'; import assert from 'node:assert/strict';
import { sql, person, kitchen, quoted, booked, ask, ok, BASE, tag, row, uid, today, inDays, door } from './lib.mjs';
let a, b, ann, bob, job; after(() => sql.end());
before(async () => { [a, b, ann, bob] = await Promise.all([kitchen('ada'), kitchen('ben'), person('ann'), person('bob')]); job = (await booked(ann, a, { notes: 'Ring the side bell' })).id; });
const anon = door(null);
const TABLES = ['bookings', 'booking_private', 'chef_private', 'chef_pay', 'menu_costs', 'recipes', 'receipts', 'messages', 'payments', 'agreements', 'profiles', 'outbox', 'stripe_events', 'usage', 'chef_dates', 'order_days', 'tries', 'phones', 'sms_stop', 'reports', 'problems', 'auth.users', 'auth.codes', 'auth.sessions'];

test('a stranger sees no private table', async () => { for (const t of TABLES) { const r = await anon(t + '?select=*'), x = r.body; assert.ok(!Array.isArray(x) || !x.length, `${t} leaks to strangers: ${JSON.stringify(x).slice(0, 200)}`); } });
test('another client sees nothing of this booking', async () => { for (const [t, k] of [['bookings', 'id'], ['messages', 'booking_id'], ['payments', 'booking_id'], ['agreements', 'booking_id'], ['booking_private', 'booking_id']]) { const r = await bob.rest(`${t}?${k}=eq.${job}`); assert.ok(!r.body?.length, t + ' leaks'); } });
test('another chef sees nothing of this kitchen', async () => { ok(await a.act('receipt', { store: 'Market', total: 20, cat: 'Groceries', date: today(), photo: '', parts: [] })); assert.equal((await a.rest('receipts')).body.length, 1); for (const t of ['bookings', 'booking_private', 'chef_private', 'chef_pay', 'menu_costs', 'recipes', 'receipts', 'payments']) { const r = await b.rest(`${t}?select=*`); assert.ok(!JSON.stringify(r.body).includes(a.chef), t + ' leaks'); } });
test('the client never sees the chef’s costs, drafts or phone', async () => {
  for (const t of ['booking_private', 'chef_private', 'recipes', 'receipts']) { const r = await ann.rest(t + '?select=*'); assert.ok(!r.body?.length, t + ' leaks to the client'); }
  ok(await a.act('saveq', { id: job, q: { price: 777, note: 'SECRET-DRAFT' } })); const s = JSON.stringify(await ann.page('/bookings/' + job)).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\d{4}-\d\d-\d\dT[\d:.]+/g, ''); /* random ids and clock times can hold any digits */ for (const w of ['SECRET-DRAFT', '777', '"draft"', '"target"', '"ing"', '"miles"', '"mins"', '"gest"', '"cover"']) assert.ok(!s.includes(w), 'client page has ' + w); ok(await a.act('dropq', { id: job }));
});
test('nobody can write to the database directly', async () => {
  const tries = [['bookings?id=eq.' + job, 'PATCH', { status: 'done' }], ['payments', 'POST', { booking_id: job, chef_id: a.chef, kind: 'deposit', cents: 1, method: 'x', status: 'received' }], ['chefs?id=eq.' + a.chef, 'PATCH', { approved: true, from_cents: 1 }], ['messages', 'POST', { booking_id: job, by: 'chef', body: 'x' }], ['agreements?booking_id=eq.' + job, 'DELETE', null], ['tax_rates', 'POST', { area: 'atlF', from_date: '2030-01-01', to_date: '2030-02-01', rate: 4 }], ['reviews', 'POST', { booking_id: job, chef_id: a.chef, stars: 5, name: 'x' }]];
  for (const who of [ann, a, bob]) for (const [q, method, d] of tries) { const r = await who.rest(q, { method, body: d && JSON.stringify(d) }); assert.ok(r.status >= 400, `${method} ${q} gave ${r.status} ${JSON.stringify(r.body)}`); }
  assert.equal((await row(job)).status, 'booked');
});
test('the app refuses other people’s bookings on every action', async () => {
  const acts = ['approve', 'change', 'cancel', 'pay', 'sent', 'review', 'msg', 'seen', 'saveq', 'menufor', 'dropq', 'sendq', 'editjob', 'permit', 'hand', 'decline', 'repeat', 'archive', 'conf', 'notcome', 'rec', 'paylink', 'refunded', 'done', 'hrs', 'true', 'label', 'check', 'visit', 'resetg', 'aicheck', 'unrec', 'giveback', 'endplan'];
  const args = { id: job, name: 'Bob B', allergies: true, total: 1, text: 'hi', back: 0, kind: 'balance', amount: 5, stars: 5, date: today(), guests: 2, k: 'food', v: 'host', state: 'ok', on: true, link: '', to: a.chef, side: undefined }, before = JSON.stringify(await row(job));
  for (const x of acts) for (const [who, side] of [[bob, 'client'], [b, 'chef']]) { const r = await who.act(x, { ...args, side, ...(x === 'permit' ? {} : x === 'label' ? { k: 'x' } : x === 'check' ? { k: 'r_shop0' } : {}) }); assert.ok(r.status >= 400, `${x} let a stranger in: ${JSON.stringify(r).slice(0, 200)}`); }
  assert.equal(JSON.stringify(await row(job)), before); const msgs = await sql`select body from messages where booking_id = ${job} and body = 'hi'`; assert.equal(msgs.length, 0);
});
test('a client cannot use the chef side of their own booking', async () => { for (const x of ['conf', 'done', 'sendq', 'rec', 'decline']) assert.ok((await ann.act(x, { id: job, amount: 5, q: {} })).status >= 400, x); });
test('only the owner reaches owner tools', async () => { for (const who of [ann, a]) for (const x of ['openchef', 'domain', 'saverates', 'droprates', 'delreview']) assert.equal((await who.act(x, { id: a.chef, on: true, slug: 'zzz', from: today(), to: inDays(3) })).status, 403, x); const p = await a.page('/owner'); assert.ok(p.go || p.view !== 'owner'); });
test('pages for other people’s bookings are not there', async () => { for (const [who, u] of [[bob, '/bookings/' + job], [b, '/kitchen/jobs/' + job], [bob, `/bookings/${job}/chat`], [b, '/kitchen/inbox/' + job], [b, '/kitchen/menus/' + a.dinner], [b, '/kitchen/recipes/' + a.recipe]]) { const s = JSON.stringify(await who.page(u)); assert.ok(!s.includes('Ring the side bell') && !s.includes('1 Test St') && !s.includes('chicken thighs'), u); } });
test('requests from other sites are refused', async () => { const r = await ann.go('/api/do', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'text/plain' }, body: JSON.stringify({ action: 'cancel', args: { id: job, back: 0 } }) }); assert.equal(r.status, 403); });
test('a chef waiting for approval is not public, cannot be booked and cannot send quotes', async () => {
  await sql`update chefs set approved = false where id = ${b.chef}`; const r = await anon('chefs?slug=eq.' + b.slug); assert.deepEqual(r.body, []); assert.deepEqual((await anon('menus?chef_id=eq.' + b.chef)).body, []);
  assert.ok((await bob.act('book', ask(b))).status >= 400); assert.ok(!(await (await fetch(BASE + '/')).text()).includes(`ben ${tag}`)); await sql`update chefs set approved = true where id = ${b.chef}`;
});
test('a hidden menu stays off the public site', async () => { ok(await b.act('menu', { id: b.prep, name: 'HIDDENMENU', service: 'prep', price: 20, desc: '', hidden: true, recipeIds: [b.recipe], img: '', photo: '' })); assert.ok(!(await (await fetch(BASE + '/chefs/' + b.slug)).text()).includes('HIDDENMENU')); assert.deepEqual((await anon('menus?id=eq.' + b.prep)).body, []); });
test('each chef’s own address shows only their menus', async () => {
  const get = async s => { const u = new URL(BASE); return (await fetch(`http://127.0.0.1:${u.port}/`, { headers: { host: `${s}.${u.host}` } }).catch(() => null)); };
  const raw = s => new Promise((res, rej) => import('node:http').then(h => { const u = new URL(BASE); h.get({ host: '127.0.0.1', port: u.port, path: '/', headers: { host: `${s}.${u.host}` } }, r => { let t = ''; r.on('data', c => t += c).on('end', () => res(t)); }).on('error', rej); })); void get;
  const [x, y] = await Promise.all([raw(a.slug), raw(b.slug)]); assert.ok(x.includes(`ada ${tag}`) && !x.includes(`ben ${tag}`) && !x.includes(b.dinner)); assert.ok(y.includes(`ben ${tag}`) && !y.includes(a.dinner)); assert.match(await raw('nobody-here'), /not here|No chef|not/i);
});
test('the privacy rules let the right people in', async () => {
  const n = async (p, q) => (await p.rest(q)).body.length, at = `?booking_id=eq.${job}`;
  for (const p of [ann, a]) { assert.equal(await n(p, 'bookings?id=eq.' + job), 1); assert.equal(await n(p, 'agreements?select=id,name&booking_id=eq.' + job), 1); assert.equal(await n(p, 'payments' + at), 1); }
  assert.equal(await n(a, 'booking_private' + at), 1); assert.equal(await n(a, 'chef_private'), 1); assert.ok(await n(a, 'recipes') >= 1); assert.equal(await n(ann, 'chef_pay'), 1); assert.equal((await anon('chefs?slug=eq.' + a.slug)).body.length, 1);
});
test('nobody signed in can read sign-in codes or sessions', async () => { for (const t of ['auth.users', 'auth.codes', 'auth.sessions', 'auth.migrations']) for (const p of [ann, a]) assert.equal((await p.rest(t)).status, 403, t); });
test('text from people is escaped', async () => { const id = await quoted(bob, a, { date: inDays(41), name: '<img src=x onerror=alert(1)>', notes: '</script><script>alert(2)</script>' }); for (const u of ['/kitchen/jobs/' + id, '/kitchen/inbox/' + id]) { const t = (await (await a.go(u)).text()).replace(/"[^"]*"/g, '""'); for (const bad of ['<img src=x', '<script>alert(2)']) assert.ok(!t.includes(bad), u + ' ' + t.slice(Math.max(0, t.indexOf(bad) - 120), t.indexOf(bad) + 60)); } });
