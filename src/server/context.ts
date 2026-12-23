import type { APIContext } from 'astro';
import { env, siteHost, isLocal, isRailway, owners, origin } from './env';
import { whoIs } from './signin';
import { sql } from './db';

export type Ctx = {
  host: string; main: boolean; site: { id: string; slug: string } | null; lost: boolean;
  user: { id: string; email: string } | null; chefId: string | null; owner: boolean; own: boolean; ip: string;
};

/** The address people typed. */
export const hostOf = (r: Request) => (r.headers.get('host') || siteHost()).toLowerCase();

/** Which chef, if any, owns this web address. */
async function siteOf(host: string): Promise<{ main: boolean; site: Ctx['site']; lost: boolean; own: boolean }> {
  const main = siteHost();
  const row = async (q: any) => { const [r] = await q; return r ? { id: r.id, slug: r.slug } : null; };
  if (host === main || host === 'www.' + main || isRailway(host) || /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
    const only = env('HOME_CHEF');
    return { main: true, site: only ? await row(sql()`select id, slug from chefs where slug = ${only} and approved`) : null, lost: false, own: false };
  }
  const under = host.endsWith('.' + main), site = under
    ? await row(sql()`select id, slug from chefs where slug = ${host.slice(0, -main.length - 1)} and approved`)
    : await row(sql()`select id, slug from chefs where domain = ${host.replace(/^www\./, '').replace(/:\d+$/, '')} and approved`);
  return { main: false, site, lost: !site, own: !under };
}

export async function context(c: Pick<APIContext, 'request' | 'cookies' | 'url'>): Promise<Ctx> {
  const host = hostOf(c.request), main = siteHost(), ours = host === main || host.endsWith('.' + main) || isLocal(host) || isRailway(host) || /^127\.0\.0\.1(:|$)/.test(host);
  // A chef's own domain is not ours to trust with a sign-in, so nobody is ever signed in there.
  const [where, me] = await Promise.all([siteOf(host), ours ? whoIs(c, host, !/\.(txt|xml)$/.test(c.url.pathname)) : null]);
  // Railway sets x-real-ip itself. Nothing else in the request can say where someone is.
  return { host, ...where, user: me?.user ?? null, chefId: me?.chefId ?? null, owner: !!me && owners().includes(me.user.email), ip: c.request.headers.get('x-real-ip') || '' };
}
export const homeOrigin = () => origin();
