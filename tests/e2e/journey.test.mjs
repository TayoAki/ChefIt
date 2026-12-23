/* A whole booking in real browsers: new chef, owner approval, new client, quote, signature, payment, cooking, review. Nothing is set up behind the scenes. */
import { test as it, after, before } from 'node:test'; import assert from 'node:assert/strict'; import { randomUUID } from 'node:crypto';
import { chromium, person, open, ready, code, mails, BASE } from './lib.mjs'; import { today, addD } from '../../src/core/util.js';
import { fakes, sql } from '../server/lib.mjs';
let broke = ''; const test = (n, fn) => it(n, async () => { if (broke) throw Error('Skipped after: ' + broke); try { await fn(); } catch (e) { broke = n; throw e; } }); // each step needs the one before
const tag = randomUUID().slice(0, 5), CH = `rosa-${tag}@example.com`, CL = `lee-${tag}@example.com`, NAME = `Rosa ${tag}`, SHOTS = process.env.SHOTS; let b, chef, owner, client, job, slug;
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };
const act = (p, a) => p.locator(`[data-a="${a}"], [data-a^="${a}:"]`).first();
const saved = (p, t) => p.waitForFunction(x => document.querySelector('#toast') && !document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes(x), t);
before(async () => { b = await chromium.launch(); [chef, owner] = await Promise.all([person(b, CH), person(b, 'owner@example.com')]); client = await person(b); });
after(async () => { await b.close(); await sql.end(); });

test('a new chef sets up a kitchen', async () => {
  const p = chef.p; await open(p, '/kitchen'); await p.fill('[id^=c_][id$=_name]', NAME); await p.fill('[id^=c_][id$=_tag]', 'Tex-Mex for a crowd'); await p.fill('[id^=c_][id$=_areas]', 'Atlanta'); await p.locator('label', { hasText: 'Weekly meal prep' }).first().click(); await p.locator('label', { hasText: 'Mexican' }).first().click();
  await p.locator('summary', { hasText: 'Prices' }).click(); for (const [k, x] of [['from', 90], ['min', 450], ['prepFrom', 18], ['prepMin', 200], ['travel', 25]]) await p.fill(`[id^=c_][id$=_${k}]`, String(x)); await p.locator('summary', { hasText: 'Getting paid' }).click(); await p.fill('[id^=c_][id$=_pay]', 'Zelle to rosa@example.com'); await p.locator('#bar .btn').click(); await saved(p, 'Your kitchen is ready'); await shot(p, 'new-kitchen');
});
test('the chef writes a recipe and a menu', async () => {
  const p = chef.p; await open(p, '/kitchen/recipes/new'); await p.fill('#r_n', 'Chicken enchiladas'); await p.selectOption('#r_c', 'Main'); await p.fill('#r_s', '8');
  const add = async (i, n, q, u, c) => { if (i) await act(p, 'rowadd').click(); const f = k => p.locator(`[data-row="${i}|${k}"]`); await f('n').fill(n); await f('q').fill(q); await f('u').fill(u); await f('c').fill(c); };
  await add(0, 'chicken thighs', '4', 'lb', '16'); await add(1, 'monterey jack cheese', '1', 'lb', '7'); await add(2, 'enchilada sauce', '2', 'can', '6'); await p.locator('#bar .btn').click(); await saved(p, 'Recipe saved'); assert.match(await p.locator('#view').textContent(), /contains milk/);
  await open(p, '/kitchen/menus/new'); await p.fill('#mn_n', 'Enchilada night'); await p.fill('#mn_p', '95'); await p.fill('#mn_d', 'Family style with all the sides.'); await p.locator('label', { hasText: 'Chicken enchiladas' }).click(); await p.locator('#bar .btn').click(); await saved(p, 'Menu saved');
});
test('the menu calculator follows what is typed and is right after saving', async () => {
  const p = chef.p; await open(p, '/kitchen/menus'); await p.locator('a.mc').first().click(); await p.waitForURL(/menus\/[0-9a-f-]{36}/); await ready(p); const out = () => p.textContent('[data-calc="v"]'); const [was, price] = [await out(), Number(await p.inputValue('#mn_p'))]; assert.match(was, /Full cost/);
  for (const [k, x] of [['pay', '50'], ['run', '20'], ['vg', '10'], ['vk', '2'], ['vm', '8'], ['vw', '1½'], ['vo', '35']]) await p.fill('#mn_' + k, x);
  const t = await out(); assert.match(t, /Ingredients for 10/); assert.match(t, /Packaging\$20/); assert.match(t, /Rentals and other costs\$35/); assert.match(t, /Kitchen, power and gas\$30/); assert.match(t, /with driving/); const sug = Number(t.match(/Use \$([\d.]+)/)[1]); await p.locator('[data-a^="useprice1"]').click(); assert.equal(Number(await p.inputValue('#mn_p')), sug); assert.match(await out(), /Your price/); assert.match(await out(), /\$5\d an hour/);
  assert.match(t, /Your time, [\d.]+ hours with driving\$[45]\d\d/); await p.fill('#mn_vw', '1/2'); assert.match(await out(), /Kitchen, power and gas\$10/); await p.fill('#mn_vw', '1½'); const big = async () => Number((await out()).match(/For 20, ([\d.]+) hours/)[1]), before = await big(); await p.fill('#mn_ve', '30'); assert.ok(Math.abs(await big() - before - 5 + 2) < .11, `${before} ${await big()}`); await p.fill('#mn_ve', '0'); assert.ok(Math.abs(await big() - before + 2) < .11); await p.fill('#mn_ve', ''); await p.fill('#mn_p', String(price)); await p.locator('#bar .btn').click(); await p.waitForURL(/kitchen\/menus$/); await ready(p); assert.match(await p.locator('a.mc').first().textContent(), /left after .* costs.* an hour/); await p.locator('a.mc').first().click(); await p.waitForURL(/menus\/[0-9a-f-]{36}/); await ready(p); assert.equal(await out(), t); assert.equal(await p.inputValue('#mn_vw'), '1.5');
});
test('the public cannot see the kitchen until the owner approves it', async () => {
  const p = client.p; await open(p, '/'); assert.ok(!(await p.content()).includes(NAME)); await open(owner.p, '/owner'); await shot(owner.p, 'owner'); const card = owner.p.locator('.card,.box,section', { hasText: NAME }).last(); await card.locator('[data-a^="openchef"]').click(); await saved(owner.p, 'Approved');
  await open(p, '/'); assert.ok((await p.content()).includes(NAME)); await p.locator('a[href^="/chefs/"]', { hasText: NAME }).first().click(); await p.waitForURL(/chefs/); await ready(p); slug = p.url().split('/').pop(); assert.match(await p.locator('#view').textContent(), /Enchilada night/);
});
test('a new client asks for a date and signs in with a code on the way', async () => {
  const p = client.p, d = addD(today(), 45); await p.locator('#bar .btn').click(); await p.waitForURL(/\/book\//); await ready(p); await p.locator('label', { hasText: 'Enchilada night' }).click(); await p.fill('#b_occ', 'Graduation'); await act(p, 'bnext').click();
  await act(p, 'bnext').click(); assert.match(await p.locator('[role=alert]').textContent(), /Pick a date/); while (!(await p.locator(`[data-a="day:b_date:${d}"]`).count())) await p.getByRole('button', { name: 'Later month' }).click(); await p.locator(`[data-a="day:b_date:${d}"]`).click(); await p.fill('#b_guests', '12'); await act(p, 'bnext').click();
  await p.locator('label', { hasText: /^milk$/i }).click(); await act(p, 'bnext').click(); await p.fill('#b_addr', '12 Peach Way'); await act(p, 'bnext').click(); await p.fill('#b_name', 'Lee Park'); await p.fill('#b_email', CL); await p.fill('#b_phone', '404-555-0111'); await p.fill('#b_notes', 'Blue door on the left'); await shot(p, 'request');
  const t = Date.now() - 1000; await act(p, 'bsend').click(); await p.waitForSelector('dialog[open] #si_code'); await shot(p, 'code'); await p.fill('#si_code', '000000'); await p.locator('dialog form .btn').first().click(); await p.waitForSelector('dialog [role=alert]'); await p.fill('#si_code', await code(CL, t)); await p.locator('dialog form .btn').first().click(); await p.waitForURL(/\/bookings\/[0-9a-f-]{36}/); await ready(p); job = p.url().split('/').pop(); await shot(p, 'sent');
});
test('the chef is warned about the allergy, swaps, and sends the quote', async () => {
  const p = chef.p; await open(p, '/kitchen/jobs/' + job); assert.match(await p.locator('#view').textContent(), /Allergy clash/); await open(p, '/kitchen/jobs/' + job + '?tab=quote'); await act(p, 'sendq').click(); await p.waitForSelector('[role=alert]'); await p.fill('#q_ok', 'Dairy-free cheese'); await p.fill('#q_price', '100'); await act(p, 'sendq').click(); await saved(p, 'Quote sent');
  assert.ok((await mails(CL)).some(m => /quote/.test(m.Subject)));
});
test('the client reads the quote, signs, and pays by hand', async () => {
  const p = client.p; await open(p, '/bookings/' + job); const t = await p.locator('#view').textContent(); assert.match(t, /Dairy-free cheese/); assert.match(t, /\$1,334\.03/); await shot(p, 'quote'); // 12 x 100 + 25 travel, 8.9% tax
  await act(p, 'approve').click(); await p.waitForSelector('[role=alert]'); await p.fill('#s_name', 'Lee Park'); await p.locator('label', { has: p.locator('#s_al') }).click(); await act(p, 'approve').click(); await saved(p, 'Signed'); await shot(p, 'signed'); await act(p, 'sent').click(); await saved(p, 'confirm it');
  await open(chef.p, '/kitchen/jobs/' + job + '?tab=profit'); await act(chef.p, 'conf').click(); await saved(chef.p, 'booked');
  await chef.p.locator('summary', { hasText: 'Hours and miles' }).click(); assert.equal(await chef.p.inputValue('#jh'), ''); assert.match(await chef.p.getAttribute('#jh', 'placeholder'), /^About \d/); await chef.p.fill('#jmi', '6'); await act(chef.p, 'hrs').click(); await saved(chef.p, 'Saved'); const [kept] = await sql`select hours, miles from booking_private where booking_id = ${job}`; assert.equal(kept.hours, null); assert.equal(Number(kept.miles), 6); // the hours keep following the group
  await open(p, '/bookings/' + job); assert.match(await p.locator('h1').first().textContent(), /booked/i); assert.ok((await mails(CL)).some(m => /signed agreement/.test(m.Subject)));
});
test('messages arrive on the other side without a reload', async () => {
  await open(chef.p, '/kitchen/inbox/' + job); await open(client.p, `/bookings/${job}/chat`); await client.p.fill('#msg', 'Can we eat at eight?'); await client.p.locator('#bar button[type=submit], #bar .btn').last().click(); await chef.p.waitForFunction(() => document.querySelector('#msgs').textContent.includes('eat at eight'), null, { timeout: 12000 });
});
test('groceries, labels and the run sheet', async () => {
  const p = chef.p; await open(p, '/kitchen/jobs/' + job + '?tab=groceries'); const n = await p.locator('[data-lab]').count(); assert.ok(n >= 1); await p.locator('[data-lab]').first().click(); await p.waitForSelector('dialog[open]'); await p.locator('dialog [data-a^="label:"][data-a$="ok"]').click(); await saved(p, 'Label checked'); await p.locator('[data-ck^="' + job + '"]').first().click(); await p.waitForTimeout(500); await open(p, '/kitchen/jobs/' + job + '?tab=groceries'); assert.ok(await p.locator('#view input:checked').count() >= 2); await shot(p, 'groceries'); await open(p, '/kitchen/jobs/' + job + '?tab=runsheet'); await p.locator('[data-ck]').first().click(); await p.waitForTimeout(300);
});
test('the day plan grows with the group', async () => {
  const p = chef.p, u = '/kitchen/jobs/' + job + '?tab=runsheet', at = async () => { await open(p, u); return (await p.locator('#view h2.h3').allTextContents()).find(x => /set up and cook/.test(x)); }, [{ guests }] = await sql`select guests from bookings where id = ${job}`, small = await at(); assert.match(await p.locator('#view').textContent(), new RegExp(`planned for ${guests} guests`));
  await sql`update bookings set guests = ${guests * 3} where id = ${job}`; const big = await at(); await sql`update bookings set guests = ${guests} where id = ${job}`; assert.notEqual(big, small); assert.equal(await at(), small);
});
test('served, receipt, balance, review', async () => {
  await sql`update chef_dates set date = ${today()} where booking_id = ${job}`; await sql`update bookings set date = ${today()} where id = ${job}`; const p = chef.p; await open(p, '/kitchen/jobs/' + job + '?tab=runsheet'); await act(p, 'done').click(); await saved(p, 'Marked as done');
  await open(p, '/kitchen/receipts/new?job=' + job); await p.fill('#rc_s', 'Market'); await p.fill('#rc_t', '80'); await p.setInputFiles('input[type=file]', 'public/img/table.webp'); await p.waitForFunction(() => document.querySelector('[src^="blob:"]')); await p.locator('#bar .btn').click(); await saved(p, 'Receipt saved'); await shot(p, 'profit');
  const c = client.p; await open(c, '/bookings/' + job); await act(c, 'star:5').click(); await c.fill('#rv_t', 'Wonderful night'); await act(c, 'review').click(); await saved(c, 'Review posted'); await act(c, 'sent').click(); await saved(c, 'confirm'); const x = await person(b); await open(x.p, '/chefs/' + slug); assert.match(await x.p.locator('#view').textContent(), /Wonderful night/); await x.c.close();
});
test('two chefs have their own addresses', async () => { const p = client.p, u = new URL(BASE); await open(p, `http://${slug}.${u.host}/`); const t = await p.locator('body').textContent(); assert.ok(t.includes('Enchilada night') && !t.includes('Front porch supper')); await open(p, `http://nia.${u.host}/`); const y = await p.locator('body').textContent(); assert.ok(y.includes('Front porch supper') && !y.includes('Enchilada night')); await p.locator('#bar .btn').click(); await p.waitForURL(/book/); await ready(p); assert.ok(p.url().includes('nia.')); });
test('paying by card on Stripe’s page', async () => {
  const p = chef.p; await open(p, '/kitchen/profile'); await p.locator('summary', { hasText: 'Getting paid' }).click(); await act(p, 'connect').click(); await p.waitForURL(/kitchen\/profile/); await ready(p); await saved(p, 'connected');
  await open(p, '/kitchen/jobs/' + job + '?tab=profit'); await act(p, 'conf').click(); await saved(p, 'confirmed'); const c = client.p; await open(c, '/bookings/' + job); await shot(c, 'tip'); await act(c, 'tip').click(); await c.waitForURL(/4400\/pay\//);
  const s = await fakes('/__paid', { id: c.url().split('/').pop() }); await c.goto(s.success_url); await ready(c); await saved(c, 'Payment received'); assert.match(await c.locator('#view').textContent(), /Tipped \$/); await shot(c, 'tipped');
});
test('no page reported a problem', () => { const bad = [...chef.bad, ...client.bad, ...owner.bad].filter(x => !/400 \(|409 \(|status of 4(00|09)/.test(x)); assert.deepEqual(bad, []); });
