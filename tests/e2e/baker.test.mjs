/* A home baker's first order in real browsers: set up, add an item, owner approval, order, pay by hand, make, pick up, review. */
import { test as it, after, before } from 'node:test'; import assert from 'node:assert/strict'; import { randomUUID } from 'node:crypto';
import { chromium, person, open, ready, code } from './lib.mjs'; import { today, addD } from '../../src/core/util.js'; import { sql } from '../server/lib.mjs';
let broke = ''; const test = (n, fn) => it(n, async () => { if (broke) throw Error('Skipped after: ' + broke); try { await fn(); } catch (e) { broke = n; throw e; } });
const tag = randomUUID().slice(0, 5), BK = `may-${tag}@example.com`, CL = `gus-${tag}@example.com`, NAME = `May ${tag} Bakes`; let b, baker, owner, client, slug, job;
const act = (p, a) => p.locator(`[data-a="${a}"], [data-a^="${a}:"]`).first(), text = p => p.locator('#view').textContent(), next = p => p.locator('#bar .btn').click();
const saved = (p, t) => p.waitForFunction(x => { const e = document.querySelector('#toast'); return e && !e.hidden && e.textContent.includes(x); }, t);
before(async () => { b = await chromium.launch(); [baker, owner, client] = await Promise.all([person(b, BK), person(b, 'owner@example.com'), person(b)]); });
after(async () => { await b.close(); await sql.end(); });

test('a baker sets up from the guide', async () => {
  const p = baker.p; await open(p, '/start'); assert.match(await text(p), /No state license/); await p.locator('label', { hasText: 'Cater, or sell' }).click(); assert.match(await text(p), /licensed kitchen/); await p.getByRole('link', { name: 'Set up my kitchen' }).click(); await p.waitForURL(/profile/); await ready(p);
  await p.selectOption('[id$=_trade]', 'baker'); assert.equal(await p.locator('[id$=_sv_order]').isChecked(), true); assert.equal(await p.locator('[id$=_sv_dinner]').isChecked(), false);
  await p.fill('[id$=_name]', NAME); await p.fill('[id$=_tag]', 'Cakes'); await p.fill('[id$=_areas]', 'Grant Park'); await p.locator('label', { hasText: 'At home' }).click(); await p.fill('[id$=_homeId]', 'ID 77'); await p.fill('[id$=_homePhone]', '404-555-0177'); await p.fill('[id$=_pickupAt]', '3 Secret St'); await p.locator('label', { hasText: 'I deliver' }).click(); await p.fill('[id$=_delivery]', '10');
  await p.locator('summary', { hasText: 'Getting paid' }).click(); assert.equal(await p.inputValue('[id$=_depositPct]'), '100'); await p.fill('[id$=_pay]', 'Zelle 404-555-0177'); await next(p); await saved(p, 'Your kitchen is ready'); assert.match(await text(p), /Add the first thing you sell/);
});
test('adds a cake with sizes and flavors', async () => {
  const p = baker.p; await open(p, '/kitchen/recipes/new'); assert.equal(await p.inputValue('#r_c'), 'Baked goods'); await p.fill('#r_n', 'Butter cake'); await p.fill('#r_s', '1'); for (const [k, x] of [['n', 'butter'], ['q', '1'], ['u', 'lb'], ['c', '6']]) await p.fill(`[data-row="0|${k}"]`, x); await next(p); await saved(p, 'Recipe saved');
  await open(p, '/kitchen/menus/new'); assert.match(await text(p), /New item to sell/); await p.fill('#mn_n', 'Party cake'); for (const [i, n, c, x] of [[0, 'Small', 40, 1], [1, 'Large', 70, 2]]) { await act(p, 'zadd').click(); await p.fill(`[data-row="${i}|n|mn_z"]`, n); await p.fill(`[data-row="${i}|p|mn_z"]`, String(c)); await p.fill(`[data-row="${i}|x|mn_z"]`, String(x)); }
  await p.fill('#mn_f', 'Vanilla, Lemon'); await p.locator('label', { hasText: 'Butter cake' }).click(); await next(p); await saved(p, 'Item saved'); assert.match(await text(p), /From \$40/);
});
test('the owner opens it and a client orders and signs in on the way', async () => {
  await open(owner.p, '/owner'); await owner.p.locator('section', { hasText: NAME }).last().locator('[data-a^="openchef"]').click(); await saved(owner.p, 'Approved');
  const p = client.p; [{ slug }] = await sql`select slug from chefs where name = ${NAME}`; await open(p, '/chefs/' + slug); assert.match(await text(p), /exempt from state inspection/); assert.ok(!(await p.content()).includes('Secret St'));
  await p.locator('button.it', { hasText: 'Party cake' }).click(); await p.locator('#sheet label', { hasText: 'Large' }).click(); await p.locator('#sheet label', { hasText: 'Lemon' }).click(); await act(p, 'inc:i_q:1').click(); assert.equal(await p.locator('#isum').textContent(), '$140'); await act(p, 'addto').click(); await saved(p, 'Added');
  await p.reload(); await ready(p); assert.match(await p.locator('#bar').textContent(), /2 items/); await next(p); await p.waitForURL(/\/book\//); await ready(p); assert.match(await text(p), /Large, Lemon/); await act(p, 'less').click(); await next(p);
  await next(p); assert.match(await p.locator('[role=alert]').textContent(), /Pick a date/); const d = addD(today(), 12); while (!(await p.locator(`[data-a="day:b_date:${d}"]`).count())) await p.getByRole('button', { name: 'Later month' }).click(); await p.locator(`[data-a="day:b_date:${d}"]`).click(); await next(p); await next(p);
  assert.match(await text(p), /Pick up in Grant Park/); await next(p); await p.fill('#b_name', 'Gus Park'); await p.fill('#b_email', CL); assert.match(await p.locator('#bar').textContent(), /See the total/); await next(p); await p.waitForSelector('#si_code'); await p.fill('#si_code', await code(CL)); await p.locator('#sheet .btn', { hasText: 'Continue' }).click(); await p.waitForURL(/bookings\//); await ready(p); job = p.url().split('/').pop();
});
test('signs, pays by hand, and gets the pickup address', async () => {
  const c = client.p, p = baker.p; assert.match(await text(c), /Check your total/); await c.locator('label', { hasText: 'My allergy list is complete' }).click(); await c.fill('#s_name', 'Gus Park'); await next(c); await saved(c, 'Pay to hold'); assert.ok(!(await c.content()).includes('Secret St')); await act(c, 'sent').click(); await saved(c, 'confirm');
  await open(p, '/kitchen/jobs/' + job + '?tab=profit'); await act(p, 'conf').click(); await saved(p, 'booked'); await open(c, '/bookings/' + job); assert.match(await text(c), /3 Secret St/); await open(p, '/kitchen/jobs/' + job + '?tab=groceries'); assert.match(await text(p), /Butter2 lb/);
});
test('makes it, hands it over, and gets a review', async () => {
  const p = baker.p, c = client.p; await open(p, '/kitchen'); assert.match(await text(p), /Party cake/); await sql`update order_days set date = ${today()} where booking_id = ${job}`; await sql`update bookings set date = ${today()} where id = ${job}`; await open(p, '/kitchen'); assert.match(await text(p), /To make/); await open(p, `/kitchen/jobs/${job}?tab=runsheet`); assert.match(await text(p), /What to make/); await next(p); await saved(p, 'Marked as done');
  await open(c, '/bookings/' + job); await act(c, 'star:5').click(); await act(c, 'review').click(); await saved(c, 'Review posted');
});
test('a custom cake is priced by the baker', async () => {
  const c = client.p, p = baker.p; await open(c, '/book/' + slug); await c.fill('#b_cus', 'Two tiers, pale blue'); await next(c); assert.match(await c.locator('[role=alert]').textContent(), /Add to my order/); await act(c, 'addcus').click(); await next(c); const d = addD(today(), 14); while (!(await c.locator(`[data-a="day:b_date:${d}"]`).count())) await c.getByRole('button', { name: 'Later month' }).click(); await c.locator(`[data-a="day:b_date:${d}"]`).click(); await next(c); await next(c); await c.locator('label', { hasText: 'Deliver it' }).click(); await c.fill('#b_addr', '8 Pine St'); await next(c); await c.fill('#b_name', 'Gus Park'); await next(c); await c.waitForURL(/bookings\//); await ready(c); const id = c.url().split('/').pop();
  await open(p, `/kitchen/jobs/${id}?tab=quote`); await p.fill('[data-row="0|p|q_items"]', '200'); await p.waitForFunction(() => /\$228/.test(document.querySelector('#qtot').textContent)); await p.selectOption('#q_add', { index: 1 }); assert.equal(await p.locator('.lns').count(), 2); await next(p); await saved(p, 'sent'); await open(c, '/bookings/' + id); assert.match(await text(c), /\$272\.25/);
});
test('no page reported a problem', () => { const bad = [...baker.bad, ...client.bad, ...owner.bad].filter(x => !/400 \(|409 \(|status of 4(00|09)/.test(x)); assert.deepEqual(bad, []); });
