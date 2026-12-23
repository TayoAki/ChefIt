/* The cost calculator, checked against sums done by hand. */
import test from 'node:test'; import assert from 'node:assert/strict';
import { amt, minsEach, sizeUp, useCost, visitUp } from '../../src/core/cost.js'; import { S, withState } from '../../src/core/state.js'; import * as M from '../../src/core/maths.js';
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
