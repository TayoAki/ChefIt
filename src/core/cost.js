/* From what a package costs to what a recipe uses of it: "$5 for 5 lb of flour" and "3 cups" make 79 cents. */
import { n, r2 } from './util.js';
/** Reads 2, 1.5, 1,000, 1/2, 1 1/2, 1-1/2 and 1½. */
export const amt = v => {
  const t = String(v ?? '').trim().replace(/(\d)?\s*([\u00bc-\u00be\u2150-\u215e])/, (_, w, f) => (w ? w + ' ' : '') + f.normalize('NFKD').replace('\u2044', '/')).replace(/,(?=\d{3}(\D|$))/g, '');
  const x = t.match(/^(?:(\d+)[\s-]+)?(\d+)\s*\/\s*(\d+)/); return x ? +x[3] ? n(x[1]) + x[2] / x[3] : 0 : n(t);
};
/** Extra minutes for each one: null when nothing readable was typed, because 0 means the time never changes. */
export const minsEach = v => /^\s*(\.?\d|[\u00bc-\u00be\u2150-\u215e]|-)/.test(String(v ?? '')) ? amt(v) : null;
const G = { g: 1, gram: 1, gr: 1, kg: 1000, kilo: 1000, kilogram: 1000, oz: 28.3495, ounce: 28.3495, lb: 453.592, pound: 453.592, '#': 453.592, stick: 113.398 }; // grams
const CUP = 236.588, ML = { ml: 1, milliliter: 1, l: 1000, liter: 1000, litre: 1000, tsp: CUP / 48, teaspoon: CUP / 48, tbsp: CUP / 16, tbs: CUP / 16, tablespoon: CUP / 16, 'fl oz': CUP / 8, floz: CUP / 8, 'fluid ounce': CUP / 8, cup: CUP, c: CUP, pint: CUP * 2, pt: CUP * 2, quart: CUP * 4, qt: CUP * 4, gallon: CUP * 16, gal: CUP * 16 };
const EACH = { '': 1, each: 1, ea: 1, piece: 1, pc: 1, pcs: 1, egg: 1, large: 1, count: 1, ct: 1, dozen: 12, doz: 12, dz: 12 };
/* Grams in one US cup, from the King Arthur Baking ingredient weight chart. The first match wins, so the longer names come first. */
const CUPS = [[/graham cracker crumbs/, 100], [/(chocolate|chocolate chunk|butterscotch|caramel|peanut butter|mint|cinnamon|baking|white|dark|semi-?sweet|bittersweet)\b.*\bchips?\b/, 170], [/peanut butter/, 270], [/condensed milk/, 312], [/milk powder|(powdered|dry|dried) (skim |whole |nonfat )?(butter)?milk/, 112], [/cream cheese/, 227],
  [/almond flour|almond meal/, 96], [/coconut flour/, 128], [/rice flour/, 142], [/whole wheat/, 113], [/^((all|bread|cake|plain|white|unbleached|bleached|pastry|self|ap|organic|king arthur)\b.*)?\bflour\b/, 120],
  [/brown sugar/, 213], [/(powdered|confectioner\S*|icing) sugar/, 113], [/\bsugar\b/, 198], [/buttermilk|sour cream|yogurt/, 227], [/\bbutter\b/, 226], [/cocoa/, 84], [/\bextract\b/, 224, 1], [/coconut oil/, 198], [/\boil\b/, 198, 1], [/\bmilk\b|(heavy|whipping|light) cream|half and half/, 227], [/^((warm|cold|hot|ice) )?water\b/, 227],
  [/\bhoney\b/, 336], [/maple syrup|corn syrup/, 312, 1], [/molasses/, 340, 1], [/\bjam\b|preserves/, 340], [/corn ?starch/, 112], [/corn ?meal/, 138], [/baking powder/, 192], [/baking soda/, 288], [/\bsalt\b/, 288], [/\byeast\b/, 144], [/walnuts?|pecans?/, 113], [/raisins/, 149]];
/* Names that look like one of those but weigh something else. Better to ask than to be wrong. */
const NOT = /snap|cookie|wafer|crackers|sprinkle|substitute|lettuce|beans?\b|mustard|pork|squash|spray|frosting|buttercream|shortbread|shortening|roasted|flavou?red|sugar.?free|gluten.?free|nibs|milk chocolate(?!.*chips?\b)|cocoa butter|(powdered|dry) peanut|peanut butter (powder|cup)|(almond|cashew|pistachio|hazelnut|pecan|walnut|seed|sunflower|apple|pumpkin|shea|\bnut|mango) butter\b|(coconut|maple|date|palm|pearl|sanding|decorating) sugar|(kosher|flaky|flaked|coarse|maldon|rock|himalayan|pretzel|curing)\b.*\bsalt|flour tortilla|pancake|candied|glazed|caramel sauce/;
/** Grams a cup, and whether "oz" on its bottle means fluid ounces when the recipe goes by cups or spoons. 0 when we are not sure enough to guess. */
const cupOf = name => { const s = String(name || '').toLowerCase(); if (NOT.test(s)) return [0]; const x = CUPS.find(([r]) => r.test(s)); return x ? [x[1], x[2]] : [0]; };
const unit = u => { const raw = String(u ?? '').trim().replace(/\./g, ''); if (raw === 'T') return ['v', ML.tbsp]; if (raw === 't') return ['v', ML.tsp]; const s = raw.toLowerCase().replace(/\s+/g, ' '); for (const k of [s, s.replace(/s$/, ''), s.replace(/es$/, '')]) { if (Object.hasOwn(G, k)) return ['w', G[k], k]; if (Object.hasOwn(ML, k)) return ['v', ML[k]]; if (Object.hasOwn(EACH, k)) return ['n', EACH[k]]; } return ['x', 1, s]; };
const same = (a, b) => [a, a + 's', a + 'es'].includes(b) || [b + 's', b + 'es'].includes(a);
/** What the used amount costs. @returns {{ c?: number, g?: number, why?: string } | null} null when no package is given; { why } when it cannot be worked out. */
export function useCost(i) {
  const pc = amt(i.pc); if (pc <= 0) return null; const q = amt(i.q), pq = amt(i.pq); if (pq <= 0) return { why: 'Add how much is in the package.' }; if (q <= 0) return { why: 'Add how much the recipe uses.' };
  let [a, av, an] = unit(i.u), [b, bv, bn] = unit(i.pu); const [cup, fluid] = cupOf(i.n), oz = k => k === 'oz' || k === 'ounce';
  if (fluid) { if (oz(an) && b === 'v') [a, av] = ['v', ML['fl oz']]; else if (oz(bn) && a === 'v') [b, bv] = ['v', ML['fl oz']]; }
  let use = q * av, got = pq * bv, about = false;
  if (a !== b && cup && 'wv'.includes(a) && 'wv'.includes(b)) { const g = cup / CUP; if (a === 'v') use *= g; else got *= g; about = true; }
  else if (a !== b || (a === 'x' && !same(an, bn))) return { why: `We can’t compare ${String(i.u || 'each').trim()} with ${String(i.pu || 'each').trim()} for this. Use the same kind of unit for both, or type the cost.` };
  return { c: r2(pc * use / got), ...(about ? { g: Math.round(a === 'v' ? use : q * av) } : {}) };
}
/** The cost of one ingredient line: worked out from the package when it can be, else what was typed. */
export const ingCost = i => useCost(i)?.c ?? n(i.c);

const FEE = .029, FLAT = .3; // a card payment
/** One item, one size. r: what the maker set: p price, food, k packaging, m minutes, pay and run an hour, min smallest order. */
export function sizeUp({ p, food, k, m, pay, run, min }) {
  const h = n(m) / 60, flat = FLAT / (n(min) || 1), power = h * n(run), time = h * n(pay), fee = n(p) > 0 ? n(p) * FEE + flat : 0, out = n(food) + n(k) + power + fee, keep = n(p) - out;
  const need = (n(food) + n(k) + power + time + flat) / (1 - FEE), step = need < 10 ? 4 : 1;
  return { food: n(food), pack: n(k), power, time, fee, out, full: out + time, keep, ph: h ? keep / h : 0, sug: h && n(pay) ? Math.max(0, Math.ceil(need * step - 1e-9)) / step || 0 : 0 };
}
/** One visit: a dinner, a prep day, an event or a class. p, food and k are for each guest, meal or person; the rest is for the whole visit.
    g: how many, o: rentals and the like, m: minutes of work, drive: minutes both ways, w: minutes in a kitchen that costs run an hour, min: smallest bill, travel: the fee on top. */
export function visitUp({ p, g, food, k, o, m, w, drive, pay, run, min, travel }) {
  const c = Math.max(1, n(g)), h = (n(m) + n(drive)) / 60, foods = n(food) * c, pack = n(k) * c, power = n(w) / 60 * n(run), time = h * n(pay), dishes = Math.max(n(p) * c, n(min)), bill = n(p) > 0 ? dishes + n(travel) : 0, fee = bill ? bill * FEE + FLAT : 0;
  const out = foods + pack + n(o) + power + fee, keep = bill - out, whole = Math.max(0, (foods + pack + n(o) + power + time + FLAT) / (1 - FEE) - n(travel)), need = whole / c, step = need < 10 ? 4 : 1;
  return { g: c, h, min: n(min), food: foods, pack, other: n(o), power, time, fee, bill, minOk: n(pay) > 0 && n(min) > 0 && n(min) >= whole - 1e-9, minHit: n(p) > 0 && n(min) > n(p) * c, out, full: out + time, keep, ph: h ? keep / h : 0, sug: h && n(pay) ? Math.max(0, Math.ceil(need * step - 1e-9)) / step || 0 : 0 };
}
