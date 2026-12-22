/* Signing in, the account page and the legal pages. */
import { h } from '../core/util.js';
import { S } from '../core/state.js';
import { go } from '../core/routes.js';
import { SH, V } from './v.js';
import { F, btn, errBox, im, link, phoneBox, topBack, v } from './draw.js';
import { smsTick } from './client.js';

export const codeForm = next => S.f.si_to
  ? `<form class="s20" data-s="code:${h(next)}" novalidate><p>We emailed a six-digit code to <b>${h(S.f.si_to)}</b>. It can take a minute.</p>${F('si_code', 'Code', '', { ac: 'one-time-code', im: 'numeric' })}<div class="row nw"><button class="btn wide">Continue</button></div><button type="button" class="btn alt sm" data-a="resend">Use another email or send a new code</button></form>`
  : `<form class="s20" data-s="signin" novalidate>${F('si_email', 'Email', '', { t: 'email', ac: 'email' })}<button class="btn wide">Email me a code</button></form>`;
V.signin = next => `<div class="narrow s20"><h1>Sign in</h1><p>No password needed. New here? This makes your account too.</p>${errBox()}${codeForm(next)}<small>By signing in you agree to the <a href="${go('terms')}">terms</a> and <a href="${go('privacy')}">privacy notice</a>.</small></div>`;
SH.code = () => `<div class="in s12"><h2>Check your email</h2>${errBox()}${codeForm('')}<small>This keeps your bookings private to you.</small></div>`;
V.account = () => { const p = S.profile || {}; return `<div class="narrow s20"><h1>Account</h1>${errBox()}${phoneBox()}<p>${h(S.user.email)}</p><form class="s20" data-s="account" novalidate><div class="g2">${F('ac_n', 'Name', p.name || '', { ac: 'name' })}${F('ac_p', 'Mobile number', p.phone || '', { t: 'tel', ac: 'tel' })}</div>${S.cfg.sms ? smsTick('ac_sms', 'Text me about my bookings', !!p.sms) : ''}<div><button class="btn">Save</button></div></form><section class="box"><h2>${S.user.chef ? 'Your kitchen' : 'Do you cook or bake for people?'}</h2><p>${S.user.chef ? 'Requests, prices, groceries and money are on the kitchen side.' : 'Set up a kitchen, add what you make, and take bookings and orders here.'}</p><div>${link(S.user.chef ? 'today' : 'profile-new', S.user.chef ? 'Open my kitchen' : 'Set up my kitchen', 'sm')} ${S.user.chef ? '' : link('start', 'What do I need first?')}</div></section><div class="row">${S.user.owner ? link('owner', 'Owner tools') : ''}${btn('signout', 'Sign out', 'alt sm')}</div><small><a href="${go('terms')}">Terms</a> and <a href="${go('privacy')}">Privacy</a></small></div>`; };
const A = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
/* What each kind of business needs in Georgia. Checked against the state's own pages in December 2026. */
const GUIDE = {
  home: ['Bake or make food at home', 'cake', [
    ['No state license, no fee', `Since July 1, 2025, Georgia lets you make and sell cottage food from your home kitchen without a state license. ${A('https://agr.georgia.gov/cottage-food', 'State cottage food page')}`],
    ['Only food that is safe without a fridge', 'Breads, cookies, most cakes, candy, jam, granola, dry mixes, popcorn and roasted coffee are fine. Cheesecake, custard, cream fillings, meat and hot meals are not.'],
    ['Say it was made at home', 'Each label, or your web page, needs your name, phone, and your address or a free state ID number, with the state’s notice. Ladle puts the notice on your page.'],
    ['Take a short food safety course', 'The state asks for an accredited one. A food handler course counts.'],
    ['Sell in Georgia', 'You can sell in person, online, by mail and through shops. Selling across state lines falls under federal rules, so ask first.']]],
  cater: ['Cater, or sell hot and cold meals', 'trays', [
    ['You need a licensed kitchen', 'Catering and packed meals are not cottage food, so you cannot cook them for sale in your home kitchen. Many people rent time in a shared commercial kitchen.'],
    ['Talk to your county health department first', `Catering counts as a food service business, and the county gives the permit. ${A('https://dph.georgia.gov/environmental-health/food-service', 'State food service page')}`],
    ['Making packaged food in a rented kitchen', `That can need a Food Sales Establishment License from the state instead. ${A('https://agr.georgia.gov/cottage-food-faq', 'State questions and answers')}`]]],
  visit: ['Cook in people’s homes', 'table', [
    ['Cook there, with their food', 'The simplest setup is to cook in the client’s own kitchen for the people who live there and their guests. Counties can see it differently when you bring food you made somewhere else.'],
    ['Ask your county', `Inspectors decide case by case, so call before your first job. ${A('https://dph.georgia.gov/environmental-health/food-service', 'State food service page')}`],
    ['Ladle checks each job', 'Every booking shows whether the setup looks simple or may need a permit.']]],
  teach: ['Teach cooking classes', 'board', [
    ['Where you teach matters', 'A class in someone’s home is different from a class in a rented space. Ask the county health department if guests will eat what they make.'],
    ['Ask about insurance', 'Knives, heat and guests make cover worth having from the first class.']]]
};
V.start = () => { const k = v('g_t', { caterer: 'cater', prep: 'visit', chef: 'visit', teacher: 'teach' }[S.d.chefs[S.me]?.trade] || 'home'), [t, pic, parts] = GUIDE[k]; return `<div class="narrow s20">${topBack(S.user?.chef ? 'today' : 'explore')}<h1>Start a food business in Atlanta</h1><p>Pick what you want to do. Here is what Georgia asks for, and what to do next.</p><div class="pick">${Object.entries(GUIDE).map(([a, x]) => `<label><input type="radio" name="g_t" data-g="g_t" value="${a}"${a === k ? ' checked' : ''}>${im(x[1], 'th s')}<span><b>${x[0]}</b></span><i></i></label>`).join('')}</div><section class="card"><h2>${t}</h2>${parts.map(([a, b]) => `<div class="s6"><h3>${a}</h3><p>${b}</p></div>`).join('')}</section>
  <section class="card"><h2>Everyone needs these</h2><div class="s6"><h3>A business license</h3><p>Your city or county gives it out. Ask about home business and zoning rules at the same time.</p></div><div class="s6"><h3>A sales tax number</h3><p>Most food you prepare is taxed. Ladle adds the right rate, and you pay it to the state. ${A('https://dor.georgia.gov/taxes/register-new-business-georgia', 'Register with the state')}</p></div><div class="s6"><h3>Liability insurance and a separate bank account</h3><p>The law may not ask for these, but they protect you when something goes wrong.</p></div></section>
  <section class="card"><h2>Then sell on Ladle</h2><p>${S.user?.chef ? 'Your kitchen is set up. Finish the list on your Today page.' : 'Make your page, add what you sell, and say how you get paid. We look at every new kitchen before it opens.'}</p><div>${link(S.user?.chef ? 'today' : 'profile-new', S.user?.chef ? 'Open my kitchen' : 'Set up my kitchen', '')}</div></section><small>Rules change and this is not legal advice. The state pages linked here were checked in December 2026. Questions about cottage food: 404-656-3627.</small></div>`; };
export const page = (t, parts) => `<div class="narrow s20"><h1>${t}</h1>${parts.map(([a, b]) => `<section class="s6"><h2>${a}</h2><p>${b}</p></section>`).join('')}<div>${link('explore', 'Back to the front page')}</div></div>`;
V.terms = () => page('Terms', [
  ['Who you are dealing with', 'Ladle is a booking tool. Each chef, baker, caterer or teacher runs their own business. We call all of them “the cook” here. When you book or order, your agreement and your payment are with the cook, not with Ladle.'],
  ['Quotes and deposits', 'Nothing is booked until you approve the price and pay the deposit it shows, which can be the full amount. The quote lists the price, the sales tax, the deposit and the last day you can cancel for a full refund. You get a copy by email.'],
  ['Canceling', 'If you cancel by the date in your agreement, the cook returns everything you paid. After that date the cook keeps the deposit. If the cook cancels, you get everything back.'],
  ['Allergies', 'You must list every allergy of the people who will eat. The app checks ingredient names and reminds the cook to read labels, but it cannot promise that food is free of an allergen. Talk to your cook about any severe allergy, and call 911 if someone reacts.'],
  ['Food from home kitchens', 'Some bakers and makers cook at home, which Georgia allows for foods that are safe without a fridge. Their pages say so. The state does not inspect those kitchens.'],
  ['Text messages', `If you turn on texts, we send messages about your bookings, such as quotes, payments and arrival times. How many depends on your bookings. Message and data rates may apply. Reply STOP to end them or HELP for help. Phone companies are not responsible for late or missed messages.`],
  ['Fair use', 'Do not use the site to harass anyone, post false reviews or break the law. We can close an account that does.']]);
V.privacy = () => page('Privacy', [
  ['What we keep', 'Your name, email, phone number, address for the event or delivery, allergies and diet notes, messages, bookings and payment records. We ask for these so the cook can make your food safely.'],
  ['Who sees it', 'You and the chef, baker or other cook you book. Other clients and other cooks cannot see it. If your cook passes your request to someone else, that person sees your request details instead, but not your earlier chat.'],
  ['Payments', 'Stripe handles card details. We never see or store your card number.'],
  ['Companies that help us run the site', 'Supabase stores the data, Vercel runs the site, Stripe takes payments, Resend sends email, Twilio sends texts, and Claude, made by Anthropic, helps cooks draft menus. When a cook uses Claude for your booking it gets the allergies, diet notes and occasion, not your name, address or contact details.'],
  ['Text messages', 'We do not sell your phone number or share it with anyone for marketing. Your consent to get texts is never shared with other companies.'],
  ['Cookies', 'One set of cookies keeps you signed in. There are no advertising or tracking cookies.'],
  ['Your choices', 'Write to the cook or to us to see, correct or delete your data. We may have to keep payment and tax records for as long as the law says.']]);
