/* Quotes, deposits, refunds and profit. Runs on the server for anything that counts, and in the browser for previews. */
import { n, r2, cents, pd, addD, now, today } from './util.js';
import { S, all, chef } from './state.js';
import { scan } from './facts.js';
import { sizeUp, visitUp } from './cost.js';
export const isPrep = j => j.service === 'prep';
export const isOrder = j => j.service === 'order';
/* An order is a list of lines: { id: menu, n: name, u: unit, s: size, f: flavor, t: note, q: how many, p: price each, x: how much of the recipe one takes }.
   The ones on a quote win over the ones first asked for. */
export const lines = j => j.quote?.items || j.items || [];
/** Turn a choice from the shop window into a line, at the menu's own price. */
export const line = (mn, o = {}) => { const z = (mn.sizes || []).find(y => y.n === o.s) || mn.sizes?.[0]; return { id: mn.id, n: mn.name, u: mn.unit || '', s: z?.n || '', f: (mn.flavors || []).includes(o.f) ? o.f : mn.flavors?.[0] || '', t: String(o.t || '').trim().slice(0, 1000), q: Math.min(500, Math.max(n(mn.minQty) || 1, Math.round(n(o.q)) || 1)), p: n(z ? z.p : mn.price), x: n(z?.x) || 1 }; };
/** The longest request someone can write on one line of an order. */
export const NOTE = 1000;
export const lineTxt = l => [l.s, l.f, l.t].filter(Boolean).join(', ');
export const lineQty = l => `${n(l.q)} ${l.u && l.u !== 'each' ? '× ' + l.u : '×'}`;
/** The whole order as one menu, so allergy checks and shopping treat it like any other. bare: lines with no recipe behind them. */
export const cart = j => {
  const ls = lines(j); if (!ls.length) return undefined; const rows = ls.map(l => { const mn = S.d.menus[l.id], rs = recsOf(mn); return { l, mn, rs }; }), a = rows[0];
  return { name: ls.length === 1 ? ls[0].n : `${ls[0].n} and ${ls.length - 1} more`, desc: '', service: 'order', cart: 1, lines: ls, price: 0, img: a.mn?.img || '', photo: a.mn?.photo || '', recipeIds: [...new Set(rows.flatMap(r => r.rs.map(x => x.id)))], bare: rows.filter(r => !r.rs.length),
    dishes: rows.map(({ l, mn, rs }) => ({ name: l.n, course: [lineQty(l), lineTxt(l)].filter(Boolean).join(' '), allergens: [...new Set(rs.length ? rs.flatMap(r => [...(r.allergens || []), ...(r.ing || []).flatMap(i => scan(i).has)]) : (mn?.dishes || []).flatMap(d => d.allergens || []))] })) };
};
/* The refund rule is frozen into the quote when it is sent, so a chef who changes it later does not change a signed deal. */
export const cancelDays = j => n(j.quote?.cancelDays ?? chef(j.chefId)?.cancelDays ?? 7);
export const balanceDays = j => n(j.quote?.balanceDays ?? chef(j.chefId)?.balanceDays ?? 2);
export const cutoff = j => addD(j.date, -cancelDays(j));
/* Without a live signature the client has not agreed to lose anything, so everything goes back. */
export const owedBack = (j, by) => { const c = calc(j); return by === 'chef' || !j.signed || today() <= cutoff(j) ? c.paid : Math.max(0, r2(c.paid - c.dep)); };
export const periods = () => [...S.tax].sort((a, b) => a.from.localeCompare(b.from));
export const taxEnd = () => periods().at(-1)?.to || '2000-01-01';
export const rateFor = (a, d) => { const ps = periods(), hit = ps.findLast(p => p.from <= d && d <= p.to && p.r[a] != null), p = hit || ps.findLast(x => x.from <= d) || ps[0]; return { r: n(p?.r[a] ?? p?.r.atlF), ok: !!hit }; };
export const rateOn = (a, d) => rateFor(a, d).r;
export const units = j => isOrder(j) ? lines(j).reduce((a, l) => a + n(l.q), 0) : isPrep(j) ? n(j.guests) * n(j.meals || 1) : n(j.guests);
export const dates = j => Array.from({ length: isPrep(j) ? Math.max(1, n(j.weeks)) : 1 }, (_, i) => addD(j.date, i * 7));
/** Which visit the shopping list and its ticks are for, counted from 0: the next one not done yet. Only weekly meal prep has more than one. A late visit still counts until 5 am, and a loaded page keeps the week it was loaded for (j.wk), so ticks and date always match. */
export const weekOf = j => { const ds = dates(j), v = j.visits || [], day = now().slice(11, 13) < '05' ? addD(today(), -1) : today(), kept = ds.indexOf(j.wk); if (kept >= 0) return kept; const next = ds.findIndex(d => d >= day && !v.includes(d)); return next < 0 ? ds.length - 1 : next; };
/** The day of that visit. */
export const thisVisit = j => dates(j)[weekOf(j)];
export const mealsOf = j => units(j) * dates(j).length;
export const recsOf = mn => (mn?.recipeIds || []).map(i => S.d.recipes[i] && { id: i, ...S.d.recipes[i] }).filter(Boolean);
export const menuOf = j => isOrder(j) && !S.d.menus[j.menuId] ? cart(j) : S.d.menus[j.menuId];
export const recCost = r => (r.ing || []).reduce((a, i) => a + n(i.c), 0);
export const plateCost = mn => { const rs = recsOf(mn); if (!rs.length) return 0; const per = rs.map(r => recCost(r) / (n(r.serves) || 1)); return mn.service === 'prep' ? per.reduce((a, b) => a + b, 0) / rs.length : per.reduce((a, b) => a + b, 0); };
export const factor = (j, r, cnt) => (isOrder(j) ? lines(j).filter(l => S.d.menus[l.id]?.recipeIds?.includes(r.id)).reduce((a, l) => a + n(l.q) * (n(l.x) || 1), 0) : isPrep(j) ? units(j) / cnt : units(j)) / (n(r.serves) || 1);
/** Packaging and minutes for one of a line's item, in its size. Falls back to the only size that takes as much of the recipe, in case it was renamed since. */
export const costOf = (mn, l) => { const k = mn?.service === 'order' && mn.cost; if (!k) return null; if (!mn.sizes?.length) return k; return k.sizes.find(z => z.n === l.s) || (a => a.length === 1 ? a[0] : null)(k.sizes.filter(z => mn.sizes.some(y => y.n === z.n && n(y.x) === n(l.x)))); };
/** Everything about one item in one size, at its price. */
export const itemCost = (mn, z = [...(mn.sizes || [])].sort((a, b) => n(a.p) - n(b.p))[0]) => { const c = chef(mn.chefId) || {}, k = costOf(mn, { s: z?.n, x: z?.x }) || {}; return sizeUp({ p: z ? z.p : mn.price, food: plateCost(mn) * (z ? n(z.x) || 1 : 1), k: k.k, m: k.m, pay: c.target, run: c.run, min: mn.minQty }); };
/** The chef's own starting price and smallest bill for a kind of work. */
const priced = (c, service) => ({ prep: [c.prepFrom, c.prepMin], event: [c.eventFrom, c.eventMin], class: [c.classFrom, c.classMin], order: [0, c.orderMin] }[service] || [c.from, c.min]);
/** How many a visit is worked out for until the chef says. */
export const USUAL = { dinner: 6, prep: 12, event: 40, class: 8 };
/** The work on one visit from the times in the profile, without driving. */
export const usualMins = (chefId, service) => { const M = minsOf({ chefId, service }); return Object.values(M).reduce((a, b) => a + b, 0) - M.drive; };
/** Until the chef says otherwise, a quarter of the work grows with the group and the rest is there for any size. */
const GROWS = .25;
/** The work on one visit for a group of this size: the usual time, plus some minutes for each one above the usual number, or less below it. e: minutes each. */
export const sized = (chefId, service, k, count) => {
  const g = n(k?.g) || USUAL[service] || 1, m = n(k?.m) || usualMins(chefId, service), e = k?.e == null || k.e === '' ? m * GROWS / g : n(k.e), t = n(count) > 0 ? Math.max(m * GROWS, m + (n(count) - g) * e) : m;
  return { g, m: t, w: m ? n(k?.w) * t / m : n(k?.w), e };
};
/** Everything about one visit with this menu, for its usual number or another one. Miles are only known on a real booking. */
export const visitCost = (mn, k = mn.cost || {}, now = {}, count = 0) => { const c = { ...chef(mn.chefId), ...now }, t = sized(mn.chefId, mn.service, k, count); return visitUp({ p: mn.price, g: count || t.g, food: plateCost(mn), k: k.k, o: k.o, m: t.m, w: t.w, drive: minsOf(mn).drive * 2, pay: c.target, run: c.run, min: priced(c, mn.service)[1], travel: c.travel }); };
export const groEst = j => { const rs = recsOf(menuOf(j)); return r2(rs.reduce((a, r) => a + recCost(r) * factor(j, r, rs.length), 0)); };
/* What the server stores when a quote goes out. The client can read it, so the chef's own grocery cost stays out unless it is billed. */
export const freeze = j => { const q = thaw(quote(j)), x = { ...j, quote: q }, c = calc(x), own = q.rate !== '' && q.rate != null; if (q.gmode !== 'cost') delete q.gest; return { ...q, rates: Object.fromEntries(dates(j).map(d => [d, !q.taxOn ? 0 : own ? n(q.rate) : rateOn(j.area, d)])), dep: c.dep, cancelDays: n(chef(j.chefId)?.cancelDays), balanceDays: n(chef(j.chefId)?.balanceDays) }; };
export const defQ = j => { const c = chef(j.chefId) || {}, mn = menuOf(j); const soon = (pd(j.date) - pd(j.createdAt || today())) / 36e5 < n(c.rushHours); const [from, min] = priced(c, j.service); return { ...(isOrder(j) ? { items: j.items || [] } : {}), price: n(mn?.price) || n(from), min: n(min), travel: isOrder(j) ? (j.how === 'delivery' ? n(c.delivery) : 0) : n(c.travel), rush: soon ? n(c.rushFee) : 0, helper: 0, discount: 0, gmode: 'in', gest: groEst(j), taxOn: true, rate: '', depPct: n(c.depositPct) || 40, note: '' }; };
export const quote = j => ({ ...defQ(j), ...(j.quote || {}) });
/* What a sent quote pins down, so later edits to rates, recipes or settings cannot move a price the client has seen. */
export const FROZEN = ['auto', 'rates', 'cover', 'dep', 'cancelDays', 'balanceDays'];
export const thaw = q => Object.fromEntries(Object.entries(q).filter(([k]) => !FROZEN.includes(k)));
export const SENT = ['quoted', 'approved', 'booked'];
export const wip = j => j.draft ? { ...j, menuId: j.draft.menuId ?? j.menuId, food: j.draft.food ?? j.food, quote: j.draft.quote ? thaw({ ...quote(j), ...j.draft.quote }) : j.quote } : j; // unsent work stays off the client's page
export const pay = (j, ok, tip) => r2((j.payments || []).filter(p => (ok === undefined || !!p.ok === ok) && (tip ? p.kind === 'tip' : p.kind !== 'tip')).reduce((a, p) => a + n(p.amt) - n(p.back), 0)); // back: what was already refunded from it
/* The one place a price is worked out. Whole cents in, whole cents out. */
export function priceCents({ units, visits, price, min, travel = 0, helper = 0, rush = 0, discount = 0, atCost = false, groceries = 0, trued = null, rates, depPct, cover = 0 }) {
  const raw = price * units, food = Math.max(raw, min), groAll = atCost ? trued ?? groceries * visits : 0;
  const each = food + travel + helper, once = rush - discount, sub = Math.max(0, each * visits + groAll + once);
  const taxed = rates.reduce((a, r, i) => a + Math.max(0, each + groAll / visits + (i ? 0 : once)) * Math.round(r * 1000), 0);
  const tax = Math.round(taxed / 1e5 + 1e-7), total = sub + tax, want = Math.round(total * depPct / 100);
  return { food, minHit: min > raw, groVisit: groAll / visits, visit: each + groAll / visits, sub, tax, total, dep: Math.min(total, Math.max(want, cover)), bumped: cover > want };
}
export function calc(j, q = quote(j)) {
  const vs = dates(j), k = vs.length, own = q.rate !== '' && q.rate != null, cost = q.gmode === 'cost';
  const rate = d => !q.taxOn ? 0 : own ? n(q.rate) : q.rates?.[d] ?? rateOn(j.area, d), miss = q.taxOn && !own && !q.rates ? vs.find(d => !rateFor(j.area, d).ok) || '' : '';
  const raw = isOrder(j) ? (q.items || []).reduce((a, l) => a + cents(l.p) * Math.round(n(l.q)), 0) : 0;
  const x = priceCents({ units: raw || isOrder(j) ? 1 : units(j), visits: k, price: isOrder(j) ? raw : cents(q.price), min: cents(q.min), travel: cents(q.travel), helper: cents(q.helper), rush: cents(q.rush), discount: cents(q.discount), atCost: cost, groceries: cents(q.gest), trued: j.trued == null ? null : cents(j.trued), rates: vs.map(rate), depPct: n(q.depPct), cover: j.food === 'host' ? 0 : cents(q.cover ?? (cost ? q.gest : groEst(j))) });
  const paid = pay(j, true), D = v => v / 100;
  return { k, food: D(x.food), minHit: x.minHit, gro: D(x.groVisit), visit: D(x.visit), sub: D(x.sub), tax: D(x.tax), total: D(x.total), dep: q.dep ?? D(x.dep), bumped: x.bumped, paid, held: r2(paid + n(j.credit)), pend: pay(j, false), due: r2(D(x.total) - paid - n(j.credit)), tip: pay(j, true, true), r0: rate(vs[0]), r1: rate(vs.at(-1)), miss };
}
export const minsOf = j => { const c = chef(j.chefId)?.mins || {}, g = (k, d) => c[k] == null ? d : n(c[k]);
  if (isOrder(j)) return { shop: g('o_shop', 30), prep: 0, drive: j.how === 'delivery' ? g('o_drive', 30) : 0, cook: g('o_cook', 120), serve: g('o_serve', 20), clean: g('o_clean', 20) };
  return { shop: g('shop', 60), prep: isPrep(j) ? 0 : g('prep', 60), drive: g('drive', 40), cook: g('cook', 150), serve: isPrep(j) ? 0 : g('serve', 90), clean: g('clean', 45) }; };
const driveHrs = j => minsOf(j).drive * 2 / 60;
/** The same for an order, from the minutes on its items or the hours typed on it. Shopping and cleaning up never take more than twice their usual time. */
const orderSteps = (j, M) => {
  const all_ = n(j.hours) ? Math.max(15, n(j.hours) * 60 - M.drive * 2) : madeMins(j), usual = M.shop + M.cook + M.serve + M.clean; if (all_ === usual) return M;
  const part = x => x && usual ? Math.max(5, Math.round(all_ * x / usual / 5) * 5) : 0, shop = Math.min(part(M.shop), M.shop * 2), serve = part(M.serve), clean = Math.min(part(M.clean), M.clean * 2);
  return { ...M, shop, serve, clean, cook: Math.max(M.cook ? 5 : 0, Math.round((all_ - shop - serve - clean) / 5) * 5) };
};
/** How long the slowest item in an order bakes, cools or sets before it can be packed. */
export const waitOf = j => Math.ceil(Math.max(0, ...lines(j).map(l => n(S.d.menus[l.id]?.cost?.t))));
/** Minutes for each step of one visit, for this size of group. They add up to the hours used for its profit: serving and driving keep their time, paid kitchen hours count as prep, and the other steps stretch or shrink to fit. */
export const stepsOf = j => {
  const M = minsOf(j); if (isOrder(j)) return orderSteps(j, M);
  const t = sized(j.chefId, j.service, visitOf(j), units(j)), all_ = n(j.hours) ? Math.max(30, n(j.hours) * 60 / dates(j).length - M.drive * 2) : t.m, usual = M.shop + M.prep + M.cook + M.clean;
  // Serving keeps its time unless almost nothing is left, and shopping, setting up and cleaning always keep a part of theirs.
  const serve = Math.min(M.serve, all_ * (usual ? Math.max(.8, M.serve / (M.serve + usual)) : 1)), rest = all_ - serve, others = usual - M.prep;
  const kitchen = t.m && usual ? Math.min(rest * (1 - .25 * others / usual), t.w * all_ / t.m) : 0, prep = Math.max(kitchen, usual ? rest * M.prep / usual : 0), five = x => Math.round(x / 5) * 5, part = x => five(others ? (rest - prep) * x / others : 0);
  return { shop: part(M.shop), prep: five(prep), drive: M.drive, cook: part(M.cook), serve: five(serve), clean: part(M.clean) };
};
/* An item's own minutes cover everything about making it. Until every item has them, an order takes at least the usual time from the profile. */
const madeMins = j => { const M = minsOf(j), ms = lines(j).map(l => n(costOf(S.d.menus[l.id], l)?.m) * n(l.q)), sum = ms.reduce((a, b) => a + b, 0); return ms.length && ms.every(x => x > 0) ? sum : Math.max(sum, M.shop + M.cook + M.serve + M.clean); };
/* A menu that has since become another kind of work says nothing about this booking. */
const visitOf = j => { const mn = isOrder(j) ? null : menuOf(j); return mn?.service === j.service && mn.cost || null; };
export const hoursOf = j => j.hours ? n(j.hours) : isOrder(j) ? r2(madeMins(j) / 60 + driveHrs(j)) : r2((sized(j.chefId, j.service, visitOf(j), units(j)).m / 60 + driveHrs(j)) * dates(j).length);
export const partsOf = j => all('receipts').flatMap(r => (r.parts || []).filter(p => p.jobId === j.id).map(p => ({ ...r, amt: n(p.amt) })));
export const feeOf = p => /card/i.test(p.method) ? n(p.amt) * .029 + .3 : /ACH/.test(p.method) ? Math.min(5, n(p.amt) * .008) : 0;
/** Hours in a kitchen that costs money, for the whole booking. They shrink or grow with the hours the chef typed. */
const kitchenHrs = (j, own) => { const t = sized(j.chefId, j.service, own, units(j)), k = dates(j).length, w = Math.min(t.w, t.m) / 60 * k; return !j.hours ? w : t.m ? Math.max(0, n(j.hours) - driveHrs(j) * k) * Math.min(1, t.w / t.m) : 0; };
export function profit(j0, q = quote(j0)) {
  const j = isOrder(j0) ? { ...j0, quote: q } : j0;
  const own = visitOf(j), split = isOrder(j) || !!own; // a visit counts its menu's own costs once the chef has filled them in
  const c = calc(j, q), real = j.status === 'done', ps = partsOf(j), gr = ps.filter(p => p.cat === 'Groceries').reduce((a, p) => a + p.amt, 0), sup = split ? ps.filter(p => p.cat === 'Supplies').reduce((a, p) => a + p.amt, 0) : 0, ot = ps.filter(p => p.cat !== 'Groceries' && !(split && p.cat === 'Supplies') && !(own && p.cat === 'Other')).reduce((a, p) => a + p.amt, 0);
  const est = j.food === 'host' ? 0 : q.gmode === 'cost' ? n(q.gest) * c.k : groEst(j) * c.k;
  const food = real && gr ? gr : Math.max(gr, est), extra = own ? ps.filter(p => p.cat === 'Other').reduce((a, p) => a + p.amt, 0) : 0, extras = own ? n(own.o) * c.k : 0, other = (real ? ot : Math.max(ot, n(q.helper) * c.k)) + (real && extra ? extra : Math.max(extra, extras));
  const packs = isOrder(j) ? lines(j).reduce((a, l) => a + n(costOf(S.d.menus[l.id], l)?.k) * n(l.q), 0) : own ? n(own.k) * mealsOf(j) : 0, pack = real && sup ? sup : Math.max(sup, packs), hw = hoursOf(j), power = isOrder(j) ? n(chef(j.chefId)?.run) * Math.max(0, hw - driveHrs(j)) : own ? n(chef(j.chefId)?.run) * kitchenHrs(j, own) : 0;
  const miles = isOrder(j) && j.how !== 'delivery' ? 0 : n(j.miles) * 2 * c.k, drive = miles * n(chef(j.chefId)?.mileCost ?? .7), fees = (j.payments || []).filter(p => p.ok).reduce((a, p) => a + feeOf(p), 0);
  const given = c.total ? r2(n(j.credit) * c.sub / c.total) : 0; // the part that was not sales tax
  const net = r2(c.sub - given + c.tip - food - pack - power - other - drive - fees), meals = mealsOf(j);
  return { c, est: !(real && gr), food, pack, packEst: !(real && sup), power, other, drive, miles, fees, given, net, meals, per: meals ? net / meals : 0, hrs: hw, ph: hw ? net / hw : 0, noMi: !(isOrder(j) && j.how !== 'delivery') && (j.miles === undefined || j.miles === '' || j.miles === null || n(j.miles) === 0), pct: c.sub ? food / c.sub * 100 : 0 };
}
/** How much more an order has to bring in to meet the hourly goal. */
export const gapTo = (j, q) => { const t = n(chef(j.chefId)?.target), p = profit(j, q); return Math.max(0, Math.ceil(t * p.hrs - p.net)); };
export function target(j, q) { const t = n(chef(j.chefId)?.target); if (isOrder(j) || !t || !units(j)) return 0; const p = profit(j, q), k = p.c.k; const need = (t * p.hrs + p.food + p.pack + p.power + p.other + p.drive - n(q.rush) + n(q.discount)) / k - n(q.travel) - n(q.helper) - (q.gmode === 'cost' ? n(q.gest) : 0); return Math.ceil(Math.max(0, need) / units(j)); }
