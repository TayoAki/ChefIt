/** Works out what one address shows: which screen, whose records, and what the browser tab says. */
import { atl } from '../core/util.js';
import { asUser, sql } from './db';
import { isId } from './booking';
import { unproved } from './notify';
import type { Ctx } from './context';
import { env, have, origin, siteHost } from './env';
import * as D from './data';
import * as M from './map';
import { match, SIDE } from '../core/routes.js';
import { withState } from '../core/state.js';
import { clashes } from '../core/safety.js';
import { cover } from '../ui/draw.js';
import { list, fd } from '../core/util.js';
import { TRADE } from '../core/facts.js';
import { title } from '../core/words.js';

export type Page = { view: string; id: string; state: any; title: string; desc: string; image: string; status?: number; go?: string; index?: boolean };
const MARKET = 'Private chefs, bakers, caterers and home cooks in Atlanta. Browse menus, book a date or order ahead, approve the price and pay online.';

export async function loadPage(ctx: Ctx, path: string, q: URLSearchParams): Promise<Page> {
  const hit = match(path, ctx.site?.id), [view, arg] = hit || ['gone', ''], side = SIDE(view), user = ctx.user;
  const home = ctx.main ? '' : origin();
  const base = { confirm: user && have.sms() ? await unproved(sql(), user.id) : '', user: user && { email: user.email, chef: ctx.chefId || '', owner: ctx.owner }, me: ctx.chefId || '', site: ctx.site?.id || null, cfg: { home, photos: `${env('SUPABASE_URL')}/storage/v1/object/public/photos/`, ai: have.ai(), stripe: have.stripe(), sms: have.sms(), host: siteHost(), beta: env('BETA') === 'on', support: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env('SUPPORT_EMAIL')) ? env('SUPPORT_EMAIL') : '' } };
  const page = (o: Partial<Page> & { d?: any; more?: any }): Page => ({ view, id: arg, title: 'Ladle', desc: MARKET, image: '/img/spread-l.webp', state: { ...base, ...o.more, d: o.d || {} }, ...o });
  const gone = () => page({ view: 'gone', id: '', title: 'Not found', status: 404 });
  const signin = () => page({ view: 'signin', id: path + (q.size ? '?' + q : ''), title: 'Sign in' });

  if (ctx.lost || !hit) return gone();
  const rest = q.size ? '?' + q : '';
  if (ctx.own && !(view === 'chef' && arg === ctx.site!.id) && !['terms', 'privacy'].includes(view)) return page({ go: origin(`${ctx.site!.slug}.${siteHost()}`) + path + rest });
  // Another chef's page belongs on the main address; the same chef's page has a shorter one here.
  if (ctx.site && ['chef', 'book'].includes(view) && arg !== ctx.site.id) {
    if (arg === ctx.site.slug) return page({ go: (view === 'chef' ? '/' : '/book') + rest });
    if (!ctx.main) return page({ go: home + path + rest }); base.site = null;
  }
  if (side !== 'client' && !ctx.main) return page({ go: home + path + (q.size ? '?' + q : '') });
  if (['terms', 'privacy'].includes(view)) return page({ title: view === 'terms' ? 'Terms' : 'Privacy' });
  if (view === 'help') return page({ title: 'Help' });
  if (view === 'start') return page({ title: 'Start a food business in Atlanta', desc: 'What bakers, caterers, meal prep cooks and private chefs need to start selling in Georgia, and how to take orders on Ladle.', index: true });
  if (view === 'signin') return user ? page({ go: safeNext(q.get('next')) }) : page({ id: safeNext(q.get('next')), title: 'Sign in' });

  if (['explore', 'chef', 'book'].includes(view)) return asUser(user, async tx => {
    let id = arg;
    if (view !== 'explore' && arg !== ctx.site?.id) { const [r] = await tx`select id from chefs where slug = ${arg}`; if (!r) return gone(); id = r.id; }
    const d: any = await D.shop(tx, view === 'explore' ? undefined : id), tax = await D.tax(tx);
    if (view === 'explore') return page({ d, more: { tax }, title: 'Chefs, bakers and caterers in Atlanta', index: true });
    const c = d.chefs[id]; if (!c) return gone();
    const pic = withState({ d }, () => c.photo || cover(Object.values(d.menus)[0]));
    const image = /\//.test(pic) ? base.cfg.photos + pic : `/img/${pic}.webp`;
    const extra: any = {};
    if (view === 'book' && user) {
      const [p] = await tx`select name, phone, sms_ok from profiles where user_id = ${user.id}`; extra.profile = { name: p?.name || '', phone: p?.phone || '', sms: !!p?.sms_ok };
      const again = q.get('again');
      if (isId(again)) { const [r] = await tx`select * from bookings where id = ${again} and client_id = ${user.id}`; if (r) extra.again = M.bookingOut(r); }
    }
    const names = Object.values(d.menus).map((x: any) => x.name);
    return page({ id, d, more: { tax, ...extra }, image, index: view === 'chef' && c.approved && !c.hidden, title: view === 'chef' ? `${c.name}, ${TRADE[c.trade][0].toLowerCase()} in Atlanta` : `Book ${c.name}`,
      desc: `${c.tag || TRADE[c.trade][0]}. ${names.length ? `Choose from ${list(names.slice(0, 3))}. ` : ''}${c.services.includes('dinner') || c.services.includes('prep') ? 'Cooks in your kitchen in' : 'Serves'} ${c.areas || 'Atlanta'}.` });
  });

  if (!user) return signin();
  if (side === 'owner') {
    if (!ctx.owner) return gone();
    const rows = await sql()`select ${sql()(M.CHEF_COLS)} from chefs order by approved, created_at`, tax = await D.tax(sql() as any), rv = await sql()`select * from reviews where not removed order by created_at desc limit 40`;
    const said = await sql()`select id, email, page, device, body, created_at from reports where not sorted order by id desc limit 50`, bugs = await sql()`select key, place, message, page, count, last_at from problems where not sorted order by browser, last_at desc limit 50`;
    const [mail] = await sql()`select count(*) filter (where status = 'failed' and error <> 'Too late to be useful' and created_at > now() - interval '7 days')::int as failed, count(*) filter (where status in ('waiting', 'sending') and next_at < now() - interval '30 minutes')::int as late, (select count(*) from reports where not sorted)::int as said, (select count(*) from problems where not sorted)::int as bugs from outbox`;
    return page({ d: { chefs: Object.fromEntries(rows.map(r => [r.id, M.chefOut(r)])), reviews: Object.fromEntries(rv.map(r => [r.booking_id, M.reviewOut(r)])) }, more: { tax, watch: { failed: mail.failed, late: mail.late, more: Math.max(0, mail.said - 50) + Math.max(0, mail.bugs - 50), said: said.map(r => ({ ...r, id: String(r.id), created_at: atl(r.created_at) })), bugs: bugs.map(r => ({ ...r, last_at: atl(r.last_at) })) } }, title: view === 'rates' ? 'Sales tax rates' : 'Owner' });
  }
  if (view === 'account') return asUser(user, async tx => { const [p] = await tx`select name, phone, sms_ok from profiles where user_id = ${user.id}`; return page({ more: { profile: { name: p?.name || '', phone: p?.phone || '', sms: !!p?.sms_ok } }, title: 'Account' }); });

  if (side === 'client') {
    const one = ['booking', 'chat'].includes(view) ? arg : undefined; if (one && !isId(one)) return gone();
    const p = await asUser(user, async tx => {
    const d: any = await D.clientSide(tx, user.id), tax = await D.tax(tx), j = one && d.jobs[one];
    if (one && !j) return gone();
    return page({ d, more: { tax }, title: j ? `${withState({ d }, () => title(j))}, ${fd(j.date)}` : view === 'messages' ? 'Messages' : 'Bookings' });
    });
    // After the read above has let go of its connection: holding one while asking for another can freeze the site.
    const j = one && p.state.d.jobs?.[one]; if (j && !['new', 'declined', 'cancelled'].includes(j.status)) j.clash = await clashFor(one!, j);
    return p;
  }

  // The kitchen
  if (!ctx.chefId) return page({ view: 'profile', id: 'new', title: 'Set up your kitchen' });
  return asUser(user, async tx => {
    const d: any = await D.kitchen(tx, ctx.chefId!), tax = await D.tax(tx);
    if (['job', 'reply'].includes(view) && !d.jobs[arg]) return gone();
    if (view === 'draft' && arg !== 'new' && !d.jobs[arg]) return gone();
    if (['menu', 'recipe'].includes(view) && arg !== 'new' && !d[view + 's'][arg]) return gone();
    if (view === 'job') { const s: any = await D.shop(tx); d.chefs = { ...s.chefs, ...d.chefs }; d.dates = s.dates; d.orders = s.orders; delete d.dates[ctx.chefId!]; }
    if (view === 'receipt') return page({ id: q.get('job') && d.jobs[q.get('job')!] ? q.get('job')! : '', d, more: { tax }, title: 'Add a receipt' });
    const j = d.jobs[arg];
    return page({ d, more: { tax }, title: j ? j.client.name : ({ today: 'Today', jobs: 'Jobs', menus: 'Menus and items', money: 'Money', inbox: 'Inbox', profile: 'Profile' } as any)[view] || 'Kitchen' });
  });
}

/** Clients cannot read recipes, so the server checks them and passes on only the clash. */
async function clashFor(id: string, view: any) {
  const d: any = await D.kitchen(sql() as any, view.chefId, id), j = d.jobs[id];
  if (!j) return [];
  return withState({ d, me: view.chefId }, () => clashes({ ...j, id })).map((x: any) => ({ dish: x.dish, a: x.a, ...(x.label ? { ing: x.ing, label: 1 } : {}) }));
}
export const safeNext = (s: string | null) => (s && /^\/(?![\/\\])[\w\-./?=&%]*$/.test(s) ? s : '/bookings');
