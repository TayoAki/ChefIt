/* Helpers for driving the real app in a real browser, with sign-in codes read from the local mail catcher. */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
export const { chromium } = (() => { for (const p of ['playwright', '@playwright/test', '/opt/node22/lib/node_modules/playwright', process.env.PLAYWRIGHT_PATH].filter(Boolean)) try { return require(p); } catch {} throw Error('Install playwright to run the browser tests.'); })();
export const BASE = process.env.BASE || 'http://localhost:4321', MAIL = process.env.MAILPIT_URL || 'http://127.0.0.1:54324';
export async function mails(to, since = 0) { const x = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('to:"' + to + '"')}&limit=200`)).json(); return x.messages.filter(m => +new Date(m.Created) >= since); }
export async function code(to, since) { for (let i = 0; i < 40; i++) { for (const m of await mails(to, since)) { const x = m.Subject.match(/\b\d{6}\b/) || (await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).Text.match(/\b\d{6}\b/); if (x) return x[0]; } await new Promise(r => setTimeout(r, 150)); } throw Error('No code for ' + to); }
/** A signed-in browser. Problems the page reports are collected in ctx.bad. */
export async function person(browser, email, o = {}) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, ...o }), p = await c.newPage(), bad = []; c.setDefaultTimeout(6000);
  p.on('pageerror', e => bad.push(p.url() + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') bad.push(p.url() + ' ' + m.text()); });
  if (email) { const t = Date.now() - 1000; await p.goto(BASE + '/signin'); await ready(p); await p.fill('#si_email', email); await p.click('main form .btn'); await p.waitForSelector('#si_code'); await p.fill('#si_code', await code(email, t)); await Promise.all([p.waitForURL(u => !u.pathname.startsWith('/signin')), p.click('main form .btn')]); await ready(p); }
  return { c, p, bad };
}
export const ready = p => p.waitForSelector('html[data-ready]', { state: 'attached', timeout: 8000 });
export const open = async (p, url) => { await p.goto(url.startsWith('http') ? url : BASE + url); await ready(p); };
