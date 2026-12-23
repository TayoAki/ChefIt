/** Reminders that depend on the date: deposits, balances, reviews, labels and tax rates. The key on each one stops repeats. */
import { broke } from './problems';
import { sql, change } from './db';
import { see } from './booking';
import { tellChef, tellClient, tellOwner } from './notify';
import { calc, balanceDays, dates, thisVisit } from '../core/maths.js';
import { risks } from '../core/safety.js';
import { title } from '../core/words.js';
import { today, addD, gap, fd, ft, m, plural } from '../core/util.js';

export async function daily() {
  const t = today();
  const rows = await sql()`select b.id, b.chef_id, b.client_id, b.client_name, b.date, b.status, b.service, b.how, c.name as chef from bookings b join chefs c on c.id = b.chef_id where b.status in ('approved', 'booked') or (b.status = 'done' and b.date >= ${addD(t, -21)})`;
  for (const b of rows) try {
    await change(async tx => {
      const r = (await see(tx, b.chef_id, b.id))((j: any) => { const c = calc(j); return { c, back: j.refund?.outside, due: addD(j.date, -balanceDays(j)), labels: risks(j).may.filter((x: any) => x.state !== 'ok').length, last: dates(j).at(-1), next: [thisVisit(j)].find((d: string) => d >= t), signed: j.signed?.at?.slice(0, 10), name: title(j), j }; });
      const path = '/bookings/' + b.id, mine = '/kitchen/jobs/' + b.id, left = r.c.due > .009 && !r.c.pend && !r.back; // after a refund made inside Stripe the chef decides what is still owed
      if (b.status === 'approved' && !r.c.pend && r.signed && r.signed < t && b.date >= t) await tellClient(tx, b, { key: 'dep1:' + b.id + r.signed, subject: b.service === 'order' ? 'Your order is not paid yet' : 'Your deposit is still due', text: `${m(r.c.dep - r.c.held)} holds ${fd(b.date)} with ${b.chef}.`, path });
      if (b.status === 'booked' && b.service === 'order' && gap(b.date) === 1) await tellClient(tx, b, { key: `ready:${b.id}:${b.date}`, subject: b.how === 'pickup' ? 'Pick up your order tomorrow' : 'Your order comes tomorrow', text: b.how === 'pickup' ? `${r.name} from ${b.chef} is ready tomorrow at ${ft(r.j.time)}.${r.j.address ? ` Pick it up at ${r.j.address}.` : ''}` : `${b.chef} delivers ${r.name} tomorrow at about ${ft(r.j.time)}.`, path });
      if (b.status === 'booked' && left && r.due <= t) await tellClient(tx, b, { key: `bal:${b.id}:${r.due}`, subject: 'Your balance is due', text: `${m(r.c.due)} is due to ${b.chef} for ${fd(b.date)}.`, path });
      if (b.status === 'done' && left) await tellClient(tx, b, { key: `bal2:${b.id}`, subject: 'There is a balance left', text: `${m(r.c.due)} is still due to ${b.chef}.`, path });
      if (b.status === 'booked' && r.next && gap(r.next) <= 2 && r.labels) await tellChef(tx, b.chef_id, { key: `labels:${b.id}:${r.next}`, subject: `Read ${plural(r.labels, 'label')} for ${b.client_name}`, text: `${b.client_name} has an allergy, and ${plural(r.labels, 'label')} on the grocery list ${r.labels > 1 ? 'are' : 'is'} not checked yet.`, path: mine + '?tab=groceries' });
      if (b.status === 'done' && r.last! < t) { const [had] = await tx`select 1 from reviews where booking_id = ${b.id}`; if (!had) await tellClient(tx, b, { key: 'review:' + b.id, subject: b.service === 'dinner' ? `How was dinner with ${b.chef}?` : `How was ${b.chef}?`, text: `A short review helps other people find ${b.chef}.`, path, sms: false }); }
    });
  } catch (e: any) { await broke('Reminder', e); }
  const [{ end }] = await sql()`select max(to_date) as end from tax_rates`;
  if (gap(end) <= 21) await change(tx => tellOwner(tx, { key: 'tax:' + end + (gap(end) <= 7 ? ':now' : ''), subject: 'Sales tax rates run out soon', text: `The Georgia rates are confirmed through ${fd(end, { month: 'long', day: 'numeric', year: 'numeric' })}. Quotes for later dates wait until you add the next quarter.`, path: '/owner/rates' }));
  await sql()`delete from usage where day < ${addD(t, -7)}`;
  await sql()`delete from tries where at < now() - interval '2 days'`;
  await sql()`delete from auth.codes where expires_at < now()`; await sql()`delete from auth.sessions where expires_at < now()`;
  await sql()`delete from problems where last_at < now() - interval '30 days'`;
  await sql()`delete from reports where created_at < now() - case when sorted then interval '180 days' else interval '1 year' end`;
  return rows.length;
}
