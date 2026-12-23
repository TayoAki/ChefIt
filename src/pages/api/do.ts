import type { APIRoute } from 'astro';
import { act } from '../../server/actions';
import { loadPage } from '../../server/load';
import { json, safely, body, where } from '../../server/reply';

/** Make one change, then hand back a fresh copy of the screen the person is on. */
export const POST: APIRoute = ({ request, locals }) => safely(async () => {
  const { action, args, path } = await body(request), u = where(path), out = await act(locals.ctx, String(action), args).catch(e => { if (e && typeof e === 'object') e.place = 'Action ' + String(action).slice(0, 20); throw e; }) || {};
  if (out.go || out.url) return json(out);
  const page = await loadPage(locals.ctx, u.pathname, u.searchParams);
  return json({ ...out, page: page.go ? undefined : { view: page.view, id: page.id, state: page.state } });
});
