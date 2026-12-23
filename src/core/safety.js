/* Allergy checks, the permit guide, the day plan and the grocery list. */
import { n, tm, addD, slug, list, gap, pd, today, now } from './util.js';
import { scan, AISLES } from './facts.js';
import { S, all, chef } from './state.js';
import { isPrep, isOrder, lines, dates, stepsOf, menuOf, recsOf, factor, pay } from './maths.js';
export const detect = r => { const s = new Set(r.allergens || []); for (const i of r.ing || []) for (const a of scan(i).has) s.add(a); return [...s]; };
export const allergyText = j => [...(j.allergies || []), ...String(j.other || '').split(/[,;]+/)].map(x => x.trim()).filter(Boolean);
export const otherAl = j => String(j.other || '').toLowerCase().split(/[,;]+|\band\b/).map(s => s.trim()).filter(s => s.length > 2);
export const lab = (j, k) => (j.labels || {})[k];
/* clash: an ingredient that contains it, or a label the chef marked unsafe. may: packaged or commonly hiding it, so the label must be read. blind: no ingredients to check. */
export function risks(j, mn = menuOf(j)) {
  const o = { clash: [], may: [], blind: [] }, al = j.allergies || [], oth = otherAl(j); if (!mn || !(al.length + oth.length)) return o; const rs = recsOf(mn), seen = {};
  const free = (txt, nm) => oth.filter(x => txt.toLowerCase().includes(x.replace(/s$/, ''))).map(a => ({ dish: nm, a }));
  // What the client chose or typed can name an allergen no recipe knows about. A flavor, or an item with no recipe, needs the maker's own check.
  if (mn.cart) for (const l of mn.lines) {
    const bare = mn.bare.some(b => b.l === l), txt = [bare ? l.n : '', l.s, l.f, l.t].filter(Boolean).join(', '), has = scan({ n: txt }).has, c = [...al.filter(a => has.includes(a)).map(a => ({ dish: l.n, a, ing: [l.f, l.t].filter(Boolean).join(', ') || l.n })), ...free(txt, l.n).map(x => ({ ...x, ing: txt }))];
    const own = bare ? al.filter(a => (S.d.menus[l.id]?.dishes || []).some(d => (d.allergens || []).includes(a)) && !has.includes(a)).map(a => ({ dish: l.n, a })) : [];
    o.clash.push(...c, ...own); if (!c.length && !own.length && (bare || l.f || l.t)) o.blind.push(`${l.n}${l.f ? ` in ${l.f}` : ''}${l.t ? ` with “${l.t}”` : ''}`);
  }
  if (mn.cart && !rs.length) return o;
  if (!rs.length) { for (const d of mn.dishes || []) { const c = [...al.filter(a => (d.allergens || []).includes(a)).map(a => ({ dish: d.name, a })), ...free(d.name, d.name)]; o.clash.push(...c); if (!c.length) o.blind.push(d.name); } return o; }
  for (const r of rs) {
    if (!(r.ing || []).length) { o.blind.push(r.name); continue; } const tag = al.filter(a => (r.allergens || []).includes(a));
    for (const i of r.ing) { const s = scan(i), k = slug(i.n + '_' + i.u), l = lab(j, k); for (const a of al) if (s.has.includes(a) && l !== 'ok') o.clash.push({ dish: r.name, a, ing: i.n }); o.clash.push(...free(i.n, r.name).map(x => ({ ...x, ing: i.n })));
      if (l === 'bad' && !al.some(a => s.has.includes(a))) o.clash.push({ dish: r.name, a: list([...al, ...oth]), ing: i.n, label: 1 });
      const ai = (j.aiFlags || []).filter(f => slug(f.ing) === slug(i.n)), w = [...new Set([...al.filter(a => s.may.includes(a)), ...ai.map(f => f.a)])].filter(a => !s.has.includes(a));
      if ((w.length || s.pack) && !al.some(a => s.has.includes(a)) && !seen[k]) { seen[k] = 1; o.may.push({ k, ing: i.n, dish: r.name, a: w, why: ai[0]?.why || (w.includes('tree nuts') && /coconut/i.test(i.n) ? 'Labels no longer count coconut as a tree nut. Ask the client.' : ''), state: l }); } }
    for (const a of tag) if (!o.clash.some(c => c.dish === r.name && c.a === a) && !r.ing.some(i => scan(i).has.includes(a) && lab(j, slug(i.n + '_' + i.u)) === 'ok')) o.clash.push({ dish: r.name, a });
  } return o;
}
export const clashes = (j, mn = menuOf(j)) => risks(j, mn).clash;
/* Ingredients that stay cold. Rice flour or vanilla beans are fine on a shelf, so this is narrower than the list for finished food. */
const COLD_ING = /cream cheese|pastry cream|whipped cream|custard|cr[eè]me fra[iî]che|ricotta|mascarpone|mozzarella|\b(chicken|beef|pork|turkey|lamb|bacon|ham|sausage|fish|salmon|shrimp|crab)\b/i;
/** What a check found, as plain keys, so a tick or a swap note can be tied to exactly that. */
export const riskKeys = k => ({ blind: [...new Set(k.blind)], clash: [...new Set(k.clash.map(c => [c.dish, c.a, c.ing || ''].join('|')))] });
/** What the maker has already dealt with: listed on the draft, or kept from when the price was sent. */
export const passed = j => { const d = j.draft; return { blind: d?.blindFor ?? ((d?.blindOk ?? j.blindOk) ? j.sentFor?.blind ?? [] : []), clash: d?.alFor ?? ((d?.alOk ?? j.alOk) ? j.sentFor?.clash ?? [] : []) }; };
/** One phrase per dish and allergen, naming the ingredients when they are not obvious. */
export const clashTxt = c => {
  const o = new Map(); for (const x of c) { const k = x.label ? `${x.ing} in ${x.dish} failed your label check` : `${x.dish} has ${x.a}`, s = o.get(k) || new Set(); if (!x.label && x.ing && !x.ing.toLowerCase().includes(x.a.replace(/s$/, ''))) s.add(x.ing); o.set(k, s); }
  return list([...o].map(([k, s]) => k + (s.size ? ` (${[...s].join(', ')})` : '')));
};
/* Foods the Georgia home kitchen law (HB 398, in force since July 1, 2025) leaves out because they have to stay cold or hot. */
export const COLD = /cream cheese|cheesecake|custard|cr[eè]me|pastry cream|whipped cream|mousse|tres leches|tiramisu|pudding|quiche|\b(chicken|beef|pork|turkey|lamb|bacon|ham|sausage|fish|salmon|shrimp|crab|rice|beans|soup|stew|salsa|curry)\b/i;
export function permit(j) {
  if (isOrder(j)) {
    const k = chef(j.chefId)?.kitchen, cold = lines(j).filter(l => COLD.test([l.n, l.s, l.f, l.t, ...recsOf(S.d.menus[l.id]).map(r => r.name)].join(' ')) || recsOf(S.d.menus[l.id]).some(r => (r.ing || []).some(i => i.a === 'Meat and fish' || COLD_ING.test(i.n))));
    if (k === 'licensed') return ['ok', 'Licensed kitchen', 'You said you cook in a licensed kitchen. Keep the permit where you can show it.'];
    if (k !== 'home') return ['', 'Say where you cook', 'Open your profile, then Orders, and say if you cook at home or in a licensed kitchen. The rules are different.'];
    if (cold.length) return ['no', 'May need a licensed kitchen', `The home kitchen law covers only food that is safe without a fridge. Check ${list([...new Set(cold.map(l => l.n))])} before you sell it from home.`];
    return ['ok', 'Home kitchen', 'Georgia lets you sell food that is safe without a fridge from home, with no state license. Put the home kitchen notice on each package.'];
  }
  if (j.service === 'event' && j.food === 'chef') return ['no', 'Counts as catering', 'You bring food to an event. That is a food service business, so ask your county health department for the permit it needs.'];
  if (j.cook === 'away') return ['no', 'Permitted kitchen needed', 'You are cooking somewhere else and bringing the food. The kitchen you cook in needs a food service permit.'];
  if (j.food === 'chef' && j.gear === 'chef') return ['no', 'Counts as catering', 'You supply the food and the cooking equipment. State guidance treats that as catering, which needs a permit with a base of operation.'];
  if (j.food === 'host' && j.gear === 'host') return ['ok', 'Likely no food permit', 'The host supplies food and equipment for a private event. State guidance treats this as a personal chef.'];
  return ['', 'Ask the county', 'One side supplies the food and the other the equipment. The state guidance does not settle this case.'];
}
/** A step that starts after midnight belongs to the next day. */
const late = o => o.map(b => b.s >= 1440 ? { ...b, d: addD(b.d, 1), s: b.s - 1440, e: b.e - 1440 } : b);
export function blocks(j, date) {
  const k = stepsOf(j), t = tm(j.time), o = [], add = (w, d, s, len) => len > 0 && o.push({ w, d, s, e: s + len, j });
  if (isOrder(j)) {
    const go = t - k.drive, pack = go - k.serve, make = pack - k.cook, early = make < 420; add('shop', addD(date, -1), 600, k.shop);
    early ? add('cook', addD(date, -1), Math.min(780, 1380 - k.cook), k.cook) : add('cook', date, make, k.cook); add('serve', date, Math.max(0, pack), k.serve); add('drive', date, Math.max(0, go), k.drive); add('clean', early ? addD(date, -1) : date, early ? Math.min(780, 1380 - k.cook) + k.cook : t + k.drive, k.clean); return o;
  }
  // Nobody leaves before 5 am: what does not fit on the day is prep for the days before, at most 10 hours a day.
  const over = isPrep(j) ? 0 : Math.max(0, Math.min(k.cook, 300 - (t - k.cook - k.drive))), cook = k.cook - over, arrive = isPrep(j) ? t : t - cook, dep = arrive - k.drive, end = arrive + cook + k.serve;
  const prep = k.prep + over, ahead = over > 0 || k.shop > 600 || (prep > 0 && dep - prep < 300);
  if (ahead) {
    // Shopping, then prep, from 10 am on as many days as they need.
    let day = addD(date, -Math.ceil((k.shop + prep) / 600)), used = 0;
    for (const [w, mins] of [['shop', k.shop], ['prep', prep]]) {
      const from = o.length; for (let left = mins; left > 0;) { if (used >= 600) { day = addD(day, 1); used = 0; } const len = Math.min(left, 600 - used); add(w, day, 600 + used, len); used += len; left -= len; }
      const cnt = o.length - from; if (cnt > 1) o.slice(from).forEach((x, i) => { x.part = [i + 1, cnt]; });
    }
    add('drive', date, dep, k.drive); add('cook', date, arrive, cook); add('serve', date, arrive + cook, k.serve); add('clean', date, end, k.clean); return late(o);
  }
  add('shop', addD(date, -1), 600, k.shop); add('prep', date, Math.max(0, dep - k.prep), k.prep); add('drive', date, dep, k.drive); add('cook', date, arrive, k.cook); add('serve', date, arrive + k.cook, k.serve); add('clean', date, end, k.clean); return late(o);
}
/* A date is taken once a client has approved it. The dates table holds one row per chef per day, so two clients can never share one. */
export const busy = (chefId, date, skip) => { const c = chef(chefId); if (c?.blocked?.includes(date)) return 'blocked'; const hit = all('jobs', j => j.chefId === chefId && !isOrder(j) && j.id !== skip && (['approved', 'booked'].includes(j.status) || (['quoted', 'changes'].includes(j.status) && (pay(j, true) > 0 || pay(j, false) > 0))) && dates(j).includes(date))[0]; if (hit) return hit; const t = S.d.dates[chefId]?.[date]; return t && t !== skip ? 'taken' : undefined; };
/** Why a day cannot take another order: 'soon', 'closed', 'full', or '' when it can. */
export const shut = (c, date) => !c || gap(date) < n(c.leadDays) || (date === today() && now().slice(11, 16) >= (c.openTo || '24')) ? 'soon' : c.blocked?.includes(date) || (c.openDays && !c.openDays.includes(pd(date).getDay())) ? 'closed' : n(S.d.orders[c.id]?.[date]) >= n(c.ordersADay ?? 5) ? 'full' : '';
/** Everything to make for one day, the same items added together. */
export const toMake = js => { const o = new Map(); for (const j of js) for (const l of lines(j)) { const k = [l.n, l.u, l.s, l.f].join('|'), x = o.get(k) || { ...l, t: '', q: 0, notes: [] }; x.q += n(l.q); if (l.t) x.notes.push(l.t); o.set(k, x); } return [...o.values()].sort((a, b) => a.n.localeCompare(b.n)); };
export function groceries(j) {
  const rs = recsOf(menuOf(j)), o = {};
  for (const r of rs) for (const i of r.ing) { const f = factor(j, r, rs.length), k = slug(i.n + '_' + i.u); o[k] ||= { k, n: i.n, u: i.u, a: AISLES.includes(i.a) ? i.a : 'Other', q: 0, c: 0, sc: scan(i) }; o[k].q += n(i.q) * f; o[k].c += n(i.c) * f; }
  return Object.values(o).sort((a, b) => AISLES.indexOf(a.a) - AISLES.indexOf(b.a) || a.n.localeCompare(b.n));
}
export const qty = (q, u) => { const x = u === 'each' || u === 'can' || u === 'bunch' || u === 'ear' ? Math.ceil(q - .05) : Math.ceil(q * 4 - .05) / 4; const w = Math.floor(x), f = { .25: '¼', .5: '½', .75: '¾' }[x - w] || ''; return (w || !f ? w : '') + f + (u && u !== 'each' ? ' ' + u : ''); };
