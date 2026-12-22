/* Signing in, the account page and the legal pages. */
import { h } from '../core/util.js';
import { S } from '../core/state.js';
import { go } from '../core/routes.js';
import { SH, V } from './v.js';
import { F, btn, errBox, link, phoneBox } from './draw.js';
import { smsTick } from './client.js';

export const codeForm = next => S.f.si_to
  ? `<form class="s20" data-s="code:${h(next)}" novalidate><p>We emailed a six-digit code to <b>${h(S.f.si_to)}</b>. It can take a minute.</p>${F('si_code', 'Code', '', { ac: 'one-time-code', im: 'numeric' })}<div class="row nw"><button class="btn wide">Continue</button></div><button type="button" class="btn alt sm" data-a="resend">Use another email or send a new code</button></form>`
  : `<form class="s20" data-s="signin" novalidate>${F('si_email', 'Email', '', { t: 'email', ac: 'email' })}<button class="btn wide">Email me a code</button></form>`;
V.signin = next => `<div class="narrow s20"><h1>Sign in</h1><p>No password needed. New here? This makes your account too.</p>${errBox()}${codeForm(next)}<small>By signing in you agree to the <a href="${go('terms')}">terms</a> and <a href="${go('privacy')}">privacy notice</a>.</small></div>`;
SH.code = () => `<div class="in s12"><h2>Check your email</h2>${errBox()}${codeForm('')}<small>This keeps your bookings private to you.</small></div>`;
V.account = () => { const p = S.profile || {}; return `<div class="narrow s20"><h1>Account</h1>${errBox()}${phoneBox()}<p>${h(S.user.email)}</p><form class="s20" data-s="account" novalidate><div class="g2">${F('ac_n', 'Name', p.name || '', { ac: 'name' })}${F('ac_p', 'Mobile number', p.phone || '', { t: 'tel', ac: 'tel' })}</div>${S.cfg.sms ? smsTick('ac_sms', 'Text me about my bookings', !!p.sms) : ''}<div><button class="btn">Save</button></div></form><section class="box"><h2>${S.user.chef ? 'Your kitchen' : 'Do you cook for people?'}</h2><p>${S.user.chef ? 'Requests, quotes, groceries and money are on the chef side.' : 'Set up a kitchen, add your menus and take bookings here.'}</p><div>${link(S.user.chef ? 'today' : 'profile-new', S.user.chef ? 'Open my kitchen' : 'Set up my kitchen', 'sm')}</div></section><div class="row">${S.user.owner ? link('owner', 'Owner tools') : ''}${btn('signout', 'Sign out', 'alt sm')}</div><small><a href="${go('terms')}">Terms</a> and <a href="${go('privacy')}">Privacy</a></small></div>`; };
export const page = (t, parts) => `<div class="narrow s20"><h1>${t}</h1>${parts.map(([a, b]) => `<section class="s6"><h2>${a}</h2><p>${b}</p></section>`).join('')}<div>${link('explore', 'Back to the front page')}</div></div>`;
V.terms = () => page('Terms', [
  ['Who you are dealing with', 'Ladle is a booking tool. Each chef runs their own business. When you book, your agreement and your payment are with the chef, not with Ladle.'],
  ['Quotes and deposits', 'Nothing is booked until you approve a quote and pay the deposit it shows. The quote lists the price, the sales tax, the deposit and the last day you can cancel for a full refund. You get a copy by email.'],
  ['Canceling', 'If you cancel by the date in your agreement, the chef returns everything you paid. After that date the chef keeps the deposit. If the chef cancels, you get everything back.'],
  ['Allergies', 'You must list every allergy at the table. The app checks ingredient names and reminds the chef to read labels, but it cannot promise that food is free of an allergen. Talk to your chef about any severe allergy, and call 911 if someone reacts.'],
  ['Text messages', `If you turn on texts, we send messages about your bookings, such as quotes, payments and arrival times. How many depends on your bookings. Message and data rates may apply. Reply STOP to end them or HELP for help. Phone companies are not responsible for late or missed messages.`],
  ['Fair use', 'Do not use the site to harass anyone, post false reviews or break the law. We can close an account that does.']]);
V.privacy = () => page('Privacy', [
  ['What we keep', 'Your name, email, phone number, address for the event, allergies and diet notes, messages, bookings and payment records. We ask for these so a chef can cook for you safely.'],
  ['Who sees it', 'You and the chef you book. Other clients and other chefs cannot see it. If your chef passes your request to another chef, that chef sees your request details instead, but not your earlier chat.'],
  ['Payments', 'Stripe handles card details. We never see or store your card number.'],
  ['Companies that help us run the site', 'Supabase stores the data, Vercel runs the site, Stripe takes payments, Resend sends email, Twilio sends texts, and Claude, made by Anthropic, helps chefs draft menus. When a chef uses Claude for your booking it gets the allergies, diet notes and occasion, not your name, address or contact details.'],
  ['Text messages', 'We do not sell your phone number or share it with anyone for marketing. Your consent to get texts is never shared with other companies.'],
  ['Cookies', 'One set of cookies keeps you signed in. There are no advertising or tracking cookies.'],
  ['Your choices', 'Write to the chef or to us to see, correct or delete your data. We may have to keep payment and tax records for as long as the law says.']]);
