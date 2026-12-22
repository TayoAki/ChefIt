/* Wording that both the server and the screens use, so an email, a signature and a page always say the same thing. */
import { n, r2, m, fd, addD, today, plural } from './util.js';
import { chef } from './state.js';
import { isPrep, dates, calc, quote, cutoff, cancelDays, balanceDays } from './maths.js';
export const what = j => isPrep(j) ? `${n(j.guests)} people, ${n(j.meals)} meals each, ${plural(dates(j).length, 'week')}` : plural(n(j.guests), 'guest');
export const first = j => /^the /i.test(j.client?.name || '') ? 'there' : (j.client?.name || 'there').split(' ')[0];
export const termLines = j => {
  const c = calc(j), ch = chef(j.chefId) || {}, q = quote(j), ev = isPrep(j) ? 'first visit' : 'event', D = d => fd(d, { weekday: 'long', month: 'long', day: 'numeric' }), k = cancelDays(j), cut = cutoff(j), bal = addD(j.date, -balanceDays(j)), cnt = addD(j.date, -3), rest = r2(c.total - c.dep);
  return [`The deposit of ${m(c.dep)} holds ${D(j.date)}, the day of the ${ev}.`,
    cut < today() ? `${D(j.date)} is less than ${plural(k, 'day')} away, so the deposit is not returned if you cancel after paying it.` : `Cancel on or before ${D(cut)} and you get the deposit back in full. Cancel after ${D(cut)} and ${ch.name} keeps it.`,
    `If ${ch.name} cancels, you get back everything you paid.`,
    rest > .009 ? `The other ${m(rest)} is due ${bal <= today() ? 'as soon as you approve' : 'by ' + D(bal)}.` : '',
    cnt > today() ? `Tell ${ch.name} the final guest count by ${D(cnt)}.` : '',
    j.food === 'host' ? 'You buy the groceries.' : q.gmode === 'cost' ? 'Groceries are billed at cost, so the last payment is adjusted to the receipts.' : 'Groceries are included in the price.',
    'You have listed every allergy at the table, and the kitchen will be clean and working.'].filter(Boolean);
};
