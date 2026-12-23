/* Problems found in review, each kept fixed by a test. */
import test, { after, before, beforeEach } from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http';
import Stripe from 'stripe';
import { sql, person, kitchen, signed, booked, quoted, ask, ok, row, inDays, today, addD, fakes, BASE, uid, totals, tag , giveCode, ASK, BROWSER } from './lib.mjs';
let c, e, ann, acct; after(() => sql.end());
const stripe = new Stripe('sk_test_x'), hook = (x, account = acct) => { const payload = JSON.stringify({ id: 'evt_' + uid(), object: 'event', account, ...x }); return fetch(BASE + '/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET }) } }); };
const pays = id => sql`select * from payments where booking_id = ${id} order by created_at, id`, refunds = async id => (await pays(id)).filter(p => p.kind === 'refund' && p.status !== 'failed').reduce((a, p) => a + p.cents, 0), C = x => Math.round(x * 100);
const card = async (id, kind, amount) => { const r = ok(await ann.act('pay', { id, kind, amount })); return r.url.split('/').pop(); }, land = async s => { const o = await fakes('/__paid', { id: s }); await hook({ type: 'checkout.session.completed', data: { object: o } }); return o; };
const raw = (host, path = '/', headers = {}, method = 'GET', body) => new Promise((res, rej) => { const u = new URL(BASE), q = http.request({ host: '127.0.0.1', port: u.port, path, method, headers: { host, ...headers } }, r => { let t = ''; r.on('data', x => t += x).on('end', () => res({ status: r.statusCode, to: r.headers.location, text: t, set: r.headers['set-cookie'] })); }); q.on('error', rej); q.end(body); });
const link = async p => { const r = ok(await p.act('connect')); await p.go(new URL(r.url).pathname); return (await sql`select stripe_account as a from chef_private where chef_id = ${p.chef}`)[0].a; };
const edit = (id, b, x) => c.act('editjob', { id, date: b.date, time: String(b.time).slice(0, 5), guests: b.guests, meals: b.meals, weeks: b.weeks, area: b.area, address: b.address, allergies: b.allergies, other: b.other, severe: b.severe, miles: '', ...x });
before(async () => { [c, e, ann] = await Promise.all([kitchen('kit'), kitchen('lou'), person('mia')]); acct = await link(c); });
let k = 0; beforeEach(async () => { ann = await person('mia' + ++k); });

test('codes cannot be guessed or sent without end', async () => {
  const email = `brute-${tag}@example.com`, ip = '203.0.113.' + Math.floor(Math.random() * 250), go = (body, h = {}) => fetch(BASE + '/api/signin', { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', 'x-real-ip': ip, ...h }, body: JSON.stringify(body) }).then(r => r.status);
  const seen = []; for (let i = 0; i < 12; i++) seen.push(await go({ email, code: '000000' })); assert.ok(seen.slice(0, 10).every(x => x === 400), seen.join()); assert.deepEqual(seen.slice(10), [429, 429]);
  // Guessing from many places never locks the real person out: their code still works in their browser.
  await giveCode(email, '135790'); const more = await Promise.all(Array.from({ length: 40 }, (_, i) => go({ email, code: String(200000 + i) }, { 'x-real-ip': `198.51.100.${i}-${tag}` }))); assert.ok(more.every(x => x === 400), more.join());
  assert.equal(await go({ email, code: '135790' }, { 'x-real-ip': 'home-' + tag, cookie: `${ASK}=${BROWSER}` }), 200);
  assert.equal((await sql`select 1 from tries where key like '%@%' or key like '%203.0%'`).length, 0);
});
test('a chef’s own domain never holds a sign-in', async () => {
  const d = `eat-${tag}.example.com`; await sql`update chefs set domain = ${d} where id = ${c.chef}`; const ck = { cookie: [...ann.jar].map(x => x.join('=')).join('; ') };
  const home = await raw(d, '/', ck); assert.equal(home.status, 200); assert.ok(home.text.includes('kit ' + tag)); assert.ok(!home.text.includes(ann.email));
  for (const p of ['/book', '/signin', '/bookings', '/kitchen']) { const r = await raw(d, p, ck); assert.ok(r.status >= 300 && r.status < 400, p + r.status); assert.ok(r.to.includes(`//${c.slug}.`) && r.to.endsWith(p), r.to); }
  assert.equal((await raw(d, '/api/signin', { origin: 'http://' + d, 'content-type': 'application/json' }, 'POST', '{"email":"a@example.com"}')).status, 404);
});
test('links work from a chef’s address too', async () => {
  const h = c.slug + '.' + new URL(BASE).host; assert.equal((await raw(h, '/chefs/' + c.slug)).to, '/'); const r = await raw(h, '/chefs/' + e.slug); assert.ok(r.to?.includes('//' + new URL(BASE).host + '/chefs/' + e.slug), r.to);
});
test('a stop to new bookings keeps the page for people with the link', async () => { await sql`update chefs set hidden = true where id = ${e.chef}`; const r = await raw(new URL(BASE).host, '/chefs/' + e.slug); await sql`update chefs set hidden = false where id = ${e.chef}`; assert.equal(r.status, 200); assert.match(r.text, /Not taking new bookings/); assert.match(r.text, /noindex/); });
test('the client cannot read the chef’s food cost', async () => { const id = await quoted(ann, c, { date: inDays(30) }), r = await ann.rest('bookings?select=quote&id=eq.' + id); assert.ok(r.body[0].quote.price); assert.ok(!('gest' in r.body[0].quote) && !('cover' in r.body[0].quote), JSON.stringify(r.body[0].quote)); });
test('a chef cannot book or review their own kitchen, and a removed review stays down', async () => {
  assert.match((await c.act('book', ask(c))).error, /own kitchen/); const x = await booked(ann, c, { date: inDays(1) }); await sql`update bookings set date = ${today()} where id = ${x.id}`; ok(await c.act('done', { id: x.id })); ok(await ann.act('review', { id: x.id, stars: 1, text: 'REMOVEME' }));
  await sql`update reviews set removed = true where booking_id = ${x.id}`; assert.ok(!(await raw(new URL(BASE).host, '/chefs/' + c.slug)).text.includes('REMOVEME')); assert.match((await ann.act('review', { id: x.id, stars: 1, text: 'again' })).error, /taken down/); assert.equal((await ann.rest('reviews?booking_id=eq.' + x.id)).body.length, 0);
});
test('a chef who takes over a request does not see the earlier chat', async () => {
  const a = ask(c, { date: inDays(31) }); ok(await ann.act('book', a)); ok(await c.act('msg', { id: a.id, text: 'OLDCHAT', side: 'chef' })); ok(await c.act('hand', { id: a.id, to: e.chef })); ok(await e.act('msg', { id: a.id, text: 'NEWCHAT', side: 'chef' }));
  const p = JSON.stringify(await e.page('/kitchen/inbox/' + a.id)); assert.ok(p.includes('NEWCHAT') && !p.includes('OLDCHAT')); assert.ok(!JSON.stringify((await e.rest('messages?booking_id=eq.' + a.id)).body).includes('OLDCHAT')); const m = JSON.stringify(await ann.page(`/bookings/${a.id}/chat`)); assert.ok(m.includes('OLDCHAT') && m.includes('NEWCHAT'));
});
test('texts start only after the person types the code sent to their phone', async () => {
  const phone = '404-55' + String(10000 + Math.floor(Math.random() * 89999)), to = '+1' + phone.replace(/\D/g, ''), p = await person('ned'); assert.match(ok(await p.act('account', { name: 'Ned', phone, sms: true })).toast, /code/);
  const code = async () => (await sql`select body from outbox where recipient = ${to} order by created_at desc limit 1`)[0].body.match(/\d{6}/)[0]; const x = await code(); assert.equal((await p.page('/account')).state.confirm, to);
  assert.ok((await p.act('phonecode', { code: x === '111111' ? '222222' : '111111' })).error); const id = await quoted(p, c, { date: inDays(32), phone, sms: true }); assert.equal((await sql`select 1 from outbox where channel = 'sms' and recipient = ${to} and body like '%quote%'`).length, 0);
  ok(await p.act('phonecode', { code: await code() })); assert.equal((await p.page('/account')).state.confirm, ''); ok(await p.act('seen', { id, side: 'client' })); ok(await c.act('msg', { id, text: 'hello there', side: 'chef' })); assert.ok((await sql`select 1 from outbox where channel = 'sms' and recipient = ${to}`).length >= 2);
  const q = await person('oli'); ok(await q.act('account', { name: 'Oli', phone, sms: true })); for (let i = 0; i < 6; i++) await q.act('phonecode', { code: '000001' }); assert.match((await q.act('phonecode', { code: '000001' })).error, /run out/); assert.ok((await q.act('account', { name: 'O', phone: '+442071234567', sms: true })).error);
});
test('an allergy found after booking is always saved', async () => {
  const x = await booked(ann, c, { date: inDays(33) }), b = await row(x.id); await sql`update menus set dishes = jsonb_set(dishes, '{0,allergens}', '["milk"]') where id = ${c.dinner}`; await sql`update recipes set allergens = '{milk}' where id = ${c.recipe}`;
  const r = ok(await edit(x.id, b, { allergies: ['milk'], severe: true, guests: 12 })); await sql`update recipes set allergens = '{}' where id = ${c.recipe}`; await sql`update menus set dishes = jsonb_set(dishes, '{0,allergens}', '[]') where id = ${c.dinner}`;
  const y = await row(x.id); assert.deepEqual(y.allergies, ['milk']); assert.equal(y.severe, true); assert.equal(y.guests, b.guests, 'the deal waits'); assert.equal(y.status, 'booked'); assert.match(r.toast, /Allergies saved/); assert.ok((await sql`select 1 from outbox where dedupe like ${'food:' + x.id + ':%'} and recipient = ${ann.email}`).length);
});
test('adding an allergy that fits tells the client; taking one off asks them again', async () => {
  const x = await booked(ann, c, { date: inDays(34) }), b = await row(x.id); ok(await edit(x.id, b, { allergies: ['peanuts'], address: '9 New Rd' })); let y = await row(x.id); assert.equal(y.status, 'booked'); assert.deepEqual(y.allergies, ['peanuts']); assert.equal(y.address, '9 New Rd');
  ok(await edit(x.id, y, { allergies: [] })); y = await row(x.id); assert.equal(y.status, 'quoted'); assert.match((await sql`select body from messages where booking_id = ${x.id} order by created_at desc limit 1`)[0].body, /Allergies on file: none/);
});
test('a card page left open cannot take the money twice', async () => {
  const { id, t } = await signed(ann, c, { date: inDays(35) }), s = await card(id, 'deposit'); ok(await c.act('rec', { id, kind: 'deposit', amount: t.total, method: 'Cash' })); assert.equal((await fakes('/__log?p=' + s)).filter(x => /expire/.test(x.path)).length, 1);
  await land(s); assert.equal(await refunds(id), C(t.dep)); const f = (await pays(id)).find(p => p.kind === 'refund'); assert.equal(f.status, 'received', 'back to the card'); const after = await totals(ann, id); assert.equal(after.due, 0); assert.equal(after.paid, t.total);
  assert.match((await c.act('rec', { id, kind: 'balance', amount: 5, method: 'Cash' })).error, /paid in full/); assert.match((await ann.act('sent', { id, kind: 'balance', amount: 5, method: 'Cash' })).error, /nothing left/);
});
test('groceries that cost less than the estimate send the difference back', async () => {
  const id = await quoted(ann, c, { date: inDays(36) }); ok(await c.act('change', { id }).then(() => ann.act('change', { id, text: 'at cost please' }))); ok(await c.act('sendq', { id, q: { gmode: 'cost', gest: 300 } })); const t = await totals(ann, id); ok(await ann.act('approve', { id, name: 'Mia', allergies: true, total: t.total })); ok(await c.act('rec', { id, kind: 'balance', amount: t.total, method: 'Cash' }));
  ok(await c.act('receipt', { store: 'Market', total: 100, cat: 'Groceries', date: today(), photo: '', parts: [{ jobId: id, amt: 100 }] })); const r = await c.act('true', { id }); ok(r); const n = await totals(ann, id); assert.ok(n.total < t.total); assert.equal(await refunds(id), C(t.total) - C(n.total)); assert.equal(n.due, 0);
});
test('a payment recorded by mistake can be undone', async () => { const { id, t } = await signed(ann, c, { date: inDays(37) }); ok(await c.act('rec', { id, kind: 'deposit', amount: t.dep, method: 'Zelle' })); assert.equal((await row(id)).status, 'booked'); const [p] = await pays(id); ok(await c.act('unrec', { id, pay: p.id })); assert.equal((await row(id)).status, 'approved'); assert.equal((await totals(ann, id)).paid, 0); assert.ok((await c.act('unrec', { id, pay: p.id })).error); });
test('a client who cancels late with a bank payment on its way still forfeits only the deposit', async () => {
  const { id, t } = await signed(ann, c, { date: inDays(3) }), s = await card(id, 'deposit'), o = await fakes('/__paid', { id: s, status: 'unpaid' }); await hook({ type: 'checkout.session.completed', data: { object: o } }); ok(await ann.act('cancel', { id, back: 0 })); await hook({ type: 'checkout.session.async_payment_succeeded', data: { object: { ...o, payment_status: 'paid' } } });
  assert.equal(await refunds(id), 0); assert.equal((await totals(ann, id)).paid, t.dep); const y = await signed(ann, c, { date: inDays(3) }), z = await card(y.id, 'deposit'); ok(await ann.act('cancel', { id: y.id, back: 0 })); await land(z); assert.equal(await refunds(y.id), C(y.t.dep), 'a page that was only open goes back in full');
});
test('a meal prep plan can end part way', async () => {
  const x = await signed(ann, c, { service: 'prep', menuId: c.prep, date: inDays(40), guests: 4, meals: 5, weeks: 4 }); ok(await c.act('rec', { id: x.id, kind: 'balance', amount: x.t.total, method: 'Cash' })); assert.ok((await c.act('endplan', { id: x.id, weeks: 0 })).error);
  const start = inDays(-8); await sql`update chef_dates set date = date - 48 where booking_id = ${x.id}`; await sql`update bookings set date = ${start} where id = ${x.id}`; assert.match((await c.act('decline', { id: x.id })).error, /started/); assert.equal((await c.act('endplan', { id: x.id, weeks: 3 })).status, 409); ok(await c.act('endplan', { id: x.id, weeks: 2 }));
  const b = await row(x.id), t = await totals(ann, x.id); assert.equal(b.status, 'done'); assert.equal(b.weeks, 2); assert.equal(await refunds(x.id), C(x.t.total) - C(t.total)); assert.equal(t.due, 0); assert.deepEqual((await sql`select date from chef_dates where booking_id = ${x.id}`).map(d => d.date).filter(d => d >= addD(start, 14)), []);
});
test('money given back after the meal is not asked for again', async () => { const x = await booked(ann, c, { date: inDays(38) }); ok(await c.act('rec', { id: x.id, kind: 'balance', amount: Math.round((x.t.total - x.t.dep) * 100) / 100, method: 'Cash' })); assert.ok((await c.act('giveback', { id: x.id, amount: x.t.total + 1 })).error); ok(await c.act('giveback', { id: x.id, amount: 50 })); const t = await totals(ann, x.id); assert.equal(t.due, 0); assert.equal(await refunds(x.id), 5000); });
test('groceries at cost grow with the guest count', async () => { const id = await quoted(ann, c, { date: inDays(39), guests: 8 }); ok(await ann.act('change', { id, text: 'at cost' })); ok(await c.act('sendq', { id, q: { gmode: 'cost', gest: 200 } })); const t = await totals(ann, id); ok(await ann.act('approve', { id, name: 'Mia', allergies: true, total: t.total })); ok(await edit(id, await row(id), { guests: 12 })); assert.equal((await row(id)).quote.gest, 30000); });
test('a recipe on a live booking cannot be deleted', async () => { await quoted(ann, c, { date: inDays(41) }); assert.match((await c.act('bin', { what: 'recipes', id: c.recipe })).error || '', /menu for/); });
test('a new menu brings its own food cost, and the chef can say who buys the food', async () => { const a = ask(c, { date: inDays(42), food: 'host' }); ok(await ann.act('book', a)); ok(await c.act('menufor', { id: a.id, menuId: c.dinner })); ok(await c.act('saveq', { id: a.id, q: {}, food: 'chef' })); assert.equal((await row(a.id)).food, 'host'); ok(await c.act('sendq', { id: a.id, q: {}, food: 'chef' })); assert.equal((await row(a.id)).food, 'chef'); });
test('a refund the bank sends back reaches both sides', async () => {
  const { id, t } = await signed(ann, c, { date: inDays(43) }); await land(await card(id, 'deposit')); ok(await ann.act('cancel', { id, back: t.dep })); const f = (await pays(id)).find(p => p.kind === 'refund'); assert.equal(f.status, 'received'); await hook({ type: 'refund.failed', data: { object: { id: f.stripe_refund } } }); const g = (await pays(id)).find(p => p.kind === 'refund'); assert.equal(g.status, 'pending'); assert.equal((await sql`select 1 from outbox where dedupe like ${'bounce:%' + f.id + '%'}`).length, 2); ok(await c.act('refunded', { id })); assert.equal((await pays(id)).find(p => p.kind === 'refund').status, 'received');
});
test('a chef who removes Ladle in Stripe stops taking cards and can connect again', async () => {
  const a = await link(e); assert.equal((await sql`select card from chef_pay where chef_id = ${e.chef}`)[0].card, true); await hook({ type: 'account.application.deauthorized', data: { object: { id: 'ca_x' } } }, a); assert.equal((await sql`select card from chef_pay where chef_id = ${e.chef}`)[0].card, false); assert.ok((await sql`select 1 from outbox where dedupe like ${'unlinked:' + e.chef + '%'}`).length); const b = await link(e); assert.ok(b && b !== a);
});
test('an alert that is too late to help is not sent', async () => { const key = 'late:' + uid(); await sql`insert into outbox (dedupe, channel, recipient, body, expires_at) values (${key}, 'sms', '+14045550123', 'On my way', now() - interval '1 minute')`; await fetch(BASE + '/api/cron', { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } }); assert.equal((await sql`select status from outbox where dedupe = ${key}`)[0].status, 'failed'); });

/* The second look, at the fixes themselves. */
const cron = () => fetch(BASE + '/api/cron?all', { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } });
test('a refund on an account that is gone is handed to the chef', async () => {
  const f = await kitchen('pam'), old = await link(f), { id, t } = await signed(ann, f, { date: inDays(44) }); await land2(old, id); await hook({ type: 'account.application.deauthorized', data: { object: { id: 'ca_x' } } }, old); await fakes('/__mode', { lost: [old] }); ok(await ann.act('cancel', { id, back: t.dep }));
  const r = (await pays(id)).find(p => p.kind === 'refund'); assert.equal(r.status, 'pending'); assert.equal(r.stripe_intent, null); assert.equal((await sql`select 1 from outbox where dedupe like ${'byhand:' + r.id + '%'}`).length, 1); ok(await f.act('refunded', { id })); assert.equal((await pays(id)).find(p => p.kind === 'refund').status, 'received');
});
const land2 = async (account, id) => { const s = await card(id, 'deposit'), o = await fakes('/__paid', { id: s }); await hook({ type: 'checkout.session.completed', data: { object: o } }, account); assert.equal((await row(id)).status, 'booked'); };
test('a plan that has started keeps its signed deal, but takes a new allergy', async () => {
  const x = await signed(ann, c, { service: 'prep', menuId: c.prep, date: inDays(45), guests: 4, meals: 5, weeks: 4 }); ok(await c.act('rec', { id: x.id, kind: 'balance', amount: x.t.total, method: 'Cash' })); await sql`update chef_dates set date = date - 54 where booking_id = ${x.id}`; await sql`update bookings set date = ${inDays(-9)} where id = ${x.id}`;
  let b = await row(x.id); assert.match((await edit(x.id, b, { guests: 5 })).error, /already started/); ok(await edit(x.id, b, { allergies: ['sesame'] })); b = await row(x.id); assert.equal(b.status, 'booked'); assert.deepEqual(b.allergies, ['sesame']); ok(await c.act('endplan', { id: x.id, weeks: 2 }));
});
test('money given back lowers profit, keeps the booking and does not stop the balance reminder', async () => {
  const x = await booked(ann, c, { date: inDays(2) }); ok(await c.act('giveback', { id: x.id, amount: 100 })); let b = await row(x.id); ok(await edit(x.id, b, { time: '19:15' })); const t = await totals(ann, x.id); ok(await ann.act('approve', { id: x.id, name: 'Mia', allergies: true, total: t.total })); assert.equal((await row(x.id)).status, 'booked', 'not asked for the deposit again'); await cron(); assert.equal((await sql`select 1 from outbox where dedupe like ${'bal:' + x.id + '%:email'}`).length, 1);
  const { withState, job } = await import('../../src/core/state.js'), { profit } = await import('../../src/core/maths.js'), p = withState((await c.page('/kitchen/jobs/' + x.id)).state, () => profit(job(x.id))); assert.ok(p.given > 90 && p.given < 100, String(p.given));
});
test('each refund sent by hand is announced, and only what is owed shows as owed', async () => {
  const x = await booked(ann, c, { date: inDays(47) }); for (const amount of [20, 30]) { ok(await c.act('giveback', { id: x.id, amount })); const r = (await ann.page('/bookings/' + x.id)).state.d.jobs[x.id].refund; assert.equal(r.due, amount); ok(await c.act('refunded', { id: x.id })); } assert.equal((await sql`select 1 from outbox where dedupe like 'refunded:%:email' and recipient = ${ann.email}`).length, 2);
});
test('a tip refunded in Stripe does not lower the meal', async () => { const x = await booked(ann, c, { date: inDays(50) }); await sql`update bookings set date = ${today()} where id = ${x.id}`; ok(await c.act('done', { id: x.id })); const before = await totals(ann, x.id), o = await land(await card(x.id, 'tip', 50)); await hook({ type: 'charge.refunded', data: { object: { payment_intent: o.payment_intent, amount_refunded: 5000 } } }); const t = await totals(ann, x.id); assert.equal(t.due, before.due); assert.equal(t.tip, 0); });
test('running out of phone codes does not lose the rest of the form', async () => {
  const p = await person('quin'), phone = n => `404-55${tag.charCodeAt(0) % 10}-${1000 + n * 7 + Math.floor(Math.random() * 900)}`; let r; for (let i = 0; i < 6; i++) r = ok(await p.act('account', { name: 'Quin ' + i, phone: phone(i), sms: true })); assert.match(r.toast, /tomorrow/); assert.equal((await sql`select name from profiles where user_id = ${p.id}`)[0].name, 'Quin 5');
  assert.ok((await p.page('/account')).state.confirm); ok(await p.act('phoneagain', { off: true })); assert.equal((await p.page('/account')).state.confirm, ''); assert.equal((await sql`select sms_ok from profiles where user_id = ${p.id}`)[0].sms_ok, false);
});
test('a swap note for one allergy does not cover the next one', async () => {
  const x = await quoted(ann, c, { date: inDays(48) }); ok(await c.act('saveq', { id: x, q: {}, alOk: 'No dairy', blindOk: true })); ok(await edit(x, await row(x), { allergies: ['peanuts'] })); const [p] = await sql`select draft from booking_private where booking_id = ${x}`; assert.equal(p.draft.alOk, ''); assert.equal(p.draft.blindOk, false);
});
test('when the host buys the food, the quote does not bill or hold money for it', async () => {
  const a = ask(c, { date: inDays(49) }); ok(await ann.act('book', a)); ok(await c.act('saveq', { id: a.id, q: { gmode: 'cost', gest: 900 } })); ok(await c.act('permit', { id: a.id, k: 'food', v: 'host' })); ok(await c.act('sendq', { id: a.id, q: { gmode: 'cost', gest: 900 } })); const b = await row(a.id), t = await totals(ann, a.id); assert.equal(b.food, 'host'); assert.equal(b.quote.gmode, 'in'); assert.equal(t.sub, 830); assert.equal(t.dep, Math.round(t.total * 40) / 100);
});
test('ticks and label checks on a meal prep plan are for one week only', async () => {
  const x = await signed(ann, c, { service: 'prep', menuId: c.prep, date: inDays(58), guests: 4, meals: 5, weeks: 3 }); ok(await c.act('rec', { id: x.id, kind: 'balance', amount: x.t.total, method: 'Cash' })); const k = 'test_item_cup', see = async () => { const j = (await c.page('/kitchen/jobs/' + x.id)).state.d.jobs[x.id]; return { c: j.checks, l: j.labels }; };
  ok(await c.act('label', { id: x.id, k, state: 'ok' })); ok(await c.act('check', { id: x.id, k: 'r_shop0', on: true })); assert.deepEqual(await see(), { c: { ['g_' + k]: true, r_shop0: true }, l: { [k]: 'ok' } });
  ok(await c.act('visit', { id: x.id, date: inDays(58), on: true })); assert.deepEqual(await see(), { c: {}, l: {} }, 'a new week reads every label again');
  ok(await c.act('visit', { id: x.id, date: inDays(58), on: false })); assert.deepEqual((await see()).l, { [k]: 'ok' }, 'a visit ticked by mistake loses nothing');
  ok(await c.act('visit', { id: x.id, date: inDays(58), on: true })); ok(await c.act('check', { id: x.id, k: 'r_shop1', on: true })); assert.deepEqual(await see(), { c: { r_shop1: true }, l: {} }); ok(await c.act('label', { id: x.id, k, state: 'bad' })); assert.deepEqual(await see(), { c: { r_shop1: true, ['g_' + k]: false }, l: { [k]: 'bad' } });
  assert.match((await c.act('label', { id: x.id, k, state: 'ok', wks: { [x.id]: inDays(58) } })).error, /new week/); assert.match((await c.act('check', { id: x.id, k: 'r_shop0', on: true, wks: { [x.id]: inDays(58) } })).error, /new week/); assert.equal((await see()).l[k], 'bad');
  await sql`update booking_private set labels = ${sql.json({ [k]: 'ok' })}, checks = ${sql.json({ wk: inDays(58), r_shop0: true })} where booking_id = ${x.id}`; await sql`update bookings set date = ${inDays(59)} where id = ${x.id}`; assert.deepEqual(await see(), { c: {}, l: {} }, 'a moved plan reads every label again'); await sql`update bookings set date = ${inDays(58)} where id = ${x.id}`;
  ok(await c.act('resetg', { id: x.id })); assert.deepEqual(await see(), { c: {}, l: {} }); ok(await c.act('check', { id: x.id, k: 'r_shop0', on: true })); assert.deepEqual((await see()).c, { r_shop0: true });
});
