/** Reads. Screens read as the signed-in person; the server's own checks read with full sight of one chef. */
import type { Tx } from './db';
import { today } from '../core/util.js';
import * as M from './map';

const by = (rows: any[], key: string, out: (r: any) => any) => Object.fromEntries(rows.map(r => [r[key], out(r)]));
const group = (rows: any[], key: string) => rows.reduce((o: any, r) => { (o[r[key]] ||= []).push(r); return o; }, {});

export async function tax(tx: Tx) { return M.taxOut(await tx`select area, from_date, to_date, rate from tax_rates order by from_date`); }

/** Every open chef, or just one, with what the public may see. */
export async function shop(tx: Tx, one?: string) {
  const pick = one ? tx`id = ${one}` : tx`approved and not hidden`;
  const chefs = await tx`select ${tx(M.CHEF_COLS)} from chefs where ${pick} order by created_at`;
  const ids = chefs.map(c => c.id);
  if (!ids.length) return { chefs: {}, menus: {}, reviews: {}, dates: {}, orders: {} };
  const menus = await tx`select * from menus where chef_id in ${tx(ids)} and deleted_at is null and not hidden order by created_at`;
  const reviews = await tx`select * from reviews where chef_id in ${tx(ids)} order by created_at desc`;
  const dates = await tx`select chef_id, date from chef_dates where chef_id in ${tx(ids)} and date >= ${today()}`;
  const orders = await tx`select chef_id, date, count(*)::int as n from order_days where chef_id in ${tx(ids)} and date >= ${today()} group by chef_id, date`;
  return {
    orders: orders.reduce((o: any, r) => { (o[r.chef_id] ||= {})[r.date] = r.n; return o; }, {}),
    chefs: by(chefs, 'id', r => M.chefOut(r)), menus: by(menus, 'id', r => M.menuOut(r)), reviews: by(reviews, 'booking_id', M.reviewOut),
    dates: dates.reduce((o: any, r) => { (o[r.chef_id] ||= {})[r.date] = 1; return o; }, {}),
  };
}

const AGREE = ['booking_id', 'name', 'signed_at', 'terms', 'total_cents'];

/** One client's own bookings, or one of them. */
export async function clientSide(tx: Tx, userId: string, one?: string) {
  const js = await tx`select * from bookings where client_id = ${userId} ${one ? tx`and id = ${one}` : tx``}`;
  if (!js.length) return { jobs: {}, chefs: {}, menus: {}, messages: {}, reviews: {} };
  const ids = js.map(j => j.id), cs = [...new Set(js.map(j => j.chef_id))];
  const chefs = await tx`select ${tx(M.CHEF_COLS)} from chefs where id in ${tx(cs)}`;
  const pay = group(await tx`select * from chef_pay where chef_id in ${tx(cs)}`, 'chef_id');
  const pays = group(await tx`select * from payments where booking_id in ${tx(ids)} order by created_at`, 'booking_id');
  const signed = group(await tx`select ${tx(AGREE)} from agreements where booking_id in ${tx(ids)} and not void order by signed_at desc`, 'booking_id');
  const messages = await tx`select * from messages where booking_id in ${tx(ids)}`;
  const reviews = await tx`select * from reviews where booking_id in ${tx(ids)}`;
  const jobs: any = {}, menus: any = {};
  for (const r of js) {
    const j: any = jobs[r.id] = M.bookingOut(r, { pays: pays[r.id], signed: signed[r.id]?.[0] });
    j.wasMenu = j.menuId; j.menuId = '';
    if (r.menu) { j.menuId = 'bk-' + r.id; menus[j.menuId] = { chefId: r.chef_id, ...r.menu, price: r.menu.price / 100, recipeIds: [] }; }
  }
  return { jobs, menus, chefs: by(chefs, 'id', r => M.chefOut(r, {}, pay[r.id]?.[0])), messages: by(messages, 'id', M.messageOut), reviews: by(reviews, 'booking_id', M.reviewOut) };
}

/** Everything one chef works from, or only what belongs to one booking. */
export async function kitchen(tx: Tx, chefId: string, one?: string | string[]) {
  const [c] = await tx`select ${tx(M.CHEF_COLS)} from chefs where id = ${chefId}`;
  const [x] = await tx`select * from chef_private where chef_id = ${chefId}`;
  const [p] = await tx`select * from chef_pay where chef_id = ${chefId}`;
  const menus = await tx`select * from menus where chef_id = ${chefId} order by created_at`;
  const costs = group(await tx`select * from menu_costs where chef_id = ${chefId}`, 'menu_id');
  const recipes = await tx`select * from recipes where chef_id = ${chefId} and deleted_at is null`;
  const js = await tx`select * from bookings where chef_id = ${chefId} ${one ? tx`and id in ${tx([one].flat())}` : tx``}`;
  const ids = js.length ? js.map(j => j.id) : ['00000000-0000-0000-0000-000000000000'];
  const priv = group(await tx`select * from booking_private where booking_id in ${tx(ids)}`, 'booking_id');
  const pays = group(await tx`select * from payments where booking_id in ${tx(ids)} order by created_at`, 'booking_id');
  const signed = group(await tx`select ${tx(AGREE)} from agreements where booking_id in ${tx(ids)} and not void order by signed_at desc`, 'booking_id');
  const messages = one ? [] : await tx`select * from messages where booking_id in ${tx(ids)} and chef_id = ${chefId}`;
  const receipts = await tx`select * from receipts where chef_id = ${chefId} and deleted_at is null`;
  const reviews = await tx`select * from reviews where chef_id = ${chefId}`;
  const jobs = Object.fromEntries(js.filter(r => one || !priv[r.id]?.[0]?.archived).map(r => [r.id, M.bookingOut(r, { priv: priv[r.id]?.[0], pays: pays[r.id], signed: signed[r.id]?.[0] })]));
  const used = new Set(Object.values(jobs).flatMap((j: any) => [j.menuId, j.draft?.menuId, ...[j.items, j.quote?.items, j.draft?.quote?.items].flatMap(a => (a || []).map((l: any) => l.id))]));
  return {
    chefs: { [chefId]: M.chefOut(c, x, p) },
    // A deleted menu stays readable for the bookings that already use it.
    menus: by(menus.filter(m => !m.deleted_at || used.has(m.id)), 'id', r => ({ ...M.menuOut(r, costs[r.id]?.[0]), ...(r.deleted_at ? { gone: true } : {}) })),
    recipes: by(recipes, 'id', M.recipeOut), jobs, receipts: by(receipts, 'id', M.receiptOut), messages: by(messages, 'id', M.messageOut), reviews: by(reviews, 'booking_id', M.reviewOut),
  };
}
