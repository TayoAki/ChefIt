/** Settings come from the environment, so no key is ever in the code or sent to a browser. */
export const env = (k: string) => (process.env[k] || '').trim();
export const need = (k: string) => { const v = env(k); if (!v) throw new Error(`Missing setting: ${k}. See SETUP.md.`); return v; };

/** The main web address, such as ladle.app or localhost:4321. */
export const siteHost = () => env('SITE_HOST').toLowerCase() || env('RAILWAY_PUBLIC_DOMAIN').replace(/^\*\./, '') || 'localhost:4321';
/** The free address Railway gives the site. It works before a domain is set up, and shows the same thing after. */
export const isRailway = (host: string) => /^[a-z0-9-]+\.up\.railway\.app$/.test(host);
export const isLocal = (host: string) => /(^|\.)localhost(:\d+)?$/.test(host);
export const origin = (host = siteHost()) => (isLocal(host) ? 'http://' : 'https://') + host;
export const have = {
  stripe: () => !!env('STRIPE_SECRET_KEY'),
  sms: () => !!(env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && (env('TWILIO_MESSAGING_SERVICE_SID') || env('TWILIO_FROM'))),
  email: () => !!(env('RESEND_API_KEY') || env('MAILPIT_URL')),
  ai: () => !!env('ANTHROPIC_API_KEY'),
};
export const owners = () => env('OWNER_EMAILS').toLowerCase().split(/[,\s]+/).filter(Boolean);
/** A problem to show the person, not a bug. */
export class Oops extends Error { constructor(message: string, public status = 400) { super(message); } }
