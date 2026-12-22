import type { APIRoute } from 'astro';
import { origin, env, siteHost } from '../server/env';
/** Preview copies on Vercel stay out of search. */
export const GET: APIRoute = ({ locals }) => {
  const { host } = locals.ctx, preview = host !== siteHost() && [env('VERCEL_URL'), env('VERCEL_BRANCH_URL')].includes(host);
  return new Response(preview ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nDisallow: /api/\nDisallow: /auth/\nDisallow: /kitchen\nDisallow: /owner\nDisallow: /bookings\nDisallow: /messages\nDisallow: /account\nDisallow: /signin\n\nSitemap: ${origin(host)}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
};
