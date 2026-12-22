import type { APIRoute } from 'astro';
/** The link in the sign-in email. Mail scanners open links, so this page asks for one tap before it uses the code. */
export const GET: APIRoute = ({ url }) => {
  const t = (url.searchParams.get('token_hash') || '').replace(/[^\w-]/g, '');
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Sign in to Ladle</title><style>:root{color-scheme:light dark}body{font:18px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;text-align:center;padding:20px}button{font:700 18px system-ui;padding:14px 26px;border:0;border-radius:14px;background:#8a1240;color:#fff}</style><form method="post"><h1>Sign in to Ladle</h1><input type="hidden" name="t" value="${t}"><button>Sign me in</button></form></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
};
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const t = String((await request.formData()).get('t') || ''), { error } = await locals.ctx.auth.auth.verifyOtp({ token_hash: t, type: 'email' });
  return redirect(error ? '/signin?old=1' : '/bookings', 303);
};
