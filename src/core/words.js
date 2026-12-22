/* Wording that both the server and the screens use, so an email, a signature and a page always say the same thing. */
import { n, r2, m, fd, addD, today, plural, list } from './util.js';
import { chef } from './state.js';
import { KIND, TRADE } from './facts.js';
import { isPrep, isOrder, lines, cart, units, dates, calc, quote, cutoff, cancelDays, balanceDays } from './maths.js';
/** The words Georgia sets for food made in a home kitchen, O.C.G.A. 26-2-473. Do not reword them. */
export const HOME_NOTICE = 'This product was produced at a residential property that is exempt from state inspection. This product may contain allergens.';
/** chef, baker, caterer, teacher or cook, for the middle of a sentence. */
export const who = c => (TRADE[c?.trade] || TRADE.chef)[1];
export const kind = j => KIND[j.service] || KIND.dinner;
/** What to call this booking when nobody named an occasion. */
export const title = j => j.occasion || (isOrder(j) ? cart(j)?.name || 'Order' : isPrep(j) ? 'Meal prep' : kind(j).t);
/** "a guest", "a meal", or "a dozen" for something sold by the dozen */
export const per = x => { const u = x.service === 'order' ? x.unit || 'each' : (KIND[x.service] || KIND.dinner).unit; return u === 'each' ? 'each' : 'a ' + u; };
/** The profit screens count meals, people or items. */
export const one = j => j && isOrder(j) ? 'an item' : j?.service === 'class' ? 'a person' : 'a meal';
/** Text for a package label. Georgia asks for ingredients by weight, which only the maker knows, so they finish it. */
export const labelText = (mn, rs, has, c, l) => [[mn.name, l?.s, l?.f].filter(Boolean).join(', '), rs.length ? 'Ingredients: ' + [...new Set(rs.flatMap(r => r.ing.map(i => i.n)))].join(', ') : 'Ingredients: ', l?.f || l?.t ? `Add what goes into: ${[l.f, l.t].filter(Boolean).join(', ')}` : '', has.length ? 'Contains: ' + has.join(', ') : '', 'Net weight: ', c.name, c.homeId || '', c.homePhone || '', c.kitchen === 'home' ? HOME_NOTICE : ''].filter(Boolean).join('\n');
export const what = j => isOrder(j) ? `${plural(units(j), 'item')} for ${j.how === 'delivery' ? 'delivery' : 'pickup'}` : j.service === 'class' ? plural(n(j.guests), 'person', 'people') : isPrep(j) ? `${n(j.guests)} people, ${n(j.meals)} meals each, ${plural(dates(j).length, 'week')}` : plural(n(j.guests), 'guest');
export const first = j => /^the /i.test(j.client?.name || '') ? 'there' : (j.client?.name || 'there').split(' ')[0];
export const termLines = j => {
  const c = calc(j), ch = chef(j.chefId) || {}, q = quote(j), ord = isOrder(j), ev = isPrep(j) ? 'first visit' : j.service === 'class' ? 'class' : 'event', D = d => fd(d, { weekday: 'long', month: 'long', day: 'numeric' }), k = cancelDays(j), cut = cutoff(j), bal = addD(j.date, -balanceDays(j)), cnt = addD(j.date, -3), rest = r2(c.total - c.dep), dep = rest > .009 ? 'deposit' : 'payment';
  return [c.dep < .009 ? `Nothing is due now. Your approval holds ${D(j.date)}.` : ord ? `The ${rest > .009 ? 'deposit' : 'payment'} of ${m(c.dep)} holds your place for ${D(j.date)}, the day of your ${j.how === 'delivery' ? 'delivery' : 'pickup'}.` : `The deposit of ${m(c.dep)} holds ${D(j.date)}, the day of the ${ev}.`,
    cut < today() ? `${D(j.date)} is less than ${plural(k, 'day')} away, so the ${dep} is not returned if you cancel after paying it.` : `Cancel on or before ${D(cut)} and you get the ${dep} back in full. Cancel after ${D(cut)} and ${ch.name} keeps it.`,
    `If ${ch.name} cancels, you get back everything you paid.`,
    rest > .009 ? `The other ${m(rest)} is due ${bal <= today() ? 'as soon as you approve' : 'by ' + D(bal)}.` : '',
    !ord && cnt > today() ? `Tell ${ch.name} the final guest count by ${D(cnt)}.` : '',
    ord ? `Your order is ${list(lines(j).map(l => `${n(l.q)} ${[l.u === 'each' ? '' : l.u, l.n].filter(Boolean).join(' ')}${[l.s, l.f, l.t].filter(Boolean).length ? ` (${[l.s, l.f, l.t].filter(Boolean).join(', ')})` : ''}`))}.` : j.food === 'host' ? 'You buy the groceries.' : q.gmode === 'cost' ? 'Groceries are billed at cost, so the last payment is adjusted to the receipts.' : 'Groceries are included in the price.',
    ord ? 'You have listed every allergy of the people who will eat this.' : j.service === 'event' ? 'You have listed every allergy among your guests, and there will be a clean place to serve from.' : 'You have listed every allergy at the table, and the kitchen will be clean and working.',
    ord && ch.kitchen === 'home' ? HOME_NOTICE : ''].filter(Boolean);
};
