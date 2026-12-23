import { defineMiddleware } from 'astro:middleware';
import { context } from './server/context';
import { env, isLocal } from './server/env';
import { match } from './core/routes.js';
import { broke } from './server/problems';

/** Shown when the database or the page itself fails. Needs nothing else to work. */
const trouble = (api: boolean, status: number) => { const t = 'Something went wrong on our side.', u = 'Your booking and payments are safe. Try again in a minute.'; return api
  ? new Response(JSON.stringify({ error: `${t} Try again in a minute.` }), { status, headers: { 'content-type': 'application/json' } })
  : new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Something went wrong</title><style>:root{color-scheme:light dark}body{font:18px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;text-align:center;padding:20px}</style><h1>${t}</h1><p>${u}</p><p><a href="">Try again</a></p></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '60' } }); };
const WEBHOOK = /^\/api\/(stripe\/webhook|twilio\/inbound|cron|health)$/;
export const onRequest = defineMiddleware(async (c, next) => {
  const path = c.url.pathname;
  if (WEBHOOK.test(path)) return next();
  const api = path.startsWith('/api/');
  try { c.locals.ctx = await context(c as any); } catch (e) { await broke('Opening a page', e, path); return trouble(api, 503); }
  // Nothing private runs on a chef's own domain. Those pages send people to the chef's address on this site.
  if (c.locals.ctx.own && api && !['/api/page', '/api/oops'].includes(path)) return new Response('Not here', { status: 404 });
  // A change must come from one of our own pages.
  if (!['GET', 'HEAD'].includes(c.request.method)) {
    const from = c.request.headers.get('origin'); let ok = false; try { ok = !!from && new URL(from).host.toLowerCase() === c.locals.ctx.host; } catch {}
    if (!ok) return new Response('That request did not come from this site.', { status: 403 });
  }
  let r: Response; try { r = await next(); } catch (e) { await broke(api ? 'Page ' + path : 'Page ' + (match(path, c.locals.ctx.site?.id)?.[0] || 'other'), e, path); return trouble(api, 500); }
  const storage = env('SUPABASE_URL') ? new URL(env('SUPABASE_URL')).origin : '';
  const set = (k: string, v: string) => { try { r.headers.set(k, v); } catch {} };
  if (!import.meta.env.DEV) set('content-security-policy', `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${storage}; font-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`);
  set('x-content-type-options', 'nosniff'); set('referrer-policy', 'strict-origin-when-cross-origin'); set('x-frame-options', 'DENY');
  if (!isLocal(c.locals.ctx.host)) set('strict-transport-security', 'max-age=31536000');
  if (!r.headers.has('cache-control')) set('cache-control', 'private, no-store');
  return r;
});
