import { defineMiddleware } from 'astro:middleware';
import { context } from './server/context';
import { env, isLocal } from './server/env';

const WEBHOOK = /^\/api\/(stripe\/webhook|twilio\/inbound|cron)$/;
export const onRequest = defineMiddleware(async (c, next) => {
  const path = c.url.pathname;
  if (WEBHOOK.test(path)) return next();
  c.locals.ctx = await context(c as any);
  // A change must come from one of our own pages.
  if (!['GET', 'HEAD'].includes(c.request.method)) {
    const from = c.request.headers.get('origin'); let ok = false; try { ok = !!from && new URL(from).host.toLowerCase() === c.locals.ctx.host; } catch {}
    if (!ok) return new Response('That request did not come from this site.', { status: 403 });
  }
  const r = await next(), storage = env('SUPABASE_URL') ? new URL(env('SUPABASE_URL')).origin : '';
  const set = (k: string, v: string) => { try { r.headers.set(k, v); } catch {} };
  if (!import.meta.env.DEV) set('content-security-policy', `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${storage}; font-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'`);
  set('x-content-type-options', 'nosniff'); set('referrer-policy', 'strict-origin-when-cross-origin'); set('x-frame-options', 'DENY');
  if (!isLocal(c.locals.ctx.host)) set('strict-transport-security', 'max-age=31536000');
  if (!r.headers.has('cache-control')) set('cache-control', 'private, no-store');
  return r;
});
