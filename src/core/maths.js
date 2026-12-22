/* Quotes, deposits, refunds and profit. Runs on the server for anything that counts, and in the browser for previews. */
import { n, r2, cents, pd, addD, today } from './util.js';
import { S, all, chef } from './state.js';
export const isPrep = j => j.service === 'prep';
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
export const units = j => isPrep(j) ? n(j.guests) * n(j.meals || 1) : n(j.guests);
export const dates = j => Array.from({ length: isPrep(j) ? Math.max(1, n(j.weeks)) : 1 }, (_, i) => addD(j.date, i * 7));
export const mealsOf = j => units(j) * dates(j).length;
export const recsOf = mn => (mn?.recipeIds || []).map(i => S.d.recipes[i] && { id: i, ...S.d.recipes[i] }).filter(Boolean);
export const menuOf = j => S.d.menus[j.menuId];
export const recCost = r => (r.ing || []).reduce((a, i) => a + n(i.c), 0);
export const plateCost = mn => { const rs = recsOf(mn); if (!rs.length) return 0; const per = rs.map(r => recCost(r) / (n(r.serves) || 1)); return mn.service === 'prep' ? per.reduce((a, b) => a + b, 0) / rs.length : per.reduce((a, b) => a + b, 0); };
export const factor = (j, r, cnt) => (isPrep(j) ? units(j) / cnt : units(j)) / (n(r.serves) || 1);
export const groEst = j => { const rs = recsOf(menuOf(j)); return r2(rs.reduce((a, r) => a + recCost(r) * factor(j, r, rs.length), 0)); };
/* What the server stores when a quote goes out. The client can read it, so the chef's own grocery cost stays out unless it is billed. */
export const freeze = j => { const q = thaw(quote(j)), x = { ...j, quote: q }, c = calc(x), own = q.rate !== '' && q.rate != null; if (q.gmode !== 'cost') delete q.gest; return { ...q, rates: Object.fromEntries(dates(j).map(d => [d, !q.taxOn ? 0 : own ? n(q.rate) : rateOn(j.area, d)])), dep: c.dep, cancelDays: n(chef(j.chefId)?.cancelDays), balanceDays: n(chef(j.chefId)?.balanceDays) }; };
export const defQ = j => { const c = chef(j.chefId) || {}, p = isPrep(j), mn = menuOf(j); const soon = (pd(j.date) - pd(j.createdAt || today())) / 36e5 < n(c.rushHours); return { price: n(mn?.price) || n(p ? c.prepFrom : c.from), min: n(p ? c.prepMin : c.min), travel: n(c.travel), rush: soon ? n(c.rushFee) : 0, helper: 0, discount: 0, gmode: 'in', gest: groEst(j), taxOn: true, rate: '', depPct: n(c.depositPct) || 40, note: '' }; };
export const quote = j => ({ ...defQ(j), ...(j.quote || {}) });
/* What a sent quote pins down, so later edits to rates, recipes or settings cannot move a price the client has seen. */
export const FROZEN = ['rates', 'cover', 'dep', 'cancelDays', 'balanceDays'];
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
  const x = priceCents({ units: units(j), visits: k, price: cents(q.price), min: cents(q.min), travel: cents(q.travel), helper: cents(q.helper), rush: cents(q.rush), discount: cents(q.discount), atCost: cost, groceries: cents(q.gest), trued: j.trued == null ? null : cents(j.trued), rates: vs.map(rate), depPct: n(q.depPct), cover: j.food === 'host' ? 0 : cents(q.cover ?? (cost ? q.gest : groEst(j))) });
  const paid = pay(j, true), D = v => v / 100;
  return { k, food: D(x.food), minHit: x.minHit, gro: D(x.groVisit), visit: D(x.visit), sub: D(x.sub), tax: D(x.tax), total: D(x.total), dep: q.dep ?? D(x.dep), bumped: x.bumped, paid, held: r2(paid + n(j.credit)), pend: pay(j, false), due: r2(D(x.total) - paid - n(j.credit)), tip: pay(j, true, true), r0: rate(vs[0]), r1: rate(vs.at(-1)), miss };
}
export const minsOf = j => { const c = chef(j.chefId)?.mins || {}, g = (k, d) => c[k] == null ? d : n(c[k]); return { shop: g('shop', 60), prep: isPrep(j) ? 0 : g('prep', 60), drive: g('drive', 40), cook: g('cook', 150), serve: isPrep(j) ? 0 : g('serve', 90), clean: g('clean', 45) }; };
export const hoursOf = j => j.hours ? n(j.hours) : r2((Object.values(minsOf(j)).reduce((a, b) => a + b, 0) + minsOf(j).drive) / 60 * dates(j).length);
export const partsOf = j => all('receipts').flatMap(r => (r.parts || []).filter(p => p.jobId === j.id).map(p => ({ ...r, amt: n(p.amt) })));
export const feeOf = p => /card/i.test(p.method) ? n(p.amt) * .029 + .3 : /ACH/.test(p.method) ? Math.min(5, n(p.amt) * .008) : 0;
export function profit(j, q = quote(j)) {
  const c = calc(j, q), real = j.status === 'done', ps = partsOf(j), gr = ps.filter(p => p.cat === 'Groceries').reduce((a, p) => a + p.amt, 0), ot = ps.filter(p => p.cat !== 'Groceries').reduce((a, p) => a + p.amt, 0);
  const est = j.food === 'host' ? 0 : q.gmode === 'cost' ? n(q.gest) * c.k : groEst(j) * c.k;
  const food = real && gr ? gr : Math.max(gr, est), other = real ? ot : Math.max(ot, n(q.helper) * c.k);
  const miles = n(j.miles) * 2 * c.k, drive = miles * n(chef(j.chefId)?.mileCost ?? .7), fees = (j.payments || []).filter(p => p.ok).reduce((a, p) => a + feeOf(p), 0);
  const given = c.total ? r2(n(j.credit) * c.sub / c.total) : 0; // the part that was not sales tax
  const net = r2(c.sub - given + c.tip - food - other - drive - fees), meals = mealsOf(j), hw = hoursOf(j);
  return { c, est: !(real && gr), food, other, drive, miles, fees, given, net, meals, per: meals ? net / meals : 0, hrs: hw, ph: hw ? net / hw : 0, noMi: j.miles === undefined || j.miles === '' || j.miles === null || n(j.miles) === 0, pct: c.sub ? food / c.sub * 100 : 0 };
}
export function target(j, q) { const t = n(chef(j.chefId)?.target); if (!t || !units(j)) return 0; const p = profit(j, q), k = p.c.k; const need = (t * p.hrs + p.food + p.other + p.drive - n(q.rush) + n(q.discount)) / k - n(q.travel) - n(q.helper) - (q.gmode === 'cost' ? n(q.gest) : 0); return Math.ceil(Math.max(0, need) / units(j)); }
