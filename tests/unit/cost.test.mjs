/* The cost calculator, checked against sums done by hand. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { amt, minsEach, sizeUp, useCost, visitUp } from '../../src/core/cost.js'; import { S, withState } from '../../src/core/state.js'; import * as M from '../../src/core/maths.js'; import { blocks, orderPlan, allBlocks, tripOf, tripList, groceries, splitOf } from '../../src/core/safety.js'; import { setClock } from '../../src/core/util.js';
const T0 = () => new Date('2026-12-22T17:00:00Z'); setClock(T0); // the dates below are all later than this
const c = (n, q, u, pc, pq, pu) => useCost({ n, q, u, pc, pq, pu })?.c;
test('the same kind of unit is a straight share of the package', () => {
  assert.equal(c('butter', 1.5, 'lb', 5, 1, 'lb'), 7.5); assert.equal(c('butter', 8, 'oz', 5, 1, 'lb'), 2.5); assert.equal(c('butter', 2, 'sticks', 5, 1, 'lb'), 2.5); assert.equal(c('milk', 1, 'cup', 4.8, 1, 'gallon'), .3);
  assert.equal(c('eggs', 4, 'each', 4.8, 1, 'dozen'), 1.6); assert.equal(c('eggs', 3, '', 6, 12, 'eggs'), 1.5); assert.equal(c('coconut milk', 2, 'can', 9, 6, 'cans'), 3); assert.equal(c('sugar', 500, 'g', 3, 1, 'kg'), 1.5);
});
test('cups turn into weight for common baking ingredients', () => {
  assert.equal(c('all-purpose flour', 3, 'cups', 5, 5, 'lb'), .79); // 360 g of 2268 g
  assert.equal(c('sugar', 2, 'cup', 4, 4, 'lb'), .87); // 396 of 1814
  assert.equal(c('butter', 1, 'cup', 5, 1, 'lb'), 2.49); assert.equal(c('buttermilk', 1, 'cup', 2, 1, 'quart'), .5); assert.equal(c('cocoa powder', .5, 'cup', 6, 8, 'oz'), 1.11);
  assert.equal(c('vanilla extract', 2, 'tbsp', 24, 8, 'oz'), 3); assert.equal(c('flour', 1, 'T', 2.4, 1, 'cup'), .15); assert.equal(c('flour', 1, 't', 2.4, 1, 'cup'), .05); assert.equal(c('chocolate chips', 12, 'oz', 4, 1, 'lb'), 3);
});
test('it says so instead of guessing', () => {
  for (const x of [['strawberries', 2, 'cup', 5, 1, 'lb'], ['kosher salt', 1, 'tbsp', 5, 3, 'lb'], ['sugar snap peas', 1, 'cup', 3, 1, 'lb'], ['eggs', 2, 'each', 4, 1, 'lb'], ['corn', 2, 'can', 4, 3, 'bunch'], ['flour', 2, 'cup', 5, '', 'lb'], ['flour', '', 'cup', 5, 5, 'lb'], ['constructor', 1, 'constructor', 5, 5, 'lb']]) assert.ok(useCost({ n: x[0], q: x[1], u: x[2], pc: x[3], pq: x[4], pu: x[5] }).why, x[0]);
  assert.equal(useCost({ n: 'flour', q: 1, u: 'cup' }), null);
});
test('fractions are read as people write them', () => { assert.equal(amt('1/2'), .5); assert.equal(amt('1 1/2'), 1.5); assert.equal(amt('2.5'), 2.5); for (const [a, b] of [['½', .5], ['1½', 1.5], ['2 ½', 2.5], ['1-1/2', 1.5], ['1,000', 1000], ['1,250.5', 1250.5], ['¾', .75], ['.5', .5], ['1½ cups', 1.5], ['2 cups', 2], [3, 3]]) assert.equal(amt(a), b, a); assert.equal(amt('1/0'), 0); assert.equal(amt(''), 0); });
test('full cost and suggested price add up', () => {
  const x = sizeUp({ p: 95, food: 16, k: 3.5, m: 90, pay: 30, run: 2, min: 1 }); // 16 + 3.50 + 3 power + 45 time + 3.055 fee
  assert.equal(+x.full.toFixed(3), 70.555); assert.equal(+x.keep.toFixed(3), 69.445); assert.equal(+x.ph.toFixed(2), 46.3); assert.equal(x.sug, 70);
  for (const o of [{ food: 1.3, k: .25, m: 12, pay: 35, run: 2 }, { food: 34, k: 8, m: 220, pay: 35, run: 2 }, { food: 0, k: 0, m: 5, pay: 20, run: 0 }]) { const s = sizeUp({ ...o, p: 0, min: 1 }).sug, at = sizeUp({ ...o, p: s, min: 1 }), low = sizeUp({ ...o, p: s - (s < 10 ? .25 : 1), min: 1 }); assert.ok(at.ph >= o.pay - 1e-6 && low.ph < o.pay, JSON.stringify([s, at.ph, low.ph])); }
  assert.equal(sizeUp({ p: 10, food: 2, k: 0, m: 0, pay: 30, run: 2, min: 1 }).sug, 0);
});
const chefs = { c: { id: 'c', target: 30, run: 6, mins: {}, services: ['order'], mileCost: .7 } }, recipes = { r: { chefId: 'c', serves: 1, ing: [{ n: 'x', q: 1, u: '', c: 10 }], allergens: [] } };
const cake = { chefId: 'c', name: 'Cake', service: 'order', price: 40, recipeIds: ['r'], sizes: [{ n: 'Big', p: 90, x: 2 }, { n: 'Small', p: 40, x: .5 }], cost: { k: 0, m: 0, sizes: [{ n: 'Small', k: 1, m: 30 }, { n: 'Big', k: 4, m: 60 }] } };
const run = (ls, o, fn, menus = { cake }) => withState({ d: { chefs, recipes, menus, receipts: o.receipts || {}, jobs: {} } }, () => fn({ id: 'j', chefId: 'c', service: 'order', how: 'pickup', date: '2027-01-08', status: 'booked', area: 'atlF', payments: [], items: ls.map(([s, q, x, p]) => ({ id: 'cake', n: 'Cake', u: 'each', s, f: '', t: '', q, x, p })), ...o }));
test('each size has its own cost, and the list compares like with like', () => run([], {}, () => {
  const s = M.itemCost(cake), b = M.itemCost(cake, cake.sizes[0]); assert.equal(s.food, 5); assert.equal(s.pack, 1); assert.equal(s.power, 3); assert.equal(+s.out.toFixed(2), 10.46); assert.equal(b.food, 20); assert.equal(b.pack, 4);
}));
test('an order adds up the same costs as its items', () => {
  run([['Big', 1, 2, 90], ['Small', 2, .5, 40]], {}, j => { const p = M.profit(j); assert.equal(p.food, 30); assert.equal(p.pack, 6); assert.equal(p.hrs, 2); assert.equal(p.power, 12); assert.equal(p.net, 122); assert.equal(p.ph, 61); });
  run([['Big', 1, 2, 90]], { how: 'delivery', miles: 5 }, j => { const p = M.profit(j); assert.equal(p.hrs, 2); assert.equal(p.power, 6); assert.equal(p.drive, 7); });
  run([['Old name', 1, 2, 90]], {}, j => assert.equal(M.profit(j).pack, 4));
});
test('real supply receipts replace the packaging estimate once it is done', () => {
  const receipts = { a: { cat: 'Supplies', parts: [{ jobId: 'j', amt: 2.5 }] } }; run([['Big', 1, 2, 90]], { receipts }, j => { assert.equal(M.profit(j).pack, 4); assert.equal(M.profit({ ...j, status: 'done' }).pack, 2.5); assert.equal(M.profit({ ...j, status: 'done' }).other, 0); });
});
test('without minutes an order keeps the usual time from the profile', () => { const m = { cake: { ...cake, cost: undefined } }; run([['Big', 1, 2, 90]], {}, j => { const p = M.profit(j); assert.equal(p.hrs, 3.17); assert.equal(p.pack, 0); }, m); });
test('ounces on a bottle or a jar', () => {
  assert.equal(c('coconut oil', 1, 'lb', 10, 16, 'oz'), 10); assert.equal(c('vegetable oil', 1, 'lb', 5, 16, 'oz'), 5); assert.equal(c('vegetable oil', 1, 'cup', 6, 48, 'oz'), 1); assert.equal(c('corn syrup', 1, 'cup', 4, 16, 'oz'), 2); assert.equal(c('honey', 1, 'cup', 6, 12, 'oz'), 5.93); assert.equal(c('gelatin', 2, 'boxes', 5, 10, 'box'), 1); assert.equal(c('mint', 1, 'bunch', 4, 2, 'bunches'), 2);
});
test('names that only look alike are never given the wrong weight', () => {
  const cup = x => { const k = useCost({ n: x, q: 1, u: 'cup', pc: 1000, pq: 1000, pu: 'g' }); return k.why ? 0 : Math.round(k.c); };
  for (const x of ['potato chips', 'coconut chips', 'flaky sea salt', 'maldon salt', 'coarse sea salt', 'kosher salt', 'milk chocolate', 'milk chocolate bar', 'coconut sugar', 'maple sugar', 'cocoa nibs', 'almond butter', 'cashew butter', 'sunflower seed butter', 'cookie butter', 'apple butter', 'honey graham crackers', 'honey roasted peanuts', 'sugar-free syrup', 'sugar free jam', 'butter flavored shortening', 'peanut butter powder', 'powdered peanut butter', 'cocoa butter', 'buttercream', 'cream of tartar', 'sugar cookies', 'egg whites', 'butternut squash', 'gluten free flour', 'peanut butter cups', 'vanilla beans']) assert.equal(cup(x), 0, x);
  for (const [x, g] of [['salted butter', 226], ['Unsalted Butter, softened', 226], ['brown butter', 226], ['oat milk', 227], ['coconut milk', 227], ['chocolate milk', 227], ['milk chocolate chips', 170], ['peanut butter chips', 170], ['semi-sweet chocolate chips', 170], ['creamy peanut butter', 270], ['powdered buttermilk', 112], ['buttermilk powder', 112], ['nonfat dry milk', 112], ['light brown sugar', 213], ["confectioners' sugar", 113], ['granulated sugar', 198], ['sea salt', 288], ['honey graham cracker crumbs', 100], ['unsweetened cocoa powder', 84], ['King Arthur flour', 120], ['whole wheat flour', 113], ['warm water', 227], ['sweetened condensed milk', 312], ['heavy whipping cream', 227]]) assert.equal(cup(x), g, x);
});
test('a renamed size is only matched when there is no doubt', () => { const two = { ...cake, sizes: cake.sizes.map(z => ({ ...z, x: 1 })) }; run([['Old name', 1, 1, 90]], {}, j => assert.equal(M.profit(j).pack, 0), { cake: two }); });

test('a visit adds up by hand, and the suggested price really pays the goal', () => {
  const o = { g: 10, food: 12, k: 1, o: 50, m: 480, w: 120, drive: 60, pay: 40, run: 15, min: 0, travel: 25 }, x = visitUp({ ...o, p: 80 }); // 120 + 10 + 50 + 30 kitchen + 360 time, bill 825, fee 24.225
  assert.equal(x.bill, 825); assert.equal(+x.full.toFixed(3), 594.225); assert.equal(+x.keep.toFixed(3), 590.775); assert.equal(x.h, 9); assert.equal(x.sug, 57);
  assert.ok(visitUp({ ...o, p: 57 }).ph >= 40 && visitUp({ ...o, p: 56 }).ph < 40); const y = visitUp({ ...o, p: 20, min: 600 }); assert.equal(y.bill, 625); assert.ok(y.minHit); assert.equal(visitUp({ ...o, travel: 5000 }).sug, 0);
});
test('a menu and a real booking agree, for every kind of visit', () => {
  const who = { c: { id: 'c', name: 'C', services: ['dinner'], target: 40, run: 15, mileCost: .7, mins: {}, from: 1, min: 0, travel: 25, rushFee: 0, rushHours: 0, depositPct: 40 } }, rs = { a: { chefId: 'c', serves: 4, ing: [{ n: 'x', c: 40 }], allergens: [] }, b: { chefId: 'c', serves: 2, ing: [{ n: 'y', c: 6 }], allergens: [] } };
  for (const [service, g, size] of [['dinner', 6, { guests: 6 }], ['event', 40, { guests: 40 }], ['class', 8, { guests: 8 }], ['prep', 12, { guests: 2, meals: 6 }]]) for (const m of [0, 500]) for (const weeks of service === 'prep' ? [1, 3] : [1]) {
    const mn = { chefId: 'c', name: 'M', service, price: 60, recipeIds: ['a', 'b'], cost: { k: 1.5, g, o: 30, m, w: 90, sizes: [] } }, j = { id: 'j', chefId: 'c', menuId: 'm', service, meals: 1, ...size, weeks, date: '2027-03-05', createdAt: '2027-01-01T10:00', status: 'booked', area: 'atlF', food: 'chef', payments: [], miles: 0 };
    withState({ d: { chefs: who, recipes: rs, menus: { m: mn }, receipts: {}, jobs: {} } }, () => { const x = M.visitCost(mn), p = M.profit(j); assert.ok(Math.abs(p.net - (x.keep + x.fee) * weeks) < .011, `${service} ${m} ${weeks} ${p.net} ${x.keep + x.fee}`); assert.ok(Math.abs(p.hrs - x.h * weeks) < .011, `${service} ${p.hrs} ${x.h}`); assert.equal(p.other, 30 * weeks); assert.equal(p.power, 22.5 * weeks); });
  }
});
test('receipts take over from a visit’s estimates once it is done', () => {
  const mn = { chefId: 'c', name: 'M', service: 'event', price: 60, recipeIds: [], cost: { k: 1, g: 10, o: 100, m: 60, w: 0, sizes: [] } }, r = (cat, amt) => ({ cat, parts: [{ jobId: 'j', amt }] }), j = { id: 'j', chefId: 'c', menuId: 'm', service: 'event', guests: 10, date: '2027-03-05', status: 'done', payments: [], food: 'chef' };
  const go = (receipts, o = {}) => withState({ d: { chefs, recipes, menus: { m: mn }, receipts, jobs: {} } }, () => M.profit({ ...j, ...o }));
  let p = go({}); assert.equal(p.other, 100); assert.equal(p.pack, 10); p = go({ a: r('Other', 80), b: r('Supplies', 7), c: r('Helper pay', 60), d: r('Parking and gas', 5) }); assert.equal(p.other, 145); assert.equal(p.pack, 7); assert.equal(go({}, { food: 'host' }).food, 0);
});

test('a menu that changed kind does not touch old bookings', () => {
  const visit = { ...cake, service: 'event', sizes: [], cost: { k: 1.5, m: 600, o: 150, w: 240, g: 10, sizes: [] } }, items = [['', 3, 1, 60]];
  run(items, {}, j => { const p = M.profit(j); assert.equal(p.hrs, 3.17); assert.equal(p.pack, 0); assert.equal(p.other, 0); }, { cake: visit });
  const one = { chefId: 'c', name: 'M', service: 'order', price: 60, recipeIds: [], sizes: [], cost: { k: 2, m: 30, sizes: [] } }, j = { id: 'j', chefId: 'c', menuId: 'm', service: 'dinner', guests: 6, date: '2027-03-05', status: 'booked', payments: [], food: 'chef' };
  withState({ d: { chefs, recipes, menus: { m: one }, receipts: {}, jobs: {} } }, () => { const a = M.profit(j); S.d.menus.m = { ...one, cost: undefined }; const b = M.profit(j); assert.equal(a.net, b.net); assert.equal(a.hrs, b.hrs); });
});
test('a minimum that already pays the goal is said, not a price rise', () => { const o = { g: 4, food: 5, m: 480, drive: 80, pay: 35, min: 600, travel: 25 }; assert.ok(visitUp({ ...o, p: 40 }).minOk); assert.ok(!visitUp({ ...o, p: 40, pay: 90 }).minOk); assert.ok(!visitUp({ ...o, p: 40, min: 0 }).minOk); });

test('hours follow the size of the group', () => {
  const own = { g: 40, m: 600, w: 240, o: 0, k: 0, e: 6, sizes: [] }, ch = { c: { ...chefs.c, run: 15, mins: { shop: 60, prep: 60, drive: 30, cook: 120, serve: 60, clean: 60 } } }, mn = c => ({ chefId: 'c', name: 'M', service: 'event', price: 30, recipeIds: [], cost: c });
  const at = (guests, c = own, o = {}) => withState({ d: { chefs: ch, recipes: {}, menus: { m: mn(c) }, receipts: {}, jobs: {} } }, () => { const j = { id: 'j', chefId: 'c', menuId: 'm', service: 'event', guests, date: '2027-03-05', status: 'booked', payments: [], food: 'chef', ...o }, p = M.profit(j), x = M.visitCost(mn(c), c || {}, {}, guests); if (!o.hours) { assert.ok(Math.abs(p.hrs - x.h) < .011); assert.ok(Math.abs(p.power - x.power) < .01); } return p; });
  assert.equal(at(40).hrs, 11); assert.equal(at(100).hrs, 17); assert.equal(at(20).hrs, 9); assert.equal(at(100).power, 96); // 4 kitchen hours become 6.4
  assert.equal(at(100, { ...own, e: 0 }).hrs, 11); assert.equal(at(80, { ...own, e: null }).hrs, 13.5); assert.equal(at(1, { ...own, e: 60 }).hrs, 3.5); // never under a quarter of the usual time
  assert.equal(at(40, null).hrs, 7); assert.equal(at(80, null).hrs, 8.5); assert.equal(at(100, own, { hours: 9 }).hrs, 9); assert.equal(at(100, own, { hours: 6 }).power, 30); // 5 hours without driving, two fifths in the paid kitchen
  for (const [a, b] of [['', null], [' ', null], ['ten', null], [null, null], [undefined, null], ['0', 0], [0, 0], ['½', .5], ['5 min', 5], ['.5', .5]]) assert.equal(minsEach(a), b, String(a));
});

test('the day plan follows the group and adds up to the hours used for profit', () => {
  const mins = { shop: 60, prep: 60, drive: 30, cook: 120, serve: 60, clean: 60 }, ch = { c: { ...chefs.c, mins } };
  const at = (o, cost, fn) => withState({ d: { chefs: ch, recipes: {}, menus: { m: { chefId: 'c', name: 'M', service: o.service || 'event', price: 30, recipeIds: [], cost } }, receipts: {}, jobs: {} } }, () => { const j = { id: 'j', chefId: 'c', menuId: 'm', service: 'event', guests: 40, date: '2027-03-05', time: '18:00', status: 'booked', payments: [], food: 'chef', ...o }; return fn(j, blocks(j, j.date), M.stepsOf(j)); });
  at({}, null, (j, b, k) => { assert.deepEqual({ ...k }, mins); assert.deepEqual(b.map(x => [x.w, x.s, x.d]), [['shop', 600, '2027-03-04'], ['prep', 870, '2027-03-05'], ['drive', 930, '2027-03-05'], ['cook', 960, '2027-03-05'], ['serve', 1080, '2027-03-05'], ['clean', 1140, '2027-03-05']]); });
  at({ guests: 80 }, null, (j, b, k) => { assert.ok(k.cook > 120 && k.serve === 60 && k.drive === 30); assert.ok(b.find(x => x.w === 'cook').s < 960); assert.equal(b.find(x => x.w === 'serve').s, 1080); });
  for (const guests of [2, 20, 40, 100, 400, 3000]) for (const time of ['08:00', '12:30', '19:00']) for (const cost of [null, { g: 40, m: 600, w: 240, e: 6, sizes: [] }, { g: 40, m: 600, w: 0, e: null, sizes: [] }]) at({ guests, time }, cost, (j, b) => {
    const work = b.filter(x => x.w !== 'drive').reduce((a, x) => a + x.e - x.s, 0), p = M.profit(j), T = JSON.stringify([guests, time, cost?.w, b.map(x => [x.w, x.d, x.s, x.e])]); assert.ok(Math.abs(work - (p.hrs * 60 - 60)) <= 15, T + ' ' + p.hrs * 60);
    assert.ok(b.filter(x => ['drive', 'cook'].includes(x.w)).every(x => x.s >= 300), T); assert.ok(b.every(x => x.w === 'clean' || (x.s >= 300 && x.e > x.s)), T); // nothing starts in the night
    const at_ = x => x.d + String(10000 + x.s), end = x => x.d + String(10000 + x.e); for (let i = 1; i < b.length; i++) assert.ok(at_(b[i]) >= end(b[i - 1]), 'overlap ' + T);
  });
  const len = (b, w) => b.filter(x => x.w === w).reduce((a, x) => a + x.e - x.s, 0), all_ = ['shop', 'prep', 'cook', 'serve', 'clean'];
  at({}, { g: 40, m: 480, w: 420, sizes: [] }, (j, b) => { for (const w of all_) assert.ok(len(b, w) >= 10, w + JSON.stringify(b.map(x => [x.w, x.s, x.e]))); assert.equal(len(b, 'serve'), 60); assert.ok(len(b, 'prep') > 240); });
  at({ hours: .5 }, null, (j, b) => assert.ok(all_.reduce((a, w) => a + len(b, w), 0) <= 35));
  at({ guests: 300, time: '12:00' }, { g: 40, m: 600, w: 240, e: 6, sizes: [] }, (j, b) => { const by = {}; for (const x of b) by[x.d] = (by[x.d] || 0) + x.e - x.s; const early = Object.entries(by).filter(([d]) => d < j.date); assert.ok(early.length >= 1 && early.every(([, x]) => x <= 600), JSON.stringify(by)); assert.ok(b.some(x => x.part?.[1] > 1)); });
  at({ service: 'prep', guests: 6, meals: 14, time: '19:00' }, null, (j, b) => { const x = b.find(y => y.w === 'clean'); assert.equal(x.d, '2027-03-06'); assert.ok(x.s < 300); });
  { const was = ch.c.mins; ch.c.mins = { shop: 30, prep: 30, drive: 30, cook: 30, serve: 180, clean: 20 }; at({ service: 'class', guests: 8, time: '14:00' }, null, (j, b) => { assert.equal(len(b, 'serve'), 180); assert.equal(len(b, 'cook'), 30); }); at({ service: 'class', guests: 8 }, { g: 8, m: 240, w: 0, sizes: [] }, (j, b) => assert.equal(len(b, 'serve'), 180)); ch.c.mins = { shop: 0, prep: 0, drive: 40, cook: 0, serve: 90, clean: 0 }; at({}, null, (j, b) => assert.deepEqual(b.map(x => [x.w, x.e - x.s]), [['drive', 40], ['serve', 90]])); ch.c.mins = was; }
  at({ hours: 9 }, null, (j, b, k) => assert.ok(Math.abs(k.shop + k.prep + k.cook + k.serve + k.clean - 480) <= 10)); // hours typed on the booking win
  at({ service: 'prep', guests: 2, meals: 12, weeks: 2, time: '10:00' }, { g: 12, m: 240, w: 0, e: 5, sizes: [] }, (j, b, k) => { assert.equal(b.find(x => x.w === 'cook').s, 600); assert.equal(k.prep, 0); assert.ok(Math.abs(k.shop + k.cook + k.clean - 300) <= 5); });
});

test('orders are planned together: no overlaps, no late nights, room to bake, and the hours used for profit', () => {
  const run = (jobs, fn, o = {}) => withState({ d: { chefs: { c: { ...chefs.c, blocked: o.off || [], mins: o.mins || {} } }, recipes: {}, receipts: {}, menus: { cake: { chefId: 'c', name: 'Cake', service: 'order', price: 70, recipeIds: [], cost: { k: 2, m: 150, t: 180, sizes: [] } }, tin: { chefId: 'c', name: 'Tin', service: 'order', price: 20, recipeIds: [], cost: { k: 1, m: 30, t: 0, sizes: [] } }, din: { chefId: 'c', name: 'D', service: 'dinner', price: 90, recipeIds: [] } }, jobs: Object.fromEntries(jobs.map(j => [j.id, j])) } }, fn);
  const ord = (id, o = {}) => ({ id, chefId: 'c', service: 'order', status: 'booked', date: '2027-03-05', time: '15:00', how: 'pickup', items: [{ id: 'cake', q: 1, p: 70, x: 1 }], payments: [], ...o }), at = (b, x) => (Date.parse(b.d + 'T00:00Z') / 6e4) + b[x];
  const check = (bs, off = []) => { const T = () => JSON.stringify(bs.map(b => [b.j.id, b.w, b.d, b.s, b.e])), day = {}; const xs = [...bs].sort((a, b) => at(a, 's') - at(b, 's'));
    xs.forEach((b, i) => { assert.ok(b.e > b.s, T()); if (i) assert.ok(at(b, 's') >= at(xs[i - 1], 'e'), 'overlap ' + T()); if (b.j.service === 'order') { assert.ok(!off.includes(b.d), 'day off ' + T()); if (b.w !== 'drive') assert.ok(b.s >= 420 && b.e <= 1380, 'night ' + T()); if (b.w !== 'clean') day[b.d] = (day[b.d] || 0) + b.e - b.s; } }); assert.ok(Object.values(day).every(x => x <= 600), JSON.stringify(day)); };
  const one = (bs, j) => { const of = w => bs.filter(b => (b.js || [b.j]).some(x => x.id === j.id) && b.w === w), end = Date.parse(j.date + 'T' + j.time + 'Z') / 6e4, mk = of('cook'), pk = of('serve'); assert.ok(pk.every(b => at(b, 'e') <= end)); assert.ok(at(pk[0], 's') - at(mk.at(-1), 'e') >= M.waitOf(j)); assert.ok(of('shop').every(b => at(b, 'e') <= at(mk[0], 's'))); if (j.how === 'delivery') assert.equal(at(of('drive')[0], 'e'), end);
    const work = bs.filter(b => b.j.id === j.id && !['drive', 'shop'].includes(b.w)).reduce((a, b) => a + b.e - b.s, 0) + M.stepsOf(j).shop, dr = j.how === 'delivery' ? M.minsOf(j).drive * 2 : 0; assert.ok(Math.abs(work - (M.profit(j).hrs * 60 - dr)) <= 15, `${j.id} ${work} ${M.profit(j).hrs * 60 - dr}`); };
  const a = ord('a'); run([a], () => { const bs = blocks(a, a.date); check(bs); one(bs, a); assert.deepEqual(bs, allBlocks([a])); });
  const many = [a, ord('b'), ord('c', { time: '10:00', how: 'delivery' }), ord('d', { items: [{ id: 'cake', q: 9, p: 70, x: 1 }] }), ord('e', { date: '2027-03-06', time: '07:30', items: [{ id: 'tin', q: 1, p: 20, x: 1 }] }), ord('f', { hours: 4, how: 'delivery', time: '18:00' }), { id: 'v', chefId: 'c', service: 'dinner', menuId: 'din', guests: 6, date: '2027-03-04', time: '18:00', status: 'booked', payments: [], food: 'chef' }];
  run(many, () => { const bs = allBlocks(many), off = ['2027-03-03']; check(bs, off); for (const j of many.filter(j => j.service === 'order')) { one(bs, j); assert.deepEqual(blocks(j, j.date), bs.filter(b => (b.js || [b.j]).some(x => x.id === j.id)).map(b => ({ ...b, j }))); } }, { off: ['2027-03-03'] });
  const two = [ord('a', { how: 'delivery' }), ord('b', { how: 'delivery', time: '15:20' }), ord('c', { how: 'delivery', time: '19:00' })]; run(two, () => assert.deepEqual(two.map(j => blocks(j, j.date).find(b => b.w === 'drive').clash), [true, true, false]));
  const big = ord('g', { items: [{ id: 'cake', q: 64, p: 70, x: 1 }], date: '2027-05-20' }); run([big], () => { const bs = blocks(big, big.date); check(bs); one(bs, big); assert.ok(bs.filter(b => b.w === 'clean').every(b => b.d <= big.date && b.e - b.s <= 240)); }, { mins: { o_clean: 200 } });
  const am = ord('m', { how: 'delivery', date: '2027-03-03', time: '10:30' }); run([am, many.at(-1)], () => assert.equal(blocks(am, am.date).find(b => b.w === 'drive').clash, false)); // the dinner's shopping can move
  run([a, ord('z', { status: 'done' }), ord('y', { status: 'cancelled' })], () => assert.ok(orderPlan('c').every(b => b.j.id === 'a')));
  run([a], () => assert.equal(blocks(a, a.date).length, 4), { off: Array.from({ length: 200 }, (_, i) => new Date(Date.UTC(2026, 8, 1) + i * 864e5).toISOString().slice(0, 10)) }); // no free day at all still gives a plan
  const t0 = Date.now(), lots = Array.from({ length: 120 }, (_, i) => ord('o' + i, { date: new Date(Date.UTC(2027, 2, 1) + i % 40 * 864e5).toISOString().slice(0, 10), time: `${9 + i % 9}:00`.padStart(5, '0') })); run(lots, () => { const bs = allBlocks(lots); check(bs); lots.forEach(j => one(bs, j)); }); assert.ok(Date.now() - t0 < 3000, 'too slow');
});

test('orders made close together share one shopping trip and one list', () => {
  const ing = (n, q, u) => ({ n, q, u, a: 'Dairy', c: 2 }), run = (jobs, fn) => withState({ d: { chefs: { c: { ...chefs.c, blocked: [], mins: {} } }, receipts: {}, recipes: { r: { chefId: 'c', name: 'Cake', serves: 1, allergens: [], ing: [ing('unsalted butter', 1.1, 'lb'), ing('sugar', 2, 'cup')] }, s: { chefId: 'c', name: 'Tart', serves: 1, allergens: [], ing: [ing('unsalted butter', .4, 'lb')] } }, menus: { cake: { chefId: 'c', name: 'Cake', service: 'order', price: 70, recipeIds: ['r'], cost: { k: 0, m: 0, t: 0, sizes: [] } }, tart: { chefId: 'c', name: 'Tart', service: 'order', price: 20, recipeIds: ['s'] } }, jobs: Object.fromEntries(jobs.map(j => [j.id, j])) } }, fn);
  const o = (id, date, x = {}) => ({ id, chefId: 'c', service: 'order', status: 'booked', date, time: '15:00', how: 'pickup', client: { name: id }, items: [{ id: 'cake', q: 1, p: 70, x: 1 }], payments: [], ...x }), shops = () => orderPlan('c').filter(b => b.w === 'shop'), ids = j => tripOf(j).map(x => x.id).sort().join('');
  const a = o('a', '2027-03-05'), b = o('b', '2027-03-06'), c = o('c', '2027-03-07', { items: [{ id: 'tart', q: 2, p: 20, x: 1 }] }), far = o('d', '2027-03-08');
  run([far, c, b, a], () => { const s = shops(); assert.equal(s.length, 2); assert.deepEqual(s[0].js.map(j => j.id), ['a', 'b', 'c']); assert.equal(s[0].d, '2027-03-04'); assert.equal(s[0].s, 600); assert.equal(s[0].e - s[0].s, 45); assert.equal(s[1].d, '2027-03-07'); assert.equal(ids(b), 'abc'); assert.equal(ids(far), 'd'); // 30 minutes, and a quarter of 30 twice
    assert.equal(blocks(c, c.date).find(x => x.w === 'shop').d, '2027-03-04'); const l = tripList(tripOf(a)), y = l.find(x => /butter/.test(x.n)); assert.ok(Math.abs(y.q - 3) < 1e-9); assert.deepEqual(y.free.map(f => f.j.id), ['a', 'b', 'c']); assert.equal(l.find(x => x.n === 'sugar').for.length, 2); });
  run([{ ...a, checks: { r_shop0: true } }, b, c], () => { assert.equal(ids(b), 'bc'); assert.equal(shops().length, 2); }); // already shopped for
  run([a, { ...b, status: 'approved' }], () => { assert.equal(shops()[0].js.length, 2); assert.equal(ids(a), 'a'); assert.equal(ids({ ...b, status: 'approved' }), ''); }); // nothing is bought before it is paid
  run([{ ...a, checks: { g_unsalted_butter_lb: true } }, b], () => { const y = tripList(tripOf(b)).find(x => /butter/.test(x.n)); assert.ok(!y.done); assert.ok(Math.abs(y.left - 1.1) < 1e-9); });
  run([{ ...a, allergies: ['milk'] }, b], () => { const f = tripList(tripOf(b)).find(x => /butter/.test(x.n)).for; assert.deepEqual(f.map(x => x.stop), [true, false]); assert.ok(Math.abs(tripList(tripOf(b)).find(x => /butter/.test(x.n)).q - 1.1) < 1e-9); });
});

test('on a shared list, one person\'s unsafe label never hides or ticks another\'s', async () => {
  const { J } = await import('../../src/ui/v.js'); await import('../../src/ui/chef.js'); const K = 'chocolate_chips_cup';
  const page = (jobs, fn) => withState({ me: 'c', d: { chefs: { c: { ...chefs.c, blocked: [], mins: {}, services: ['order'] } }, receipts: {}, recipes: { r: { chefId: 'c', name: 'Cookies', course: 'Baked goods', serves: 1, allergens: [], ing: [{ n: 'chocolate chips', q: 1, u: 'cup', c: 4, a: 'Pantry' }] } }, menus: { k: { chefId: 'c', name: 'Cookies', service: 'order', price: 20, recipeIds: ['r'] } }, jobs: Object.fromEntries(jobs.map(j => [j.id, j])) } }, () => fn(J.groceries(jobs[0], { c: M.calc(jobs[0]) }), tripList(tripOf(jobs[0]))[0]));
  const p = (id, allergies, x = {}) => ({ id, chefId: 'c', service: 'order', how: 'pickup', date: '2027-03-05', time: '12:00', status: 'booked', area: 'atlF', payments: [], client: { name: 'N' + id }, allergies, other: '', labels: {}, checks: {}, items: [{ id: 'k', n: 'Cookies', q: 1, x: 1, p: 20 }], ...x });
  const ann = p('a', ['soy'], { labels: { [K]: 'bad' } }), bob = p('b', ['peanuts']), cy = p('c', []), wes = p('w', [], { other: 'chocolate' });
  page([ann, bob, cy], (html, y) => { assert.match(html, /data-lab="b\|chocolate_chips_cup\|[abc,]{5}"/); assert.match(html, /Unsafe for Na/); assert.match(html, /Not counted: Na 1 cup/); assert.equal(y.q, 2); });
  page([ann, { ...bob, labels: { [K]: 'ok' }, checks: { ['g_' + K]: true } }, cy], (html, y) => { assert.match(html, /data-ck="(b,c|c,b)\|g_chocolate_chips_cup"/); assert.equal(y.left, 1); assert.ok(!y.done); });
  page([ann, wes], (html, y) => { assert.ok(!/data-ck="[^"]*\|g_/.test(html)); assert.ok(!y.done); assert.match(html, /Not for Nw/); });
  page([bob, wes, cy], html => assert.match(html, /data-lab="b\|/));
});
test('dinners, catering, classes and meal prep join the shared shopping trip', () => {
  const ing = (n, q) => ({ n, q, u: 'lb', a: 'Dairy', c: 2 }), menu = service => ({ chefId: 'c', name: service, service, price: 60, recipeIds: ['r'] });
  const run = (jobs, fn, blocked = []) => withState({ d: { chefs: { c: { ...chefs.c, blocked, mins: {} } }, receipts: {}, recipes: { r: { chefId: 'c', name: 'Cake', serves: 1, allergens: [], ing: [ing('unsalted butter', 1)] } }, menus: { order: menu('order'), dinner: menu('dinner'), event: menu('event'), class: menu('class'), prep: menu('prep') }, jobs: Object.fromEntries(jobs.map(j => [j.id, j])) } }, fn);
  const o = (id, service, date, x = {}) => ({ id, chefId: 'c', service, status: 'booked', date, time: '18:00', guests: 6, meals: 2, weeks: 1, food: 'chef', client: { name: id }, payments: [], ...(service === 'order' ? { how: 'pickup', items: [{ id: 'order', q: 1, p: 60, x: 1 }] } : { menuId: service }), ...x });
  const shops = js => allBlocks(js).filter(b => b.w === 'shop'), ids = j => tripOf(j).map(x => x.id).sort().join(''), at = (b, x) => Date.parse(b.d + 'T00:00Z') / 6e4 + b[x];
  const all_ = [o('a', 'order', '2027-03-05'), o('b', 'dinner', '2027-03-05'), o('c', 'event', '2027-03-06', { guests: 20 }), o('d', 'class', '2027-03-06', { time: '10:30' })];
  run(all_, () => { const s = shops(all_); assert.equal(s.length, 1); assert.equal(s[0].js.length, 4); assert.equal(s[0].d, '2027-03-04'); assert.equal(ids(all_[1]), 'abcd'); assert.equal(tripList(tripOf(all_[1])).length, 1); assert.ok(Math.abs(tripList(tripOf(all_[1]))[0].q - all_.reduce((a, j) => a + groceries(j)[0].q, 0)) < 1e-9);
    const top = Math.max(...all_.map(j => M.stepsOf(j).shop)), sum = all_.reduce((a, j) => a + M.stepsOf(j).shop, 0); assert.ok(Math.abs(s[0].e - s[0].s - (top + (sum - top) / 4)) <= 3);
    for (const j of all_) { const bs = blocks(j, j.date); assert.equal(bs.filter(b => b.w === 'shop').length, 1); assert.ok(bs.filter(b => b.w !== 'shop').every(b => at(b, 's') >= at(bs.find(x => x.w === 'shop'), 'e'))); assert.ok(bs.every(b => b.j.id === j.id)); } });
  run([all_[0], o('e', 'dinner', '2027-03-07')], () => { assert.equal(ids(all_[0]), 'a'); }); // three days is too long for raw food
  run([all_[1], o('h', 'dinner', '2027-03-05', { time: '12:00', food: 'host' }), o('p', 'prep', '2027-03-05', { time: '09:00' })], () => { assert.equal(ids(all_[1]), 'bp'); assert.equal(ids(o('h', 'dinner', '2027-03-05', { food: 'host' })), ''); });
  const solo = o('s', 'dinner', '2027-03-05'); run([solo], () => { assert.deepEqual(blocks(solo, solo.date).map(b => [b.w, b.d, b.s, b.e]).slice(0, 2), [['shop', '2027-03-04', 600, 660], ['prep', '2027-03-05', 830, 890]]); });
  run([solo], () => { const b = blocks(solo, solo.date)[0]; assert.equal(b.d, '2027-03-03'); }, ['2027-03-04']);
  run([{ ...solo, checks: { r_shop0: true } }, all_[0]], () => assert.equal(ids(all_[0]), 'a'));
  // A plan of three weeks: each visit has its own trip, and the list is for the next one.
  const plan = (x = {}) => o('p', 'prep', '2027-03-05', { weeks: 3, time: '10:00', guests: 2, meals: 10, ...x }), w2 = o('z', 'order', '2027-03-12'), w1 = o('y', 'dinner', '2027-03-05');
  run([plan(), w1, w2], () => { const s = shops([plan(), w1, w2]); assert.deepEqual(s.map(b => [b.d, b.js.map(j => j.id).sort().join('')]), [['2027-03-04', 'py'], ['2027-03-11', 'pz'], ['2027-03-18', 'p']]); assert.equal(ids(plan()), 'py'); assert.equal(ids(w2), 'z'); // week 2 joins later
    for (const d of ['2027-03-05', '2027-03-12', '2027-03-19']) assert.equal(blocks(plan(), d).filter(b => b.w === 'shop').length, 1); assert.equal(blocks(plan(), '2027-03-12').find(b => b.w === 'shop').d, '2027-03-11'); assert.deepEqual(s[1].on.map(x => x.now).sort(), [false, true]); });
  const done1 = plan({ visits: ['2027-03-05'] }); run([done1, w2], () => { assert.equal(M.thisVisit(done1), '2027-03-12'); assert.equal(ids(done1), 'pz'); assert.equal(ids(w2), 'pz'); });
  setClock(() => new Date('2027-03-10T15:00:00Z')); run([plan(), w2], () => { assert.equal(M.weekOf(plan()), 1); assert.equal(ids(w2), 'pz'); }); setClock(T0); // a visit nobody marked is over all the same
  const when = (iso, fn) => { setClock(() => new Date(iso)); try { fn(); } finally { setClock(T0); } }, late = plan({ time: '21:30' });
  when('2027-03-06T05:10:00Z', () => assert.equal(M.thisVisit(late), '2027-03-05')); // ten past midnight in New York: still cleaning up
  when('2027-03-06T15:00:00Z', () => { assert.equal(M.thisVisit(late), '2027-03-12'); assert.equal(M.thisVisit(plan({ wk: '2027-03-05' })), '2027-03-05'); }); // a page left open keeps the week it was loaded for
  when('2027-03-25T15:00:00Z', () => assert.equal(M.thisVisit(plan()), '2027-03-19')); // over and never marked: stays on the last visit
  when('2027-03-19T23:00:00Z', () => { for (const visits of [['2027-03-12', '2027-03-19'], ['2027-03-05', '2027-03-19']]) assert.equal(M.thisVisit(plan({ visits })), '2027-03-19'); }); // an old visit nobody marked never comes back
  when('2027-03-06T17:00:00Z', () => {
    for (const s1 of ['booked', 'done']) for (const s2 of ['booked', 'done']) { const a = o('a', 'order', '2027-03-05', { time: '18:00', status: s1, checks: { r_shop0: true } }), b = o('b', 'dinner', '2027-03-05', { status: s2, checks: { r_shop0: true } }); run([a, b], () => { for (const x of [a, b]) assert.equal(splitOf(x).map(y => y.id).sort().join(''), 'ab', s1 + s2); }); }
    const a = plan({ time: '17:00', visits: ['2027-03-05'] }), b = o('y', 'dinner', '2027-03-05', { checks: { r_shop0: true } }); run([a, b], () => { for (const x of [a, b]) assert.equal(splitOf(x).map(y => y.id).sort().join(''), 'py'); }, [6, 7, 8, 9, 10, 11].map(x => '2027-03-' + String(x).padStart(2, '0')));
  });
  const over = plan({ weeks: 1, visits: ['2027-03-05'] }), eve = o('v', 'order', '2027-03-05', { time: '20:00' }); run([over, eve], () => assert.equal(ids(eve), 'v')); // a finished visit needs no more shopping
  const six = plan({ time: '17:00' }); run([six], () => { const v = blocks(six, '2027-03-05').at(-1), w = blocks(six, '2027-03-12').find(b => b.w === 'shop'); assert.ok(w.d > v.d || (w.d === v.d && w.s >= v.e), 'next week is bought after this visit'); }, [6, 7, 8, 9, 10, 11].map(x => '2027-03-' + String(x).padStart(2, '0')));
  when('2027-03-05T23:00:00Z', () => { const a = plan({ visits: ['2027-03-05'] }), b = o('b', 'order', '2027-03-06', { time: '20:00', checks: { r_shop0: true } }); run([a, b], () => assert.equal(splitOf(b).map(x => x.id).sort().join(''), 'bp')); }); // a receipt added after the visit is still split
  const dn = (id, date, x) => o(id, 'dinner', date, x), day = j => blocks(j, j.date).find(b => b.w === 'shop').d;
  const p = o('p', 'order', '2027-03-09', { time: '20:00' }), q = dn('q', '2027-03-10'); run([p, q], () => { assert.equal(day(p), '2027-03-04'); assert.equal(day(q), '2027-03-09'); assert.equal(ids(q), 'q'); }, ['2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08']); // days off never make a dinner's food old
  setClock(() => new Date('2027-03-05T15:00:00Z')); try {
    const tonight = dn('t', '2027-03-05'), next = dn('n', '2027-03-06'), cake = o('k', 'order', '2027-03-07', { time: '10:00' }), old = dn('l', '2027-03-04'); run([tonight, next, cake, old], () => { assert.equal(day(tonight) < '2027-03-05', true); assert.equal(day(next), '2027-03-05'); assert.equal(ids(next), 'kn'); assert.ok(!ids(tonight).includes('n')); });
  } finally { setClock(T0); }
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n; const K = ['order', 'dinner', 'event', 'class', 'prep'];
  for (let t = 0; t < 150; t++) { const js = Array.from({ length: 1 + rnd(8) }, (_, i) => o('j' + i, K[rnd(4)], '2027-03-' + String(5 + rnd(12)).padStart(2, '0'), { time: String(9 + rnd(10)).padStart(2, '0') + ':00', guests: 2 + rnd(80) })); run(js, () => { const s = shops(js); for (const j of js) { const mine = s.filter(b => b.js.some(x => x.id === j.id)); assert.ok(mine.length, 'lost'); const rest = blocks(j, j.date).filter(b => b.w !== 'shop'); assert.ok(Math.max(...mine.map(b => at(b, 'e'))) <= Math.min(...rest.map(b => at(b, 's'))), 'shops too late ' + JSON.stringify([j, mine.map(b => [b.d, b.s, b.e]), rest.map(b => [b.w, b.d, b.s])])); if (mine[0].js.length > 1 && j.service !== 'order') assert.ok((Date.parse(rest[0].d) - Date.parse(mine.at(-1).d)) / 864e5 <= 2 || mine[0].js[0].id === j.id, 'food too old'); } }, Array.from({ length: rnd(5) }, () => '2027-03-' + String(3 + rnd(14)).padStart(2, '0'))); }
});
