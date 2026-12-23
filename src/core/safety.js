/* Allergy checks, the permit guide, the day plan and the grocery list. */
import { n, tm, addD, slug, list, gap, pd, today, now } from './util.js';
import { scan, AISLES } from './facts.js';
import { S, all, chef } from './state.js';
import { isPrep, isOrder, lines, dates, stepsOf, waitOf, menuOf, recsOf, factor, pay, thisVisit } from './maths.js';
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
/** Bookings whose groceries can be bought with others: orders, and visits where the chef buys the food. */
const shares = j => isOrder(j) || j.food !== 'host';
/** Is this booking on a shopping trip, and for this visit when a day is given? */
const onTrip = (b, id, date) => b.on ? b.on.some(x => x.id === id && (!date || x.date === date)) : b.j.id === id;
const inOrder = o => o.sort((a, b) => a.d.localeCompare(b.d) || a.s - b.s);
export function blocks(j, date) {
  if (!shares(j)) return visitBlocks(j, date);
  const mine = orderPlan(j.chefId, j).filter(b => onTrip(b, j.id, isOrder(j) ? '' : date)).map(b => ({ ...b, j }));
  return isOrder(j) ? mine : inOrder([...visitBlocks(j, date).filter(b => b.w !== 'shop'), ...mine]);
}
/** One visit on its own, with shopping the day before. */
function visitBlocks(j, date) {
  const k = stepsOf(j), t = tm(j.time), o = [], add = (w, d, s, len) => len > 0 && o.push({ w, d, s, e: s + len, j });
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
/** Everything on the schedule: each visit, all orders planned together, and the shopping trips they share. */
export const allBlocks = js => { const ids = new Set(js.map(j => j.id)); return [...js.filter(j => !isOrder(j)).flatMap(j => dates(j).flatMap(d => visitBlocks(j, d).filter(b => b.w !== 'shop' || !shares(j)))), ...[...new Set(js.map(j => j.chefId))].flatMap(c => orderPlan(c).filter(b => b.on ? b.on.some(x => ids.has(x.id)) : ids.has(b.j.id)))]; };
const dayNo = d => { const [y, m, x] = d.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, x) / 864e5); }, dayOf = x => new Date(x * 864e5).toISOString().slice(0, 10);
/** Plans all of a chef's orders around each other and around the visits. Working back from each pickup, every step takes the latest free time from 7 am to 10 pm, at most 10 hours a day and never on a day off. */
/** Every step of the orders, and every shared shopping trip. */
export const orderPlan = (chefId, also) => planned(chefId, also).out;
/** One shopping trip covers orders the kitchen starts making within three days after it, and visits within two, because they often need raw meat or fish. */
const TRIP = j => isOrder(j) ? 3 : 2;
/** The paid bookings bought on the same trip as this one, itself included. A later week of a meal prep plan joins once the visit before it is over, because its list still holds the earlier week until then. */
export const tripOf = j => shares(j) && j.status === 'booked' ? (planned(j.chefId, j).trips.find(t => t.xs.some(x => x.j.id === j.id && x.date === thisVisit(j)))?.xs || [{ j, date: thisVisit(j) }]).filter(x => x.j.status === 'booked' && x.date === thisVisit(x.j) && !(x.j.visits || []).includes(x.date)).map(x => x.j) : [];
/** Who a receipt is shared with: this visit's trip once its shopping is ticked, else the last trip whose day has come, else the one being planned. */
export const splitOf = j => {
  if (!shares(j)) return []; const ts = planned(j.chefId, j, true).trips, mine = (t, d) => t.xs.some(x => x.j.id === j.id && (!d || x.date === d));
  const t = (j.checks?.r_shop0 && ts.find(t => mine(t, thisVisit(j)))) || ts.filter(t => t.d <= dayNo(today()) && mine(t)).at(-1); return t ? t.xs.map(x => x.j).filter(x => ['booked', 'done'].includes(x.status)) : tripOf(j);
};
/** What one person's order says about an ingredient: `stop` when they cannot have it as it is, `need` while its label waits to be read. */
export const lineState = (j, k) => { const K = risks(j), g = groceries(j).find(x => x.k === k), r = K.may.find(x => x.k === k), bad = r?.state === 'bad'; return { g, bad, stop: bad || !!g && K.clash.some(c => c.ing === g.n), need: !!r && r.state !== 'ok' }; };
/** One list for a whole trip. Each row adds up what is for people who can have the item. `free` are those people, `stop` the ones who need a swap, `read` the next person whose label is unread. */
export function tripList(js) {
  const o = {};
  for (const j of js) for (const g of groceries(j)) { const { bad, stop, need } = lineState(j, g.k), id = g.k + '|' + g.n.toLowerCase() + '|' + g.u, y = o[id] ||= { ...g, for: [] }; y.for.push({ j, q: g.q, c: g.c, got: !!j.checks?.['g_' + g.k], bad, stop, need, has: stop ? g.sc.has.filter(a => (j.allergies || []).includes(a)) : [] }); }
  const sum = (xs, k) => xs.reduce((a, f) => a + f[k], 0);
  return Object.values(o).map(y => { const free = y.for.filter(f => !f.stop), left = free.filter(f => !f.got), stop = y.for.filter(f => f.stop && !f.got); return { ...y, free, stop, read: left.find(f => f.need), some: left.length > 0 && left.length < free.length, open: left, q: sum(free, 'q'), c: sum(free, 'c'), left: sum(left, 'q'), done: !left.length && (free.length > 0 || !stop.length) }; }).sort((a, b) => AISLES.indexOf(a.a) - AISLES.indexOf(b.a) || a.n.localeCompare(b.n));
}
/** `past` adds finished bookings from the last two months, to see who an earlier trip was for. */
function planned(chefId, also, past = false) {
  const live = j => ['approved', 'booked'].includes(j.status) || (past && j.status === 'done' && dates(j).some(d => Math.abs(dayNo(d) - dayNo(today())) < 60)), js = all('jobs', j => j.chefId === chefId && j.id !== also?.id && live(j)); if (also) js.push(also);
  const off = new Set((chef(chefId)?.blocked || []).map(dayNo)), taken = [], fixed = [], used = {}, out = [], starts = [], CAP = 600;
  const hold = (s, e) => { if (e <= s) return; taken.push({ s, e }); const d = Math.floor(s / 1440); used[d] = (used[d] || 0) + e - s; }, left = d => off.has(d) ? 0 : CAP - (used[d] || 0);
  const got = (j, d) => { const next = thisVisit(j); return (j.visits || []).includes(d) || (d === next ? !!j.checks?.r_shop0 : d < next); }; // earlier weeks are done, later ones still to buy
  const put = (j, w, s, e, more = {}) => { const d = Math.floor(s / 1440); out.push({ w, d: dayOf(d), s: s - d * 1440, e: e - d * 1440, j, ...more }); };
  const free = (s, e) => !taken.some(x => x.s < e && x.e > s);
  // The latest free time that ends by `end`, in pieces of at least `min` minutes when it does not fit in one go.
  const back = (end, len, min, from = 420, to = 1320) => {
    const got = [], last = Math.floor(end / 1440) - 90; let t = end, need = len;
    while (need > 0) {
      const d = Math.floor((t - 1) / 1440), lo = d * 1440 + from, hi = Math.min(t, d * 1440 + to), least = Math.min(min, need);
      if (d < last) { got.unshift({ s: t - need, e: t }); break; } // nothing is free for three months
      if (hi - lo < least || left(d) < least) { t = d * 1440; continue; }
      const on = taken.find(x => x.s < hi && x.e >= hi); if (on) { t = on.s; continue; }
      const start = Math.max(lo, ...taken.filter(x => x.e < hi).map(x => x.e)), room = Math.min(hi - start, left(d), need);
      if (room < least) { t = start; continue; }
      got.unshift({ s: hi - room, e: hi }); hold(hi - room, hi); need -= room; t = hi - room;
    }
    return got;
  };
  const ahead = (start, len) => { for (let t = start, i = 0; i < 2000; i++, t += 5) { const d = Math.floor(t / 1440); if (!off.has(d) && t >= d * 1440 + 420 && t + len <= d * 1440 + 1380 && free(t, t + len)) { hold(t, t + len); return { s: t, e: t + len }; } } hold(start, start + len); return { s: start, e: start + len }; };
  for (const j of js.filter(x => !isOrder(x))) for (const d of dates(j)) {
    const bs = visitBlocks(j, d), abs = b => ({ s: dayNo(b.d) * 1440 + b.s, e: dayNo(b.d) * 1440 + b.e }), work = shares(j) ? bs.filter(b => b.w !== 'shop') : bs;
    if (shares(j)) starts.push({ j, date: d, got: got(j, d), after: d > j.date ? abs(bs.at(-1) || { d, s: 0, e: 0 }).e - 7 * 1440 : 0, k: stepsOf(j), at: work.length ? abs(work[0]).s : dayNo(d) * 1440 + tm(j.time), alone: bs.filter(b => b.w === 'shop').map(abs) });
    for (const b of work) { const s = dayNo(b.d) * 1440 + b.s, e = dayNo(b.d) * 1440 + b.e; hold(s, e); if (['drive', 'cook', 'serve'].includes(b.w)) fixed.push({ s, e }); }
  }
  const os = js.filter(isOrder).map(j => { const k = stepsOf(j), due = dayNo(j.date) * 1440 + tm(j.time); return { j, k, due, go: due - k.drive }; }).sort((a, b) => b.go - a.go || (a.j.id < b.j.id ? -1 : 1));
  // Deliveries have a set time, so they go in first, with the drive home.
  const trips = os.filter(x => x.k.drive).map(x => ({ ...x, clash: fixed.some(y => y.s < x.due + x.k.drive && y.e > x.go) || os.some(y => y !== x && y.k.drive && y.go < x.due + x.k.drive && y.due + y.k.drive > x.go) }));
  for (const x of trips) { hold(x.go, x.due + x.k.drive); put(x.j, 'drive', x.go, x.due, { clash: x.clash }); }
  for (const { j, k, go } of os) {
    const wait = waitOf(j), many = (w, xs, more = {}) => xs.forEach((x, i) => put(j, w, x.s, x.e, { ...(xs.length > 1 ? { part: [i + 1, xs.length] } : {}), ...(i === xs.length - 1 ? more : {}) }));
    const pack = back(go, k.serve, 120), ready = (pack[0]?.s ?? go) - Math.max(wait, k.clean), make = back(ready, k.cook, 60), done = make.at(-1)?.e ?? ready; many('serve', pack); many('cook', make, wait ? { wait } : {});
    if (k.clean) { const cs = []; for (let need = k.clean, at = done; need > 0; need -= 240) { cs.push(ahead(at, Math.min(240, need))); at = cs.at(-1).e; } many('clean', cs); }
    starts.push({ j, date: j.date, got: got(j, j.date), k, at: make[0]?.s ?? pack[0]?.s ?? go });
  }
  // Trips are made one at a time, earliest work first. Each picks its real day, then takes along whatever is still fresh when its work starts.
  const groups = [], now_ = dayNo(today()), dayAt = x => Math.floor(x.at / 1440), minsFor = xs => { const each = xs.map(x => x.k.shop), top = Math.max(...each); return each.length < 2 || !top ? top : Math.max(5, Math.round((top + (each.reduce((p, q) => p + q, 0) - top) / 4) / 5) * 5); }; // the longest shop, plus a quarter of each of the others
  // 10 am if it is free, then later that day, then earlier.
  const slot = (d, len, after = 0) => { if (left(d) < len) return -1; for (const [from, to] of [[600, 1260], [480, 600 + len]]) for (let t = from; t + len <= to; t += 15) if (d * 1440 + t >= after && free(d * 1440 + t, d * 1440 + t + len)) return d * 1440 + t; return -1; };
  // No free day since the visit before: shop that same morning, as late as it fits before the work starts.
  const morning = (x, len) => { const d = dayAt(x) * 1440; if (left(dayAt(x)) >= len) for (let t = Math.floor((x.at - d - len) / 15) * 15; t >= 420; t -= 15) if (d + t >= x.after && free(d + t, d + t + len)) return d + t; return -1; };
  const since = xs => Math.max(0, ...xs.map(x => x.after || 0)); // a weekly plan shops again only after the visit before
  const trip = (xs, s, e, more = {}) => { const g = groups.at(-1); if (!more.part || more.part[0] === 1) g.d = Math.floor(s / 1440); hold(s, e); put(xs[0].j, 'shop', s, e, { js: xs.map(x => x.j), on: xs.map(x => ({ id: x.j.id, date: x.date, now: x.date === thisVisit(x.j) })), ...more }); }, parts = (xs, ps) => ps.forEach((p, i) => trip(xs, p.s, p.e, ps.length > 1 ? { part: [i + 1, ps.length] } : {}));
  const wait_ = starts.sort((p, q) => p.at - q.at || (p.j.id < q.j.id ? -1 : 1));
  while (wait_.length) {
    const x = wait_.shift(), got = x.got, own = x.alone?.length && x.alone.every(p => p.s >= (x.after || 0) && free(p.s, p.e) && !off.has(Math.floor(p.s / 1440))) ? x.alone : null;
    let d = dayAt(x) - 1; const last = d - 30; while (d > last && slot(d, x.k.shop, x.after) < 0) d--; const fits = d > last;
    // What is already shopped for stays out of the next trip, and nothing new joins a trip whose day has passed.
    const mates = fits ? wait_.filter(y => y.got === got && dayAt(y) - d <= TRIP(y.j) && (got || d >= now_ || dayAt(y) <= now_)) : [];
    while (mates.length && slot(d, minsFor([x, ...mates]), since([x, ...mates])) < 0) mates.pop(); // too much for one day: the latest work goes on the next trip
    const xs = [x, ...mates], len = minsFor(xs); for (const y of mates) wait_.splice(wait_.indexOf(y), 1); const g = { xs, d: fits ? d : dayAt(x) - 1 }; groups.push(g);
    if (!len) continue;
    if (!mates.length && own) parts(xs, own);
    else if (fits) { const at = slot(d, len, since(xs)); trip(xs, at, at + len); }
    else if (x.after && morning(x, len) >= 0) { const at = morning(x, len); trip(xs, at, at + len); }
    else parts(xs, back(dayAt(x) * 1440, len, 240, 480, 1260));
  }
  return { out: inOrder(out), trips: groups };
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
