import test, { after, before, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { sql, person, kitchen, quoted, signed, booked, ask, ok, row, inDays, today, totals, addD, uid } from './lib.mjs';
let c, ann, bob; after(() => sql.end());
let k = 0; beforeEach(async () => { [ann, bob] = await Promise.all([person('cat' + ++k), person('dan' + k)]); });
before(async () => { [c, ann, bob] = await Promise.all([kitchen('cyd'), person('cat'), person('dan')]); });

test('two clients signing for the same date at the same moment: one wins', async () => {
  for (let i = 0; i < 5; i++) { const date = inDays(60 + i), [x, y] = await Promise.all([quoted(ann, c, { date }), quoted(bob, c, { date })]), t = await totals(ann, x), r = await Promise.all([ann.act('approve', { id: x, name: 'Ann A', allergies: true, total: t.total }), bob.act('approve', { id: y, name: 'Bob B', allergies: true, total: t.total })]);
    assert.deepEqual(r.map(z => z.status).sort(), [200, 409]); assert.match(r.find(z => z.status === 409).error, /just taken/); assert.equal((await sql`select * from chef_dates where chef_id = ${c.chef} and date = ${date}`).length, 1); }
});
test('a taken date, a day off and a past date are refused', async () => {
  const { id } = await signed(ann, c, { date: inDays(95) }); void id; assert.match((await bob.act('book', ask(c, { date: inDays(95) }))).error, /taken/); assert.match((await bob.act('book', ask(c, { service: 'prep', menuId: c.prep, date: inDays(88), weeks: 3, guests: 2, meals: 2 }))).error, /booked on/);
  await sql`update chefs set blocked = ${[inDays(96)]} where id = ${c.chef}`; assert.ok((await bob.act('book', ask(c, { date: inDays(96) }))).error); assert.ok((await bob.act('book', ask(c, { date: inDays(-1) }))).error);
});
test('the browser cannot change the price', async () => {
  const id = await quoted(ann, c, { date: inDays(33), guests: 8 }), t = await totals(ann, id); assert.equal(t.sub, 830); assert.equal(t.tax, 73.87); assert.equal(t.dep, 361.55);
  assert.equal((await ann.act('approve', { id, name: 'Ann A', allergies: true, total: 1 })).status, 409); assert.ok((await ann.act('approve', { id, name: 'Ann A', allergies: false, total: t.total })).error); assert.ok((await ann.act('approve', { id, name: '', allergies: true, total: t.total })).error);
  ok(await ann.act('approve', { id, name: 'Ann A', allergies: true, total: t.total })); assert.equal((await ann.act('approve', { id, name: 'Ann A', allergies: true, total: t.total })).status, 409);
  const [g] = await sql`select * from agreements where booking_id = ${id}`; assert.equal(g.total_cents, 90387); assert.ok(g.terms.length >= 4); await assert.rejects(sql`update agreements set total_cents = 1 where id = ${g.id}`); await assert.rejects(sql`delete from agreements where id = ${g.id}`);
});
test('steps cannot be skipped, even in the database', async () => { const a = ask(c, { date: inDays(34) }); ok(await ann.act('book', a)); await assert.rejects(sql`update bookings set status = 'booked' where id = ${a.id}`); assert.ok((await ann.act('approve', { id: a.id, name: 'Ann A', allergies: true, total: 0 })).error); assert.ok((await c.act('done', { id: a.id })).error); });
test('an allergy clash stops the quote until the chef writes a swap', async () => {
  ok(await c.act('recipe', { id: 'new', name: 'Butter grits', course: 'Side', serves: 4, allergens: [], steps: '', ing: [{ q: 1, u: 'cup', n: 'butter', a: 'Dairy and eggs', c: 4 }] })); const [r] = await sql`select id from recipes where chef_id = ${c.chef} and name = 'Butter grits'`;
  ok(await c.act('menu', { id: 'new', name: 'Milky', service: 'dinner', price: 90, desc: '', hidden: false, recipeIds: [r.id], img: '', photo: '' })); const [mn] = await sql`select * from menus where chef_id = ${c.chef} and name = 'Milky'`; assert.deepEqual(mn.dishes[0].allergens, ['milk']);
  const a = ask(c, { date: inDays(35), menuId: mn.id, allergies: ['milk'] }); ok(await ann.act('book', a)); assert.match((await c.act('sendq', { id: a.id, q: {} })).error, /allergen/); ok(await c.act('sendq', { id: a.id, q: {}, alOk: 'Olive oil, no butter' })); assert.equal((await row(a.id)).al_ok, 'Olive oil, no butter');
});
test('deposit by hand counts only after the chef confirms', async () => {
  const { id, t } = await signed(ann, c, { date: inDays(36) }); assert.ok((await ann.act('sent', { id, kind: 'balance', amount: 5 })).error); ok(await ann.act('sent', { id, kind: 'deposit', amount: t.dep, method: 'Zelle' })); assert.equal((await row(id)).status, 'approved'); assert.ok((await ann.act('sent', { id, kind: 'deposit', amount: t.dep, method: 'Zelle' })).error);
  const [p] = await sql`select id from payments where booking_id = ${id}`; const r = ok(await c.act('conf', { id, pay: p.id })); assert.match(r.toast, /booked/i); assert.equal((await row(id)).status, 'booked'); assert.ok((await c.act('conf', { id, pay: p.id })).error);
});
test('a short deposit does not book the date', async () => { const { id, t } = await signed(ann, c, { date: inDays(37) }); ok(await c.act('rec', { id, kind: 'deposit', amount: t.dep - .01, method: 'Cash' })); assert.equal((await row(id)).status, 'approved'); ok(await c.act('rec', { id, kind: 'deposit', amount: .01, method: 'Cash' })); assert.equal((await row(id)).status, 'booked'); });
test('cancelling early returns everything and frees the date', async () => {
  const { id, t } = await booked(ann, c, { date: inDays(38) }); assert.ok((await ann.act('cancel', { id, back: 1 })).error); ok(await ann.act('cancel', { id, back: t.dep })); assert.equal((await row(id)).status, 'cancelled'); assert.equal((await sql`select * from chef_dates where booking_id = ${id}`).length, 0);
  const [f] = await sql`select * from payments where booking_id = ${id} and kind = 'refund'`; assert.equal(f.cents, Math.round(t.dep * 100)); assert.equal(f.status, 'pending'); ok(await c.act('refunded', { id })); assert.ok((await ann.act('cancel', { id, back: 0 })).error); ok(await bob.act('book', ask(c, { date: inDays(38) })));
});
test('cancelling late keeps the deposit; the chef cancelling returns it', async () => {
  const x = await booked(ann, c, { date: inDays(3) }); ok(await ann.act('cancel', { id: x.id, back: 0 })); assert.equal((await sql`select * from payments where booking_id = ${x.id} and kind = 'refund'`).length, 0);
  const y = await booked(ann, c, { date: inDays(3) }); ok(await c.act('decline', { id: y.id })); assert.equal((await sql`select cents from payments where booking_id = ${y.id} and kind = 'refund'`)[0].cents, Math.round(y.t.dep * 100));
});
test('changing the guest count after signing needs a new signature at the agreed prices', async () => {
  const { id } = await booked(ann, c, { date: inDays(42) }); ok(await c.act('menu', { id: c.dinner, name: 'dinner menu', service: 'dinner', price: 400, desc: '', hidden: false, recipeIds: [c.recipe], img: '', photo: '' }));
  ok(await c.act('editjob', { id, date: inDays(42), time: '18:30', guests: 10, area: 'atlF', address: '1 Test St', allergies: [], other: '', severe: false, miles: '' })); const b = await row(id); assert.equal(b.status, 'quoted'); const t = await totals(ann, id); assert.equal(t.sub, 1030); assert.equal((await sql`select * from agreements where booking_id = ${id} and not void`).length, 0); assert.equal((await sql`select * from chef_dates where booking_id = ${id}`).length, 1);
  const r = ok(await ann.act('approve', { id, name: 'Ann A', allergies: true, total: t.total })); assert.equal((await row(id)).status, t.paid >= t.dep ? 'booked' : 'approved'); void r;
});
test('the chef’s later price changes do not touch a sent quote', async () => { const id = await quoted(bob, c, { date: inDays(43) }), a = await totals(bob, id); await sql`update chefs set travel_cents = 99900, deposit_pct = 100, cancel_days = 30 where id = ${c.chef}`; assert.deepEqual(await totals(bob, id), a); await sql`update chefs set travel_cents = 3000, deposit_pct = 40, cancel_days = 7 where id = ${c.chef}`; });
test('serving, reviewing, tipping', async () => {
  const x = await booked(ann, c, { date: inDays(1) }); assert.ok((await c.act('done', { id: x.id })).error); assert.ok((await ann.act('review', { id: x.id, stars: 5, text: 'x' })).error); await sql`update bookings set date = ${today()} where id = ${x.id}`; ok(await c.act('done', { id: x.id })); ok(await ann.act('review', { id: x.id, stars: 4, text: 'Lovely' })); ok(await ann.act('review', { id: x.id, stars: 5, text: 'Lovely!' })); assert.equal((await sql`select * from reviews where booking_id = ${x.id}`).length, 1); ok(await ann.act('sent', { id: x.id, kind: 'tip', amount: 50, method: 'Cash' })); assert.ok((await ann.act('cancel', { id: x.id, back: 0 })).error); assert.ok((await c.act('decline', { id: x.id })).error);
});
test('meal prep holds every week', async () => { const { id } = await signed(bob, c, { service: 'prep', menuId: c.prep, date: inDays(66), guests: 4, meals: 5, weeks: 4 }); assert.deepEqual((await sql`select date from chef_dates where booking_id = ${id} order by date`).map(x => x.date), [66, 73, 80, 87].map(inDays).map(d => d)); void addD; }); 
test('passing a request to another chef moves it cleanly', async () => { const e = await kitchen('eve'), a = ask(c, { date: inDays(44) }); ok(await ann.act('book', a)); ok(await c.act('hand', { id: a.id, to: e.chef })); assert.ok((await c.act('saveq', { id: a.id, q: {} })).error); ok(await e.act('sendq', { id: a.id, q: {} }).then(async r => r.error ? (ok(await e.act('menufor', { id: a.id, menuId: e.dinner })), e.act('sendq', { id: a.id, q: {} })) : r)); });
test('odd input is refused politely', async () => {
  for (const o of [{ guests: 1e9 }, { guests: -4 }, { guests: 'x' }, { date: 'soon' }, { date: '2027-02-31' }, { address: '' }, { name: ' ' }, { menuId: uid() }, { chefId: 'x' }, { budget: -1 }]) { const r = await bob.act('book', ask(c, { date: inDays(50), ...o })); assert.ok(r.status >= 400 && r.status < 500 && r.error, JSON.stringify(o) + JSON.stringify(r).slice(0, 200)); }
  assert.equal((await bob.act('constructor', {})).status, 404); assert.equal((await bob.act('__proto__', {})).status, 404); for (const body of ['', 'nope', '[]', 'null']) assert.ok((await bob.go('/api/do', { method: 'POST', body, headers: { 'content-type': 'application/json' } })).status < 500);
});
test('the same request sent twice makes one booking', async () => { const a = ask(c, { date: inDays(51) }); const r = await Promise.all([ann.act('book', a), ann.act('book', a)]); assert.ok(r.every(x => x.status === 200), JSON.stringify(r).slice(0, 400)); assert.equal((await sql`select * from bookings where id = ${a.id}`).length, 1); });
