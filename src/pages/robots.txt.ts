import type { APIRoute } from 'astro';
import { origin, siteHost, isRailway } from '../server/env';
/** The spare address from Railway stays out of search. */
export const GET: APIRoute = ({ locals }) => {
  const { host } = locals.ctx, preview = host !== siteHost() && isRailway(host);
  return new Response(preview ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nDisallow: /api/\nDisallow: /kitchen\nDisallow: /owner\nDisallow: /bookings\nDisallow: /messages\nDisallow: /account\nDisallow: /signin\n\nSitemap: ${origin(host)}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
};
