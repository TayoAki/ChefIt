import type { APIRoute } from 'astro';
import { origin } from '../server/env';
import { asUser } from '../server/db';
/** Reads as a stranger would, so only public chefs are listed. */
export const GET: APIRoute = async ({ locals }) => {
  const { host, main, site, lost } = locals.ctx, at = origin(host), chefs = main && !site ? await asUser(null, tx => tx`select slug from chefs order by slug limit 5000`) : [];
  const urls = lost ? [] : ['/', ...chefs.map(c => '/chefs/' + c.slug), ...(main ? ['/start', '/terms', '/privacy'] : [])];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${at}${u}</loc></url>`).join('')}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
};
