import type { APIRoute } from 'astro';
/** For Railway: the site has started. It says nothing about the database, because restarting the site would not fix that. */
export const GET: APIRoute = () => new Response('ok', { headers: { 'cache-control': 'no-store', 'content-type': 'text/plain' } });
