/* Fills a LOCAL database with the made-up chefs, clients and bookings from the prototype. Run: npm run seed */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { addD, cents, today, pd } from '../src/core/util.js';
import { withState } from '../src/core/state.js';
import { calc, freeze, dates } from '../src/core/maths.js';
import { termLines } from '../src/core/words.js';
import { detect } from '../src/core/safety.js';
import { useCost } from '../src/core/cost.js';

const url = process.env.DATABASE_URL || ''; if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw Error('This only runs against a local database.');
const sql = postgres(url), auth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } }).auth.admin;
const d = JSON.parse(readFileSync(new URL('./sample.json', import.meta.url), 'utf8')), shift = Math.round((pd(today()) - pd('2026-12-22')) / 864e5);
const id = (k, x) => { const s = createHash('sha256').update('ladle:' + k + ':' + x).digest('hex'); return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-8${s.slice(17, 20)}-${s.slice(20, 32)}`; };
const move = s => addD(s, shift) + s.slice(10), at = s => new Date(move(s) + ':00-05:00');
async function user(email) { const [old] = await sql`select id from auth.users where email = ${email}`; if (old) return old.id; const { data, error } = await auth.createUser({ email, email_confirm: true }); if (error) throw error; return data.user.id; }

/** A home baker who sells to order, and a caterer who also teaches. */
async function kitchens() {
  const ing = (n, q, u, a, c, pc, pq, pu) => { const x = { n, q, u, a, ...(pc ? { pc, pq, pu } : {}) }; return { ...x, c: cents(useCost(x)?.c ?? c), ...(pc ? { pc: cents(pc) } : {}) }; }, days = [2, 3, 4, 5, 6];
  const add = async (k, c, p, pay, recipes, menus) => {
    const uid = await user(k + '@example.com'), cid = id('chef', k);
    await sql`insert into chefs ${sql({ id: cid, user_id: uid, slug: k, approved: true, ...c })}`; await sql`insert into chef_private ${sql({ chef_id: cid, target_cents: 3500, mile_cents: 70, run_cents: p.run || 0, mins: sql.json(p.mins || {}), pickup_at: p.at || '' })}`; await sql`insert into chef_pay ${sql({ chef_id: cid, pay })}`;
    for (const [r, x] of Object.entries(recipes)) await sql`insert into recipes ${sql({ id: id('recipe', r), chef_id: cid, name: x.name, course: x.course, serves: x.serves, allergens: [], steps: x.steps, ing: sql.json(x.ing) })}`;
    for (const [r, x] of Object.entries(menus)) { const rs = x.of.map(i => recipes[i]); await sql`insert into menus ${sql({ id: id('menu', r), chef_id: cid, name: x.name, descr: x.descr, service: x.service, price_cents: x.price, img: x.img, unit: x.unit || '', min_qty: x.min || 1, sizes: sql.json(x.sizes || []), flavors: x.flavors || [], recipe_ids: x.of.map(i => id('recipe', i)), dishes: sql.json(rs.map(i => ({ name: i.name, course: i.course, allergens: detect(i) }))) })}`; if (x.cost) await sql`insert into menu_costs ${sql({ menu_id: id('menu', r), chef_id: cid, pack_cents: x.cost[0] || 0, mins: x.cost[1] || 0, sizes: sql.json((x.sizes || []).map((z, i) => ({ n: z.n, k: x.cost[2][i][0], m: x.cost[2][i][1] }))) })}`; }
  };
  await add('ruby', { trade: 'baker', name: 'Ruby Lane Bakes', tag: 'Layer cakes, cookies and sourdough from a home kitchen', bio: 'I bake to order in Kirkwood, in small batches with real butter. Tell me the date and what you are celebrating.', areas: 'Kirkwood and East Atlanta', cuisines: ['Cakes', 'Cookies and pastry', 'Bread'], services: ['order'], color: 'ember', art: 3, deposit_pct: 100, balance_days: 1, cancel_days: 3, rush_hours: 0, pickup: true, delivers: true, delivery_cents: 1500, order_min_cents: 2500, lead_days: 3, orders_a_day: 4, open_days: days, open_from: '10:00', open_to: '18:00', kitchen: 'home', home_id: 'State ID GA-00000 (sample)', home_phone: '404-555-0142' }, { at: '214 Sample Street NE, Atlanta 30317', run: 200 }, 'Zelle to 404-555-0142.', {
    vcake: { name: 'Vanilla layer cake', course: 'Baked goods', serves: 1, steps: 'Bake two 8 inch layers at 350°F for 30 minutes. Cool fully, then fill and frost.', ing: [ing('all-purpose flour', 3, 'cup', 'Pantry', 0, 5.5, 5, 'lb'), ing('unsalted butter', 1.5, 'lb', 'Dairy', 0, 5, 1, 'lb'), ing('eggs', 4, 'each', 'Dairy', 0, 4.8, 1, 'dozen'), ing('whole milk', 1, 'cup', 'Dairy', 0, 4.6, 1, 'gallon'), ing('sugar', 5, 'cup', 'Pantry', 0, 4.2, 4, 'lb'), ing('vanilla extract', 2, 'tbsp', 'Pantry', 0, 24, 8, 'oz')] },
    choc: { name: 'Brown butter chocolate chip cookies', course: 'Baked goods', serves: 2, steps: 'Brown the butter, rest the dough overnight, bake at 375°F for 11 minutes. One batch makes 24 cookies, two dozen.', ing: [ing('all-purpose flour', 2.5, 'cup', 'Pantry', .9), ing('unsalted butter', .5, 'lb', 'Dairy', 2.5), ing('eggs', 2, 'each', 'Dairy', .8), ing('brown sugar', 1.5, 'cup', 'Pantry', 1.4), ing('chocolate chips', 12, 'oz', 'Pantry', 4.2)] },
    sour: { name: 'Country sourdough', course: 'Baked goods', serves: 2, steps: 'Mix, fold four times, shape, prove overnight. Bake covered at 475°F.', ing: [ing('bread flour', 2, 'lb', 'Pantry', 2.4), ing('sea salt', 1, 'tbsp', 'Pantry', .2)] },
    cup: { name: 'Vanilla cupcakes', course: 'Baked goods', serves: 2, steps: 'Bake at 350°F for 18 minutes. One batch makes two dozen.', ing: [ing('all-purpose flour', 2.75, 'cup', 'Pantry', 1), ing('unsalted butter', 1, 'lb', 'Dairy', 5), ing('eggs', 4, 'each', 'Dairy', 1.6), ing('whole milk', 1, 'cup', 'Dairy', .6), ing('sugar', 4, 'cup', 'Pantry', 2.4)] } }, {
    cake: { name: 'Celebration cake', descr: 'Soft layers and silky buttercream, finished the way you like.', service: 'order', unit: 'each', price: 6800, img: 'cake', of: ['vcake'], cost: [0, 0, [[250, 80], [350, 110], [800, 220]]], sizes: [{ n: '6 inch, serves 10', p: 6800, x: .6 }, { n: '8 inch, serves 20', p: 9500, x: 1 }, { n: 'Two tier, serves 40', p: 18500, x: 2 }], flavors: ['Vanilla', 'Lemon', 'Strawberry'] },
    cookies: { name: 'Brown butter cookies', descr: 'Crisp edges, soft middles, big chocolate chips.', service: 'order', unit: 'dozen', price: 2800, img: 'cookies', of: ['choc'], cost: [60, 30] },
    cupcakes: { name: 'Cupcakes', descr: 'Swirled high with buttercream.', service: 'order', unit: 'dozen', price: 4200, img: 'cupcakes', of: ['cup'], cost: [150, 45] },
    loaf: { name: 'Country sourdough', descr: 'A crackly crust and an open crumb.', service: 'order', unit: 'loaf', price: 1100, img: 'bread', of: ['sour'], cost: [25, 12] } });
  // One order from Dana, asked for but not priced yet, because it has a custom message on it.
  const line = (m, n, u, s, f, t, q, p, x) => ({ id: id('menu', m), n, u, s, f, t, q, p, x }), dana = await user('dana@example.com'), oid = id('job', 'cake'); let day = addD(today(), 9); while (!days.includes(pd(day).getDay())) day = addD(day, 1);
  await sql`insert into bookings ${sql({ id: oid, chef_id: id('chef', 'ruby'), client_id: dana, client_name: 'Dana Whitfield', client_email: 'dana@example.com', client_phone: '404-555-0134', service: 'order', how: 'pickup', date: day, time: '14:00', guests: 1, meals: 1, weeks: 1, occasion: '', budget_cents: 0, allergies: ['tree nuts'], other: '', severe: false, diet: '', equip: [], food: 'chef', gear: 'host', cook: 'home', address: '', area: 'atlF', notes: 'It is a surprise, so please message me and do not call.', status: 'new', items: sql.json([line('cake', 'Celebration cake', 'each', '8 inch, serves 20', 'Lemon', 'Happy 60th, Walter', 1, 9500, 1), line('cookies', 'Brown butter cookies', 'dozen', '', '', '', 2, 2800, 1)]) })}`;
  await sql`insert into booking_private ${sql({ booking_id: oid, chef_id: id('chef', 'ruby') })}`;
  await add('sam', { trade: 'caterer', name: 'Sam Okoro Catering', tag: 'Generous spreads for offices, showers and weddings', bio: 'Cooks out of a licensed kitchen in East Point, with staff to set up and serve. Also runs small classes.', areas: 'All of metro Atlanta', cuisines: ['Southern', 'Barbecue'], services: ['event', 'class'], color: 'leaf', art: 2, deposit_pct: 40, balance_days: 5, cancel_days: 14, rush_hours: 72, rush_fee_cents: 15000, travel_cents: 6000, event_from_cents: 3200, event_min_cents: 80000, class_from_cents: 8500, class_min_cents: 51000 }, {}, 'Zelle or check to Sam Okoro Catering.', {
    slider: { name: 'Pulled chicken sliders', course: 'Main', serves: 20, steps: 'Braise, pull, and hold above 135°F.', ing: [ing('chicken thighs', 8, 'lb', 'Meat and fish', 28), ing('slider rolls', 40, 'each', 'Pantry', 14), ing('barbecue sauce', 32, 'oz', 'Pantry', 7)] },
    slaw: { name: 'Peach vinegar slaw', course: 'Side', serves: 20, steps: 'Dress it an hour ahead and keep it below 41°F.', ing: [ing('green cabbage', 2, 'each', 'Produce', 6), ing('peach vinegar', 1, 'cup', 'Pantry', 9), ing('olive oil', .75, 'cup', 'Pantry', 5)] },
    pasta: { name: 'Hand-rolled pasta', course: 'Main', serves: 8, steps: 'Mix, rest 30 minutes, roll and cut together.', ing: [ing('all-purpose flour', 2, 'lb', 'Pantry', 2), ing('eggs', 10, 'each', 'Dairy', 4), ing('parmesan', .5, 'lb', 'Dairy', 9)] } }, {
    spread: { name: 'Sunday spread', descr: 'Sliders, slaw and all the sides, set up and served.', service: 'event', price: 3200, img: 'trays', of: ['slider', 'slaw'] },
    klass: { name: 'Fresh pasta night', descr: 'Roll it, cut it and eat it together. Two hours, for beginners.', service: 'class', price: 8500, img: 'board', of: ['pasta'] } });
}
const [had] = await sql`select 1 from chefs where slug = 'nia'`, [more] = await sql`select 1 from chefs where slug = 'ruby'`;
if (!more) await kitchens();
if (had) { console.log(more ? 'Sample data is already there.' : 'Added a baker and a caterer. Sign in as ruby@example.com or sam@example.com.'); process.exit(0); }
for (const [k, c] of Object.entries(d.chefs)) {
  const uid = await user(k + '@example.com');
  await sql`insert into chefs ${sql({ id: id('chef', k), user_id: uid, slug: k, approved: true, name: c.name, tag: c.tag, bio: c.bio, areas: c.areas, cuisines: c.cuisines, services: c.services, color: ['beet', 'leaf', 'ember', 'slate'][(c.art - 1) % 4], art: c.art, from_cents: cents(c.from), min_cents: cents(c.min), prep_from_cents: cents(c.prepFrom), prep_min_cents: cents(c.prepMin), travel_cents: cents(c.travel), rush_fee_cents: cents(c.rushFee), rush_hours: c.rushHours, deposit_pct: c.depositPct, balance_days: c.balanceDays, cancel_days: c.cancelDays, blocked: (c.blocked || []).map(move) })}`;
  await sql`insert into chef_private ${sql({ chef_id: id('chef', k), target_cents: cents(c.target), mile_cents: cents(c.mileCost), mins: sql.json(c.mins) })}`;
  await sql`insert into chef_pay ${sql({ chef_id: id('chef', k), pay: k === 'nia' ? 'Zelle to 404-555-0100 or Cash App $niacooks.' : c.pay })}`;
}
for (const [k, r] of Object.entries(d.recipes)) await sql`insert into recipes ${sql({ id: id('recipe', k), chef_id: id('chef', r.chefId), name: r.name, course: r.course, serves: r.serves, allergens: r.allergens, steps: r.steps, ing: sql.json(r.ing.map(i => ({ ...i, c: cents(i.c) }))) })}`;
for (const [k, x] of Object.entries(d.menus)) { const rs = (x.recipeIds || []).map(i => d.recipes[i]); await sql`insert into menus ${sql({ id: id('menu', k), chef_id: id('chef', x.chefId), name: x.name, descr: x.desc, service: x.service, price_cents: cents(x.price), img: x.img || '', recipe_ids: (x.recipeIds || []).map(i => id('recipe', i)), dishes: sql.json(rs.length ? rs.map(r => ({ name: r.name, course: r.course, allergens: detect(r) })) : x.dishes) })}`; }
const tax = (await sql`select area, from_date::text as f, to_date::text as t, rate::float8 as rate from tax_rates`).reduce((o, r) => { (o[r.f] ||= { from: r.f, to: r.t, r: {} }).r[r.area] = r.rate; return o; }, {});
const world = { d: { ...d, jobs: {} }, tax: Object.values(tax) };
for (const [k, j0] of Object.entries(d.jobs)) {
  const j = { ...j0, id: k, date: addD(j0.date, shift), createdAt: move(j0.createdAt) }, bid = id('job', k), uid = await user(j.client.email), mn = d.menus[j.menuId], sent = !['new', 'changes', 'declined'].includes(j.status);
  const x = withState(world, () => { const q = sent ? freeze(j) : null, y = { ...j, quote: q || j.quote }; return { q, c: calc(y), terms: sent ? termLines(y) : [] }; });
  const money = Object.fromEntries(Object.entries(x.q || {}).map(([a, b]) => [a, ['price', 'min', 'travel', 'helper', 'rush', 'discount', 'gest', 'cover', 'dep'].includes(a) ? cents(b) : b]));
  const menu = { name: mn.name, desc: mn.desc, service: mn.service, price: cents(mn.price), img: mn.img || '', photo: '', dishes: mn.recipeIds?.length ? mn.recipeIds.map(i => ({ name: d.recipes[i].name, course: d.recipes[i].course, allergens: detect(d.recipes[i]) })) : mn.dishes };
  await sql`insert into bookings ${sql({ id: bid, chef_id: id('chef', j.chefId), client_id: uid, client_name: j.client.name, client_email: j.client.email, client_phone: j.client.phone, service: j.service, date: j.date, time: j.time, guests: j.guests, meals: j.meals || 1, weeks: j.weeks || 1, occasion: j.occasion, budget_cents: cents(j.budget), menu_id: id('menu', j.menuId), menu: sql.json(menu), allergies: j.allergies, other: j.other, severe: !!j.severe, diet: j.diet, equip: j.equip, food: j.food, gear: j.gear, cook: j.cook, address: j.address, area: j.area, notes: j.notes, status: j.status, quote: sent ? sql.json(money) : null, created_at: at(j0.createdAt) })}`;
  await sql`insert into booking_private ${sql({ booking_id: bid, chef_id: id('chef', j.chefId), miles: j.miles ?? null, hours: j.hours || null })}`;
  await sql`insert into profiles ${sql({ user_id: uid, name: j.client.name, phone: j.client.phone })} on conflict do nothing`;
  if (['approved', 'booked'].includes(j.status)) for (const date of dates(j)) await sql`insert into chef_dates ${sql({ chef_id: id('chef', j.chefId), date, booking_id: bid })}`;
  if (j.signed) await sql`insert into agreements ${sql({ booking_id: bid, name: j.signed.name, signed_at: at(j0.signed.at), terms: x.terms, total_cents: cents(x.c.total), dep_cents: cents(x.c.dep), quote: sql.json(money), menu: sql.json(menu), booking: sql.json({}) })}`;
  // The deposit is whatever today's rules make it, so a booked sample is always fully covered.
  for (const p of j.payments) await sql`insert into payments ${sql({ booking_id: bid, chef_id: id('chef', j.chefId), kind: p.kind, cents: p.kind === 'deposit' ? cents(x.c.dep) : j.status === 'done' && p.kind === 'balance' ? Math.max(1, cents(x.c.total) - cents(x.c.dep)) : cents(p.amt), method: p.method, status: p.ok ? 'received' : 'pending', created_at: at(p.at), settled_at: p.ok ? at(p.at) : null })}`;
}
for (const r of Object.values(d.receipts)) await sql`insert into receipts ${sql({ chef_id: id('chef', r.chefId), store: r.store, cat: r.cat, total_cents: cents(r.total), date: addD(r.at, shift), parts: sql.json(r.parts.map(p => ({ jobId: id('job', p.jobId), cents: cents(p.amt) }))) })}`;
for (const x of Object.values(d.messages)) await sql`insert into messages ${sql({ booking_id: id('job', x.jobId), by: x.by, body: x.t, created_at: at(x.at), seen_at: x.seen ? at(x.at) : null })}`;
await user('owner@example.com');
console.log('Added 4 chefs, a baker, a caterer and 5 bookings. Sign in as nia@example.com (chef), ruby@example.com (baker), sam@example.com (caterer), dana@example.com (client) or owner@example.com. The code arrives at http://127.0.0.1:54324');
process.exit(0);
