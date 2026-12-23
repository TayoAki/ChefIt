/** Turns database rows (whole cents, real timestamps) into the records the screens draw (dollars, Atlanta time) and back. */
import { atl, cents } from '../core/util.js';
import { isPrep, thisVisit, weekOf } from '../core/maths.js';

const d = (v: number | null | undefined) => (v == null ? v : v / 100);
export const QUOTE_MONEY = ['price', 'min', 'travel', 'helper', 'rush', 'discount', 'gest', 'cover', 'dep'];
/** Order lines carry a price each: whole cents in the database, dollars on the screens. */
const lines = (a: any[], fn: (v: any) => any) => (a || []).map(l => ({ ...l, p: fn(l.p) }));
export const itemsOut = (a: any[]) => lines(a, d), itemsIn = (a: any[]) => lines(a, cents);
const each = (q: any, fn: (v: any) => any) => q && Object.fromEntries(Object.entries(q).map(([k, v]) => [k, k === 'items' ? lines(v as any[], fn) : QUOTE_MONEY.includes(k) && v != null ? fn(v) : v]));
export const quoteOut = (q: any) => each(q, d), quoteIn = (q: any) => each(q, cents);

export const CHEF_COLS = ['id', 'slug', 'domain', 'approved', 'hidden', 'name', 'tag', 'bio', 'areas', 'cuisines', 'services', 'color', 'photo', 'art', 'from_cents', 'min_cents', 'prep_from_cents', 'prep_min_cents', 'travel_cents', 'rush_fee_cents', 'rush_hours', 'deposit_pct', 'balance_days', 'cancel_days', 'blocked', 'trade', 'event_from_cents', 'event_min_cents', 'class_from_cents', 'class_min_cents', 'order_min_cents', 'delivery_cents', 'pickup', 'delivers', 'lead_days', 'orders_a_day', 'open_days', 'open_from', 'open_to', 'instant', 'area', 'kitchen', 'home_id', 'home_phone'];
export const chefOut = (r: any, x: any = {}, p: any = {}) => ({
  slug: r.slug, domain: r.domain || '', approved: r.approved, hidden: r.hidden, name: r.name, tag: r.tag, bio: r.bio, areas: r.areas, cuisines: r.cuisines, services: r.services, color: r.color, photo: r.photo, art: r.art,
  from: d(r.from_cents), min: d(r.min_cents), prepFrom: d(r.prep_from_cents), prepMin: d(r.prep_min_cents), travel: d(r.travel_cents), rushFee: d(r.rush_fee_cents), rushHours: r.rush_hours,
  depositPct: r.deposit_pct, balanceDays: r.balance_days, cancelDays: r.cancel_days, blocked: r.blocked || [],
  trade: r.trade, eventFrom: d(r.event_from_cents), eventMin: d(r.event_min_cents), classFrom: d(r.class_from_cents), classMin: d(r.class_min_cents), orderMin: d(r.order_min_cents), delivery: d(r.delivery_cents), pickup: r.pickup, delivers: r.delivers, leadDays: r.lead_days, ordersADay: r.orders_a_day, openDays: r.open_days, openFrom: r.open_from.slice(0, 5), openTo: r.open_to.slice(0, 5), instant: r.instant, area: r.area, kitchen: r.kitchen, homeId: r.home_id, homePhone: r.home_phone,
  ...(x.chef_id ? { target: d(x.target_cents), run: d(x.run_cents), mileCost: d(x.mile_cents), mins: x.mins, phone: x.phone, smsOk: x.sms_ok, pickupAt: x.pickup_at, stripe: x.stripe_account ? (x.stripe_ready ? 'ready' : 'started') : '' } : {}),
  ...(p.chef_id ? { pay: p.pay, payLink: p.pay_link, card: p.card } : {}),
});
/** Ticks and label checks are for one visit of a meal prep plan, kept by its date. When another visit comes up, or the plan moves, they no longer count, so every packet is read again. */
export const ticksOf = (j: any, p: any) => { const { wk, ...checks } = p.checks || {}, day = thisVisit(j), live = !isPrep(j) || (wk ? wk === day : weekOf(j) === 0); return { ...(isPrep(j) ? { wk: day } : {}), ...(live ? { labels: p.labels, checks } : { labels: {}, checks: {} }) }; };
export const menuOut = (r: any, k?: any) => ({ ...(k ? { cost: { k: d(k.pack_cents), m: k.mins, g: k.usual, o: d(k.other_cents), w: k.kitchen_mins, e: k.each_mins, t: k.wait_mins, sizes: k.sizes.map((z: any) => ({ ...z, k: z.k / 100 })) } } : {}), chefId: r.chef_id, name: r.name, desc: r.descr, service: r.service, price: d(r.price_cents), recipeIds: r.recipe_ids, dishes: r.dishes, img: r.img, photo: r.photo, hidden: r.hidden, unit: r.unit, sizes: (r.sizes || []).map((z: any) => ({ ...z, p: z.p / 100 })), flavors: r.flavors || [], minQty: r.min_qty });
export const ingOut = (a: any[]) => a.map(({ c, pc, ...i }) => ({ ...i, c: (c || 0) / 100, ...(pc ? { pc: pc / 100 } : {}) }));
export const ingIn = (a: any[]) => a.map(({ c, pc, ...i }) => ({ ...i, c: cents(c), ...(pc ? { pc: cents(pc) } : {}) }));
export const recipeOut = (r: any) => ({ chefId: r.chef_id, name: r.name, course: r.course, serves: r.serves, allergens: r.allergens, ing: ingOut(r.ing), steps: r.steps });
export const receiptOut = (r: any) => ({ chefId: r.chef_id, store: r.store, cat: r.cat, total: d(r.total_cents), at: r.date, photo: r.photo, parts: r.parts.map((p: any) => ({ jobId: p.jobId, amt: p.cents / 100 })) });
export const messageOut = (r: any) => ({ jobId: r.booking_id, by: r.by, t: r.body, at: atl(r.created_at), n: r.created_at.getTime(), seen: !!r.seen_at });
export const reviewOut = (r: any) => ({ chefId: r.chef_id, stars: r.stars, text: r.body, name: r.name, at: atl(r.created_at) });
export const taxOut = (rows: any[]) => Object.values(rows.reduce((o: any, r) => { (o[r.from_date + r.to_date] ||= { from: r.from_date, to: r.to_date, r: {} }).r[r.area] = r.rate; return o; }, {}));

export function bookingOut(r: any, o: { priv?: any; pays?: any[]; signed?: any } = {}) {
  const p = o.priv, pays = o.pays || [], sent = (id: string) => pays.filter(x => x.refund_of === id && x.status !== 'failed').reduce((a, x) => a + x.cents, 0) / 100, back = pays.filter(x => x.kind === 'refund' && x.status !== 'failed');
  return {
    chefId: r.chef_id, service: r.service, date: r.date, time: r.time.slice(0, 5), guests: r.guests, meals: r.meals, weeks: r.weeks, items: itemsOut(r.items), how: r.how, occasion: r.occasion, budget: r.budget_cents / 100,
    menuId: r.menu_id || '', allergies: r.allergies, other: r.other, severe: r.severe, diet: r.diet, equip: r.equip, food: r.food, gear: r.gear, cook: r.cook, address: r.address, area: r.area, notes: r.notes,
    client: { name: r.client_name, email: r.client_email, phone: r.client_phone }, status: r.status, createdAt: atl(r.created_at),
    quote: quoteOut(r.quote), trued: d(r.trued_cents), alOk: r.al_ok, change: r.change, payLink: r.pay_link, cancelled: r.cancelled_by ? { by: r.cancelled_by, at: atl(r.cancelled_at) } : null,
    signed: o.signed ? { name: o.signed.name, at: atl(o.signed.signed_at), terms: o.signed.terms, total: o.signed.total_cents / 100 } : null,
    payments: pays.filter(x => x.kind !== 'refund' && ['pending', 'received'].includes(x.status)).map(x => ({ id: x.id, kind: x.kind, amt: x.cents / 100, method: x.method, at: atl(x.settled_at || x.created_at), ok: x.status === 'received', card: !!x.stripe_session, ...(sent(x.id) ? { back: sent(x.id) } : {}) })),
    credit: back.filter(x => x.credit).reduce((a, x) => a + x.cents, 0) / 100,
    refund: back.length ? { amt: back.reduce((a, x) => a + x.cents, 0) / 100, due: back.filter(x => x.status !== 'received').reduce((a, x) => a + x.cents, 0) / 100, outside: back.some(x => !x.credit && x.method === 'Refunded in Stripe'), done: back.every(x => x.status === 'received'), manual: back.filter(x => x.status !== 'received' && !x.stripe_intent).reduce((a, x) => a + x.cents, 0) / 100 } : null,
    ...(p ? { miles: p.miles ?? '', hours: p.hours, draft: p.draft ? { ...p.draft, quote: quoteOut(p.draft.quote) } : null, ...ticksOf({ service: r.service, date: r.date, weeks: r.weeks, visits: p.visits || [] }, p), aiFlags: p.ai_flags, aiChecked: p.ai_checked ? atl(p.ai_checked) : '', blindOk: p.draft?.blindOk ?? p.blind_ok, sentFor: p.sent_for, visits: p.visits, rebooked: p.rebooked, archived: p.archived } : {}),
  };
}
