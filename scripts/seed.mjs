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

const url = process.env.DATABASE_URL || ''; if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw Error('This only runs against a local database.');
const sql = postgres(url), auth = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } }).auth.admin;
const d = JSON.parse(readFileSync(new URL('./sample.json', import.meta.url), 'utf8')), shift = Math.round((pd(today()) - pd('2026-12-22')) / 864e5);
const id = (k, x) => { const s = createHash('sha256').update('ladle:' + k + ':' + x).digest('hex'); return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-8${s.slice(17, 20)}-${s.slice(20, 32)}`; };
const move = s => addD(s, shift) + s.slice(10), at = s => new Date(move(s) + ':00-05:00');
async function user(email) { const [old] = await sql`select id from auth.users where email = ${email}`; if (old) return old.id; const { data, error } = await auth.createUser({ email, email_confirm: true }); if (error) throw error; return data.user.id; }

const [had] = await sql`select 1 from chefs where slug = 'nia'`; if (had) { console.log('Sample data is already there.'); process.exit(0); }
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
console.log('Added 3 chefs and 5 bookings. Sign in as nia@example.com (chef), dana@example.com (client) or owner@example.com. The code arrives at http://127.0.0.1:54324');
process.exit(0);
