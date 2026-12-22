import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import type { APIContext } from 'astro';
import { env, need, siteHost, isLocal, owners, origin } from './env';
import { sql } from './db';

export type Ctx = {
  host: string; main: boolean; site: { id: string; slug: string } | null; lost: boolean;
  user: { id: string; email: string } | null; chefId: string | null; owner: boolean; own: boolean; ip: string; auth: ReturnType<typeof client>;
};

/** The address people typed. Vercel sets x-forwarded-host; nothing in front of the app may pass one through from outside. */
export const hostOf = (r: Request) => (r.headers.get('host') || siteHost()).toLowerCase();

/** Cookies are shared between the main address and chef subdomains, so one sign-in covers both. */
function client(c: Pick<APIContext, 'request' | 'cookies'>, host: string) {
  const main = siteHost(), under = !isLocal(main) && (host === main || host.endsWith('.' + main));
  return createServerClient(need('SUPABASE_URL'), need('SUPABASE_PUBLISHABLE_KEY'), {
    cookieOptions: { path: '/', sameSite: 'lax', secure: !isLocal(host), httpOnly: true, ...(under ? { domain: main } : {}) },
    cookies: {
      getAll: () => parseCookieHeader(c.request.headers.get('cookie') ?? '').map(x => ({ name: x.name, value: x.value ?? '' })),
      setAll: (all) => { for (const { name, value, options } of all) c.cookies.set(name, value, options as any); },
    },
  });
}

/** Which chef, if any, owns this web address. */
async function siteOf(host: string): Promise<{ main: boolean; site: Ctx['site']; lost: boolean; own: boolean }> {
  const main = siteHost(), preview = [env('VERCEL_URL'), env('VERCEL_BRANCH_URL')].filter(Boolean);
  const row = async (q: any) => { const [r] = await q; return r ? { id: r.id, slug: r.slug } : null; };
  if (host === main || host === 'www.' + main || preview.includes(host) || /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
    const only = env('HOME_CHEF');
    return { main: true, site: only ? await row(sql()`select id, slug from chefs where slug = ${only} and approved`) : null, lost: false, own: false };
  }
  const under = host.endsWith('.' + main), site = under
    ? await row(sql()`select id, slug from chefs where slug = ${host.slice(0, -main.length - 1)} and approved`)
    : await row(sql()`select id, slug from chefs where domain = ${host.replace(/^www\./, '').replace(/:\d+$/, '')} and approved`);
  return { main: false, site, lost: !site, own: !under };
}

export async function context(c: Pick<APIContext, 'request' | 'cookies'> & { clientAddress?: string }): Promise<Ctx> {
  const host = hostOf(c.request), auth = client(c, host);
  const signed = /(^|;\s*)sb-/.test(c.request.headers.get('cookie') || ''), main = siteHost(), ours = host === main || host.endsWith('.' + main) || isLocal(host) || /^127\.0\.0\.1(:|$)/.test(host) || [env('VERCEL_URL'), env('VERCEL_BRANCH_URL')].includes(host);
  // A chef's own domain is not ours to trust with a sign-in, so nobody is ever signed in there.
  const [where, claims] = await Promise.all([siteOf(host), signed && ours ? auth.auth.getClaims().then(r => r.data?.claims, () => null) : null]);
  const user = claims?.sub && claims.role === 'authenticated' ? { id: claims.sub, email: String(claims.email || '').toLowerCase() } : null;
  const [mine] = user ? await sql()`select id from chefs where user_id = ${user.id}` : [];
  return { host, ...where, user, chefId: mine?.id ?? null, owner: !!user && owners().includes(user.email), ip: c.request.headers.get('x-vercel-forwarded-for') || c.request.headers.get('x-real-ip') || '', auth };
}
export const homeOrigin = () => origin();
