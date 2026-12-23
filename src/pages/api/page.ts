import type { APIRoute } from 'astro';
import { loadPage } from '../../server/load';
import { json, safely, where } from '../../server/reply';
export const GET: APIRoute = ({ url, locals }) => safely(async () => {
  const u = where(url.searchParams.get('path')), p = await loadPage(locals.ctx, u.pathname, u.searchParams);
  return json(p.go ? { go: p.go } : { view: p.view, id: p.id, state: p.state });
}, 'Refreshing a page');
