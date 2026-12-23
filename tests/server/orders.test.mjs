/* Bakers and anyone who sells food to order: items and sizes, several orders a day, pickup and delivery, paying straight away. Then catering and classes. */
import test, { after, before, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { sql, person, kitchen, ask, ok, row, inDays, totals, uid, quoted } from './lib.mjs';
let b, ann, bob, cake, cookies, recipe; after(() => sql.end());
const SHOP = { trade: 'baker', services: ['order'], depositPct: 100, cancelDays: 3, rushFee: 0, orderMin: 20, delivery: 12, pickup: true, delivers: true, leadDays: 2, ordersADay: 2, openDays: [0, 1, 2, 3, 4, 5, 6], openFrom: '09:00', openTo: '17:00', instant: true, area: 'atlF', kitchen: 'home', homeId: 'ID 1', homePhone: '404-555-0111', pickupAt: '9 Hidden Lane' };
const profile = async o => { const [c] = await sql`select name from chefs where id = ${b.chef}`; return b.act('chef', { name: c.name, tag: 'Cakes', areas: 'Kirkwood', bio: '', cuisines: ['Cakes'], color: 'leaf', depositPct: 100, balanceDays: 1, cancelDays: 3, mileCost: .7, pay: 'Zelle me', blocked: [], mins: {}, ...SHOP, ...o }); };
const item = (id, o = {}) => ({ id, s: '', f: '', t: '', q: 1, ...o });
const order = (o = {}) => ({ id: uid(), chefId: b.chef, service: 'order', date: inDays(20), time: '10:00', how: 'pickup', items: [item(cookies, { q: 2 })], name: 'Test Client', phone: '', address: '', area: 'atlF', allergies: [], other: '', diet: '', notes: '', ...o });
const sign = async (who, id) => { const t = await totals(who, id); return { t, r: await who.act('approve', { id, name: 'Test Client', allergies: true, total: t.total }) }; };
const pay = async (who, id) => { const { t, r } = await sign(who, id); ok(r); ok(await who.act('sent', { id, kind: 'deposit', amount: t.dep, method: 'Zelle' })); const [p] = await sql`select id from payments where booking_id = ${id}`; ok(await b.act('conf', { id, pay: p.id })); return t; };
let k = 0; beforeEach(async () => { [ann, bob] = await Promise.all([person('ora' + ++k), person('obe' + k)]); });
before(async () => {
  b = await kitchen('ruth'); ok(await profile());
  ok(await b.act('recipe', { id: 'new', name: 'Cookie dough', course: 'Baked goods', serves: 2, allergens: [], steps: '', ing: [{ q: 4, u: 'cup', n: 'flour', a: 'Pantry', c: 2 }, { q: 1, u: 'lb', n: 'butter', a: 'Dairy', c: 6 }] })); [{ id: recipe }] = await sql`select id from recipes where chef_id = ${b.chef} and name = 'Cookie dough'`;
  const base = { id: 'new', service: 'order', desc: '', hidden: false, img: '', photo: '' };
  ok(await b.act('menu', { ...base, name: 'Cookies', unit: 'dozen', price: 24, recipeIds: [recipe] })); ok(await b.act('menu', { ...base, name: 'Cake', unit: 'each', price: 0, sizes: [{ n: '6 inch', p: 60, x: .5 }, { n: '8 inch', p: 90, x: 1 }], flavors: ['Vanilla', 'Peanut butter'], recipeIds: [] }));
  const ms = await sql`select id, name, price_cents from menus where chef_id = ${b.chef} and service = 'order'`; cake = ms.find(x => x.name === 'Cake'); assert.equal(cake.price_cents, 6000); cake = cake.id; cookies = ms.find(x => x.name === 'Cookies').id;
});

test('a plain order gets its total at once, at the shop’s own prices', async () => {
  const o = order({ items: [item(cookies, { q: 2, p: 1, x: 0 }), item(cake, { s: '8 inch', f: 'Vanilla', p: 1 })] }); ok(await ann.act('book', o)); const r = await row(o.id), t = await totals(ann, o.id);
  assert.equal(r.status, 'quoted'); assert.equal(t.sub, 138); assert.equal(t.total, 150.28); assert.equal(t.dep, t.total); assert.equal(r.address, ''); assert.equal(r.quote.items[0].p, 2400);
  assert.equal((await ann.act('approve', { id: o.id, name: 'Test Client', allergies: true, total: 1 })).status, 409);
});
test('delivery adds the fee and needs an address; the smallest order holds', async () => {
  assert.match((await ann.act('book', order({ how: 'delivery' }))).error, /address/); const o = order({ how: 'delivery', address: '5 Oak St', items: [item(cookies)] }); ok(await ann.act('book', o)); assert.equal((await totals(ann, o.id)).sub, 36); assert.equal((await row(o.id)).address, '5 Oak St');
  ok(await profile({ orderMin: 50 })); const p = order({ items: [item(cookies)] }); ok(await ann.act('book', p)); assert.equal((await totals(ann, p.id)).sub, 50); ok(await profile());
});
test('anything special waits for the baker', async () => {
  for (const x of [{ items: [item(cookies, { t: 'Write Maya' })] }, { notes: 'Call me' }, { allergies: ['fish'] }, { other: 'kiwi' }, { items: [item('', { t: 'A tall lemon cake' })] }]) { const o = order({ date: inDays(21), ...x }); ok(await ann.act('book', o)); assert.equal((await row(o.id)).status, 'new', JSON.stringify(x)); }
  ok(await profile({ instant: false })); const o = order({ date: inDays(21) }); ok(await ann.act('book', o)); assert.equal((await row(o.id)).status, 'new'); ok(await profile());
});
test('a custom item needs a price before the total can go', async () => {
  const o = order({ date: inDays(22), items: [item('', { t: 'Tall lemon cake' }), item(cookies)] }); ok(await ann.act('book', o)); assert.match((await b.act('sendq', { id: o.id, q: {} })).error, /price/);
  const its = (await b.page('/kitchen/jobs/' + o.id)).state.d.jobs[o.id].items; its[0].p = 110.5; its[1].q = 3; ok(await b.act('sendq', { id: o.id, q: { items: its } })); assert.equal((await totals(ann, o.id)).sub, 182.5);
  assert.ok((await b.act('sendq', { id: o.id, q: { items: [] } })).error);
});
test('allergies are checked against the recipe, the flavor and what the client wrote', async () => {
  const a = order({ date: inDays(23), allergies: ['milk'] }); ok(await ann.act('book', a)); assert.match((await b.act('sendq', { id: a.id, q: {} })).error, /milk|allerg/i);
  const c = order({ date: inDays(23), allergies: ['peanuts'], items: [item(cake, { s: '6 inch', f: 'Peanut butter' })] }); ok(await ann.act('book', c)); assert.ok((await b.act('sendq', { id: c.id, q: {} })).error); ok(await b.act('sendq', { id: c.id, q: {}, alOk: 'Sunflower butter instead' }));
  const d = order({ date: inDays(23), allergies: ['fish'], items: [item(cake, { s: '6 inch', f: 'Vanilla' })] }); ok(await ann.act('book', d)); assert.ok((await b.act('sendq', { id: d.id, q: {} })).error, 'an item with no recipe needs a check'); ok(await b.act('sendq', { id: d.id, q: {}, blindOk: true }));
});
test('bad dates, times and items are refused', async () => {
  for (const [x, m] of [[{ date: inDays(1) }, /notice/], [{ time: '07:00' }, /opening hours/], [{ time: '20:00' }, /opening hours/], [{ items: [] }, /Add something/], [{ items: [item(uid())] }, /no longer offered/], [{ items: [item(cake, { s: '99 inch' })] }, /size/], [{ items: [item(cookies, { q: -4 })] }, /How many|smallest/i], [{ items: [item(b.dinner)] }, /no longer offered/]]) assert.match((await ann.act('book', order(x))).error || '', m, JSON.stringify(x));
  const wd = new Date(inDays(24) + 'T12:00').getDay(); ok(await profile({ openDays: [0, 1, 2, 3, 4, 5, 6].filter(x => x !== wd) })); assert.match((await ann.act('book', order({ date: inDays(24) }))).error, /weekday/); ok(await profile({ blocked: [inDays(24)] })); assert.ok((await ann.act('book', order({ date: inDays(24) }))).error); ok(await profile());
});
test('a day fills up to its limit and never past it, even at the same moment', async () => {
  const date = inDays(25), os = await Promise.all([0, 1, 2, 3].map(async i => { const o = order({ date }), w = i % 2 ? ann : bob; ok(await w.act('book', o)); return [w, o.id]; })), rs = await Promise.all(os.map(([w, id]) => sign(w, id)));
  assert.deepEqual(rs.map(x => x.r.status).sort(), [200, 200, 409, 409]); assert.match(rs.find(x => x.r.status === 409).r.error, /full/); assert.match((await ann.act('book', order({ date }))).error, /full/); assert.equal((await sql`select * from order_days where chef_id = ${b.chef} and date = ${date}`).length, 2);
  const i = rs.findIndex(x => x.r.status === 200), [w, id] = os[i]; ok(await w.act('cancel', { id, back: 0 })); ok(await ann.act('book', order({ date })));
});
test('the pickup address stays private until the order is paid', async () => {
  const o = order({ date: inDays(26) }); ok(await ann.act('book', o)); const seen = async () => JSON.stringify([await ann.page('/bookings/' + o.id), await ann.page('/chefs/' + b.slug), (await ann.rest('bookings?select=*')).body, (await ann.rest('chefs?select=*')).body, (await ann.rest('chef_private?select=*')).body]); assert.ok(!(await seen()).includes('Hidden Lane'));
  await pay(ann, o.id); assert.ok((await seen()).includes('9 Hidden Lane')); assert.equal((await row(o.id)).status, 'booked'); assert.ok((await sql`select body from outbox where dedupe like 'booked:%' and body like '%Hidden Lane%'`).length);
  ok(await profile({ pickupAt: '10 New Road' })); assert.equal((await row(o.id)).address, '10 New Road'); assert.ok(!JSON.stringify(await bob.page('/chefs/' + b.slug)).includes('New Road')); ok(await profile());
  assert.equal((await ann.rest('order_days?select=booking_id')).status >= 400, true, 'nobody can link a day to a booking');
});
test('groceries scale by count and size, and profit uses the order', async () => {
  const o = order({ date: inDays(27), items: [item(cookies, { q: 5 })] }); ok(await ann.act('book', o)); const p = await b.page('/kitchen/jobs/' + o.id), { withState, job } = await import('../../src/core/state.js'), { groceries } = await import('../../src/core/safety.js'), { profit } = await import('../../src/core/maths.js');
  const x = withState(p.state, () => ({ g: groceries(job(o.id)), p: profit(job(o.id)) })); assert.equal(x.g.find(y => y.n === 'flour').q, 10); assert.equal(x.p.food, 20); assert.equal(x.p.meals, 5);
});
test('a later price change leaves a sent total alone, and a deleted item still shows', async () => {
  const o = order({ date: inDays(28) }); ok(await ann.act('book', o)); const t = await totals(ann, o.id), m = { id: cookies, name: 'Cookies', service: 'order', unit: 'dozen', desc: '', hidden: false, img: '', photo: '', recipeIds: [recipe] }; ok(await b.act('menu', { ...m, price: 99 })); assert.deepEqual(await totals(ann, o.id), t); ok(await b.act('menu', { ...m, price: 24 }));
  assert.match((await b.act('bin', { what: 'recipes', id: recipe })).error || '', /need/);
});
test('moving, repeating and finishing an order', async () => {
  const o = order({ date: inDays(29) }); ok(await ann.act('book', o)); const t = await pay(ann, o.id); assert.ok(t.total > 0);
  ok(await b.act('editjob', { id: o.id, how: 'delivery', date: inDays(30), time: '11:00', area: 'atlF', address: '7 Elm St', miles: '', allergies: [], other: '', severe: false })); const r = await row(o.id); assert.equal(r.how, 'delivery'); assert.equal(r.address, '7 Elm St'); assert.notEqual(r.status, 'booked', 'a new total needs a new yes');
  const n = ok(await b.act('repeat', { id: o.id })); assert.ok(n.go);
});
test('a chef’s dinner and orders can share one kitchen', async () => {
  ok(await profile({ services: ['order', 'dinner'], from: 100, min: 500 })); const date = inDays(32), id = await quoted(ann, b, { date }); const s = await sign(ann, id); ok(s.r); const o = order({ date }); ok(await bob.act('book', o)); assert.equal((await row(o.id)).status, 'new', 'the baker decides on a day with a dinner'); ok(await profile());
});
test('catering and classes use their own prices and take the whole day', async () => {
  const c = await kitchen('cole', { trade: 'caterer', services: ['event', 'class'], eventFrom: 30, eventMin: 600, classFrom: 80, classMin: 400 }); const mk = async service => { ok(await c.act('menu', { id: 'new', name: service, service, price: service === 'event' ? 30 : 80, desc: '', hidden: false, recipeIds: [c.recipe], img: '', photo: '' })); return (await sql`select id from menus where chef_id = ${c.chef} and service = ${service}`)[0].id; }, em = await mk('event'), km = await mk('class');
  const e = ask(c, { service: 'event', menuId: em, guests: 10, date: inDays(40) }), k = ask(c, { service: 'class', menuId: km, guests: 6, date: inDays(41) });
  for (const [x, sub] of [[e, 630], [k, 510]]) { ok(await ann.act('book', x)); ok(await c.act('sendq', { id: x.id, q: {} })); assert.equal((await totals(ann, x.id)).sub, sub); }
  ok((await sign(ann, e.id)).r); assert.match((await bob.act('book', ask(c, { service: 'class', menuId: km, date: inDays(40) }))).error, /taken/);
});

/* Each of these went wrong once. */
const setup = async (o = {}, who = ann) => { const x = order(o); ok(await who.act('book', x)); return x.id; };
const edit = (id, r, o = {}) => b.act('editjob', { id, how: r.how, date: r.date, time: String(r.time).slice(0, 5), area: r.area, address: r.how === 'pickup' ? '' : r.address, miles: '', allergies: r.allergies, other: r.other, severe: r.severe, ...o });
test('editing a paid pickup order keeps the pickup address', async () => {
  const id = await setup({ date: inDays(50) }); await pay(ann, id); ok(await edit(id, await row(id))); ok(await edit(id, await row(id), { allergies: ['fish'] })); const r = await row(id); assert.equal(r.address, '9 Hidden Lane'); assert.ok(!JSON.stringify(await sql`select body from messages where booking_id = ${id}`).includes('Address: none'));
});
test('a blocked change of allergy and delivery leaves the old address alone', async () => {
  const id = await setup({ date: inDays(51), how: 'delivery', address: '5 Oak St' }); await pay(ann, id); ok(await edit(id, await row(id), { how: 'pickup', allergies: ['milk'] })); const r = await row(id); assert.equal(r.how, 'delivery'); assert.equal(r.address, '5 Oak St'); assert.deepEqual(r.allergies, ['milk']); assert.equal(r.status, 'booked');
});
test('switching between pickup and delivery always moves the fee', async () => {
  const id = await setup({ date: inDays(52) }); ok(await ann.act('change', { id, text: 'Deliver please' })); ok(await edit(id, await row(id), { how: 'delivery', address: '6 Fir St' })); ok(await b.act('sendq', { id, q: {} })); assert.equal((await totals(ann, id)).sub, 60);
  ok(await ann.act('change', { id, text: 'I will come' })); ok(await b.act('saveq', { id, q: {} })); ok(await edit(id, await row(id), { how: 'pickup' })); ok(await b.act('sendq', { id, q: {} })); assert.equal((await totals(ann, id)).sub, 48);
});
test('a total nobody checked runs out when a new order for that day would', async () => {
  const id = await setup({ date: inDays(53) }); ok(await profile({ leadDays: 60 })); assert.match((await sign(ann, id)).r.error, /check this date/); ok(await profile({ blocked: [inDays(53)] })); assert.match((await sign(ann, id)).r.error, /check this date/); for (const o of [{ pickup: false }, { openFrom: '12:00' }]) { ok(await profile(o)); assert.match((await sign(ann, id)).r.error, /check this date/); } ok(await profile()); await sql`update menus set hidden = true where id = ${cookies}`; assert.match((await sign(ann, id)).r.error, /check this date/); await sql`update menus set hidden = false where id = ${cookies}`; ok((await sign(ann, id)).r);
  ok(await profile({ leadDays: 60 })); const t = await totals(ann, id); assert.match((await ann.act('sent', { id, kind: 'deposit', amount: t.dep, method: 'Zelle' })).error, /check this date/); ok(await b.act('sendq', { id, q: {} })); ok((await sign(ann, id)).r, 'the baker looked at it'); ok(await ann.act('sent', { id, kind: 'deposit', amount: t.dep, method: 'Zelle' })); ok(await profile());
});
test('an order passed on uses the new baker’s tax area and ways to get it', async () => {
  const b2 = await kitchen('rob', { ...SHOP, area: 'atlD', pickup: false }), id = await setup({ date: inDays(54), items: [item('', { t: 'A pie' })] }); assert.match((await b.act('hand', { id, to: b2.chef })).error, /pickup/); await sql`update chefs set pickup = true where id = ${b2.chef}`; ok(await b.act('hand', { id, to: b2.chef })); assert.equal((await row(id)).area, 'atlD');
});
test('an old flavor, a long request and a time that has passed are refused, not changed', async () => {
  assert.match((await ann.act('book', order({ items: [item(cake, { s: '8 inch', f: 'Lemon' })] }))).error, /flavor/); assert.match((await ann.act('book', order({ items: [item('', { t: 'x'.repeat(1001) })] }))).error, /too long/); const id = await setup({ items: [item('', { t: 'y'.repeat(990) + ' no nuts' })] }); assert.match((await row(id)).items[0].t, /no nuts$/);
  ok(await profile({ leadDays: 0, openFrom: '00:00', openTo: '23:59' })); assert.match((await ann.act('book', order({ date: inDays(0), time: '00:00' }))).error, /passed/); ok(await profile());
});
test('a tick or a swap covers only what it was given for', async () => {
  const id = await setup({ date: inDays(55), allergies: ['fish'], items: [item(cake, { s: '6 inch', f: 'Vanilla' })] }), names = ['Cake in Vanilla']; ok(await b.act('sendq', { id, q: {}, blindOk: true, blindFor: names }));
  const its = (await b.page('/kitchen/jobs/' + id)).state.d.jobs[id].quote.items, more = [...its, { id: '', n: 'Mystery pie', q: 1, p: 20, x: 1 }]; assert.match((await b.act('sendq', { id, q: { items: more } })).error, /Mystery pie/); assert.match((await b.act('sendq', { id, q: { items: more }, blindOk: true, blindFor: names })).error, /Mystery pie/); ok(await b.act('sendq', { id, q: { items: more }, blindOk: true, blindFor: [...names, 'Mystery pie'] })); ok(await b.act('sendq', { id, q: {} }));
  assert.match((await b.act('sendq', { id, q: { items: [...more, { id: '', n: 'Fish pie', q: 1, p: 20, x: 1 }] }, alOk: 'x', alFor: [] })).error, /allergen/);
});
test('catering always brings the food', async () => { const c = await kitchen('cat2', { services: ['event'], eventFrom: 30, eventMin: 100 }); const e = ask(c, { service: 'event', menuId: '', food: 'host', date: inDays(56) }); ok(await ann.act('book', e)); assert.equal((await row(e.id)).food, 'chef'); });
test('a swap note does not cover what a recipe gains later', async () => {
  const c = await kitchen('rex', { orderMin: 0 }), save = ing => c.act('recipe', { id: c.recipe, name: 'Biscuit pie', course: 'Main', serves: 4, allergens: [], steps: '', ing: ing.map(n => ({ q: 1, u: 'cup', n, a: 'Other', c: 1 })) }); ok(await save(['flour', 'butter'])); const a = ask(c, { allergies: ['milk', 'peanuts'], date: inDays(57) }); ok(await ann.act('book', a));
  assert.ok((await c.act('sendq', { id: a.id, q: {} })).error); ok(await c.act('sendq', { id: a.id, q: {}, alOk: 'Oil crust, no dairy' })); ok(await c.act('sendq', { id: a.id, q: { price: 120 } })); assert.equal((await row(a.id)).al_ok, 'Oil crust, no dairy'); ok(await save(['flour', 'butter', 'peanut butter'])); assert.match((await c.act('sendq', { id: a.id, q: {} })).error, /allergen/); ok(await c.act('sendq', { id: a.id, q: {}, alOk: 'Oil crust, no nuts' }));
});

test('costs are worked out on the server, saved by size, and never reach a client', async () => {
  const r = { id: 'new', name: 'Costed cake', course: 'Baked goods', serves: 1, allergens: [], steps: '', ing: [{ q: '1 1/2', u: 'lb', n: 'butter', a: 'Dairy', c: 99, pc: 5, pq: 1, pu: 'lb' }, { q: 3, u: 'cup', n: 'flour', a: 'Pantry', c: 0, pc: 5, pq: 5, pu: 'lb' }, { q: 2, u: 'cup', n: 'berries', a: 'Produce', c: 6, pc: 4, pq: 1, pu: 'lb' }] };
  ok(await b.act('recipe', r)); const [{ id: rid, ing }] = await sql`select id, ing from recipes where chef_id = ${b.chef} and name = 'Costed cake'`; assert.deepEqual(ing.map(i => i.c), [750, 79, 600]); assert.equal(ing[0].q, 1.5); assert.equal(ing[0].pc, 500);
  const x = { id: 'new', service: 'order', name: 'Secret sums', desc: '', hidden: false, img: '', photo: '', unit: 'each', recipeIds: [rid], sizes: [{ n: 'S', p: 40, x: .5, k: 1.23, m: 47 }, { n: 'L', p: 90, x: 2, k: 4, m: 110 }], cost: { pay: 31, run: 2.5 } };
  ok(await b.act('menu', x)); const [mn] = await sql`select id, sizes from menus where chef_id = ${b.chef} and name = 'Secret sums'`; assert.deepEqual(mn.sizes, [{ n: 'S', p: 4000, x: .5 }, { n: 'L', p: 9000, x: 2 }]);
  const kept = async () => (await sql`select pack_cents, mins, sizes from menu_costs where menu_id = ${mn.id}`)[0]; assert.deepEqual((await kept()).sizes, [{ n: 'S', k: 123, m: 47 }, { n: 'L', k: 400, m: 110 }]);
  const [cp] = await sql`select target_cents, run_cents from chef_private where chef_id = ${b.chef}`; assert.deepEqual({ ...cp }, { target_cents: 3100, run_cents: 250 });
  assert.equal((await b.rest('menu_costs?select=*')).body.length, 1); assert.equal((await ann.rest('menu_costs?select=*')).body.length, 0);
  ok(await b.act('menu', { ...x, id: mn.id, sizes: [], price: 50, cost: { ...x.cost, k: 2, m: 2.5 } })); assert.deepEqual({ ...await kept() }, { pack_cents: 200, mins: 2.5, sizes: [] });
  assert.match((await b.act('menu', { ...x, id: mn.id, cost: { ...x.cost, pay: -4 } })).error, /pay an hour/); ok(await profile()); assert.equal((await sql`select run_cents from chef_private where chef_id = ${b.chef}`)[0].run_cents, 250);
  await sql`update menus set deleted_at = now() where id = ${mn.id}`;
});

test('a menu for visits keeps its own costs, and changing its kind clears the other sort', async () => {
  const x = { id: 'new', service: 'dinner', name: 'Costed dinner', price: 90, desc: '', hidden: false, img: '', photo: '', recipeIds: [], cost: { k: 1.25, m: 480, g: 8, o: 40, w: 90, e: 0, pay: 45, run: 12 } }; ok(await b.act('menu', x)); const [{ id }] = await sql`select id from menus where chef_id = ${b.chef} and name = 'Costed dinner'`, kept = async () => ({ ...(await sql`select usual, pack_cents, mins, other_cents, kitchen_mins, each_mins, sizes from menu_costs where menu_id = ${id}`)[0] });
  assert.deepEqual(await kept(), { usual: 8, pack_cents: 125, mins: 480, other_cents: 4000, kitchen_mins: 90, each_mins: 0, sizes: [] }); assert.match((await b.act('menu', { ...x, id, cost: { ...x.cost, w: 600 } })).error, /cannot be more/); assert.ok(!(await b.act('menu', { ...x, id, cost: { ...x.cost, w: 600, m: 0 } })).error);
  assert.match((await b.act('menu', { ...x, id, cost: { ...x.cost, m: 28800 } })).error, /Your hours should be between 0 and 100/); ok(await b.act('menu', { ...x, id, service: 'order', cost: { k: 2, m: 30, t: 95, pay: 45, run: 12 } })); assert.equal((await b.page('/kitchen/menus')).state.d.menus[id].cost.t, 95); assert.match((await b.act('menu', { ...x, id, service: 'order', cost: { t: -5 } })).error, /Baking/); assert.deepEqual(await kept(), { usual: 0, pack_cents: 200, mins: 30, other_cents: 0, kitchen_mins: 0, each_mins: null, sizes: [] }); await sql`update menus set deleted_at = now() where id = ${id}`;
});
test('one tick covers every order on the shopping trip, but labels stay with each person', async () => {
  const mk = async (who, x = {}) => { const o = order({ date: inDays(29), ...x }); ok(await who.act('book', o)); if ((await row(o.id)).status === 'new') { ok(await b.act('sendq', { id: o.id, q: {}, blindOk: true })); } await pay(who, o.id); assert.equal((await row(o.id)).status, 'booked'); return o.id; }, one = await mk(ann), two = await mk(bob, { other: 'celery' }), ck = async id => (await sql`select checks, labels from booking_private where booking_id = ${id}`)[0];
  const { withState, job } = await import('../../src/core/state.js'), { groceries, risks, tripOf } = await import('../../src/core/safety.js'), p = await b.page('/kitchen/jobs/' + one), x = withState(p.state, () => ({ g: groceries(job(one)).map(y => 'g_' + y.k), may: risks(job(two)).may.map(y => 'g_' + y.k), trip: tripOf(job(one)).map(j => j.id) }));
  assert.ok(x.trip.includes(one) && x.trip.includes(two)); const g = x.g[0]; assert.ok(g);
  const ids = [one, two], r = await b.act('check', { id: one, ids, k: 'r_shop0', on: true }); ok(r); assert.equal((await ck(one)).checks.r_shop0, true); assert.equal((await ck(two)).checks.r_shop0, true); ok(await b.act('check', { id: one, ids, k: 'r_shop0', on: false })); assert.equal((await ck(two)).checks.r_shop0, false);
  assert.ok((await ann.act('check', { id: one, ids, k: 'r_shop0', on: true })).status >= 400); assert.ok((await b.act('check', { id: one, ids: [one, uid()], k: 'r_shop1', on: true })).status >= 400); assert.equal((await ck(one)).checks.r_shop1, undefined, 'all or nothing');
  if (x.may.includes(g)) { assert.match((await b.act('check', { id: one, ids, k: g, on: true })).error, /label/); assert.ok(!(await ck(one)).checks[g]); } else { ok(await b.act('check', { id: one, ids, k: g, on: true })); assert.equal((await ck(two)).checks[g], true); ok(await b.act('check', { id: one, ids, k: g, on: false })); }
  ok(await b.act('label', { id: two, k: g.slice(2), state: 'bad', ids })); assert.ok(!(await ck(one)).checks[g]); ok(await b.act('check', { id: one, ids, k: g, on: true })); assert.equal((await ck(one)).checks[g], true); assert.equal((await ck(two)).checks[g], false, 'never ticked for someone it is unsafe for'); ok(await b.act('check', { id: one, ids: [one], k: g, on: false }));
  ok(await b.act('label', { id: two, k: g.slice(2), state: 'ok', ids })); assert.equal((await ck(one)).checks[g], true, 'bought for both'); assert.equal((await ck(one)).labels[g.slice(2)], undefined, 'the label was read for one person only');
});
