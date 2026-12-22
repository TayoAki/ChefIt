# Finish the Ladle app

Written December 22, 2026. Prices and rules were checked that week. Check them again before you pay for anything.

## Where it stands

The screens are built and the booking flow works from start to finish: request, quote, approval, deposit, groceries, dinner, receipts, profit and review.

It is still a prototype. One account owns all the data, and "client" and "chef" are two views of that same account. No real client should use it until stages 1 to 7 are done.

**What is in this zip**

- `app/index.html`: the app. Unzip first, then double-click it. This copy uses sample data and does not save changes. Photo uploads and AI menus only run in your live copy on Claude.
- `app/img/`: the food pictures. They are illustrations, not photos of real dishes.
- `source/`: the code to build from. Edit `top.html` (styles and page shell) or `app.js` (everything else), then run `python3 build.py`.

---

## Decide these first

The rest of the plan depends on these answers. My suggestion comes after each one.

- [ ] **Name and web address.** I have not checked whether "Ladle" is free to use as a business name or a web address. Do a trademark and domain search before you print anything.
- [ ] **One chef or a marketplace at launch?** Start with one real chef and their own site. Turn the marketplace page on once there are enough chefs to browse. The app already has both.
- [ ] **How does Ladle make money?** A flat monthly fee for each chef is simplest. Taking a cut of each booking also works, but it raises the sales tax question in stage 7.
- [ ] **Who is the client paying?** The chef, straight into the chef's own Stripe account. Refunds and card disputes then come out of the chef's balance, not yours.
- [ ] **Is there an LLC or tax ID?** It changes how you register for text messages (stage 6).

---

## Stage 1: Approve the screens and open the accounts

**You**

- [ ] In your live app, switch to the chef side, tap your initials, then **Test this app** and **Run the test**. As of December 22 this had not been run, so AI menus and photo uploads are not yet proven on your account.
- [ ] Go through a booking as a client and as a chef. List anything you want changed.
- [ ] Open the accounts in the cost table below. Keep every password and secret key in a password manager. Never paste one into a chat.

| Account | What it does | Cost |
|---|---|---|
| Vercel Pro | Runs the website | $20 a month, one builder included |
| Supabase Pro | Database, logins, photo storage | From $25 a month |
| Stripe | Apple Pay, Google Pay, cards, bank transfer | Cards 2.9% + 30¢. Bank transfer 0.8%, up to $5 |
| Twilio | Text alerts | About $20 to register, about $2 a month, plus each text |
| Resend | Email alerts and sign-in emails | Free up to 3,000 a month and 100 a day, then $20 a month |
| Claude API | AI menu drafts | Pay for what you use |
| Web address | Your name online | Yearly. Vercel Pro includes a free first year on some endings, such as .app and .co, but not .com |

Fixed cost is about $45 to $50 a month before usage and card fees.

**Done when:** you have approved the screens and every account is open in your name.

---

## Stage 2: Move the screens to Astro

One Astro project on Vercel serves every chef. The web address decides whose page shows.

| Address | What it shows |
|---|---|
| `yourname.com` | Marketplace: all chefs and menus |
| `nia.yourname.com` | One chef's own site |
| `chefsowndomain.com` | The same site on the chef's own address |
| `yourname.com/kitchen` | The chef's private side |

**Build**

- [ ] Create the Astro project with the `@astrojs/vercel` adapter and server-rendered pages.
- [ ] Read the web address on each request, look up the chef, and show their name, cover photo, menus and colors.
- [ ] Turn the screens in `app.js` into pages. Keep the design: colors, type and spacing are at the top of `top.html`.
- [ ] Give each chef page a real title, description and share picture so it shows up well in search and in texts.
- [ ] Replace links like `#chef-nia` with real addresses like `/book` and `/bookings/123`.
- [ ] Keep the quality already there: 320-pixel phones, dark mode, keyboard use and screen reader labels.

**You**

- [ ] Point your web address at Vercel. Chef subdomains need either Vercel's nameservers or permission for Vercel to handle the security certificate.

**Done when:** two test chefs each have their own address showing only their own menus.

---

## Stage 3: Database, logins and privacy

This matters most. The app holds home addresses, phone numbers and allergies.

**Build**

- [ ] Create the tables below in Supabase.
- [ ] Chefs sign in with email and a password or an emailed link. Clients sign in with an emailed link or code, so they have no password to remember.
- [ ] Turn on row-level security for every table, so the database itself refuses to show the wrong person's data.
- [ ] Connect Resend for sign-in emails. Supabase's built-in email is only for testing: 2 messages an hour, to your own team.
- [ ] Keep receipt photos private. Menu and cover photos can be public.
- [ ] Start with an empty database. The live app only holds sample records, so there is nothing to move.

| Table | Holds | Who can see it |
|---|---|---|
| `chefs` | Profile, prices, days off, refund cut-off | Public parts: everyone. The rest: that chef |
| `menus` | Name, price, description, dishes, photo | Everyone |
| `recipes` | Ingredients, costs, steps | That chef only |
| `bookings` | Client, date, guests, address, allergies, status, quote, signed terms | That chef and that client |
| `booking_private` | Miles, hours, helper pay, unsent quote changes, label checks | That chef only |
| `payments` | Deposits, balances, tips, refunds | That chef and that client. Only the server writes it |
| `receipts` | Store, total, photo, split across jobs | That chef only |
| `messages` | Chat for one booking | That chef and that client |
| `reviews` | Stars and text, one per finished booking | Everyone |
| `tax_rates` | Rate by area and date | Everyone. Only you change it |

The prototype keeps `bookings` and `booking_private` in one record called `jobs`. Split them, or clients could see a chef's costs and unsent changes.

**Done when:** a test client signs in and cannot open another client's booking or any chef's costs, even by typing the address directly.

---

## Stage 4: Move the rules to the server

Right now the browser does the maths and changes the booking status. On a real site anyone could tamper with that.

**Build**

- [ ] Calculate price, tax, deposit and refund on the server. The formulas are in `app.js` under `maths`, in `calc`, `cutoff`, `owedBack` and `profit`.
- [ ] Store money as whole cents.
- [ ] Use Atlanta time for every date and cut-off. The prototype uses the time on the person's phone.
- [ ] Only allow these steps: `new` → `quoted` → `approved` → `booked` → `done`. The side steps are `changes`, `declined` and `cancelled`.
- [ ] Block double bookings in the database, so two clients cannot take the same date at the same moment.
- [ ] When a client signs, save the exact terms, total, deposit, name and time, and email them a copy. Later edits must not change a signed copy.
- [ ] Keep the current safety rules: no quote goes out with a known allergy clash, or for a date without a confirmed tax rate.
- [ ] Write automatic tests for the maths, using the sample bookings as the expected answers.

**Done when:** changing a price in the browser has no effect on what the client is charged.

---

## Stage 5: Payments

**Build**

- [ ] Use Stripe Connect. Each chef connects their own Stripe account from their profile.
- [ ] Use direct charges, so the money lands in the chef's balance.
- [ ] Send clients to Stripe's hosted checkout page. Apple Pay works there with no extra setup.
- [ ] Mark a booking paid only when Stripe confirms it, never because someone tapped "I sent it".
- [ ] Refund through Stripe, using the amount the refund rule worked out.
- [ ] Charge the balance on its due date if the client agreed to that, or send a payment link that day.
- [ ] Take tips after the event.
- [ ] Keep Zelle, Cash App, cash and check as "chef confirms it arrived".

**You**

- [ ] Finish Stripe's identity check, then test a real $1 payment and refund.

**Cost note:** if Stripe sets and collects the fees, there is no Connect fee for you. If you set your own processing prices, it is $2 a month per active chef, plus 0.25% + 25¢ on each payout.

**Done when:** a client pays a deposit with Apple Pay, the booking turns to Booked by itself, and a refund goes back to the same card.

---

## Stage 6: Text and email alerts

Today the app can only copy a message for the chef to paste.

**You**

- [ ] Register for business texting with Twilio early, because approval takes time and unregistered texts can be blocked. With a tax ID, register as Low-Volume Standard. Without one, use Sole Proprietor.

**Build**

- [ ] Ask clients for permission to text them, and honor STOP.
- [ ] Text the chef about a new request, a signed quote, a payment or a new message.
- [ ] Text the client when a quote is ready, the deposit is due, the balance is due, and the chef is on the way.
- [ ] Email the client the signed agreement, payment receipts and the review request.
- [ ] Run a daily job for due dates and for tax rates about to run out.

**Done when:** a full booking reaches both people by text without either one opening the app.

---

## Stage 7: Legal, tax and safety

I am not a lawyer or an accountant. Take these to people who are.

**You**

- [ ] **Lawyer:** review the client agreement, including the deposit rule and the rule I added that a chef who cancels refunds everything. Ask for terms of service and a privacy policy too.
- [ ] **CPA:** ask how Georgia sales tax applies to private chef bookings, and whether Ladle itself must collect it. Georgia makes marketplaces collect sales tax once combined taxable sales reach $100,000 in the current or previous calendar year.
- [ ] **County health department:** confirm the permit rules for each chef. The app's permit check is only a guide.
- [ ] **Insurance:** get general liability cover for each chef, and ask what Ladle needs.
- [ ] **Sales tax rates:** the built-in rates are confirmed through March 31, 2027. Update them each quarter from the [Georgia rate chart](https://dor.georgia.gov/documents/sales-tax-rate-chart). On the real site, do it once for all chefs.

**Allergies:** the app matches ingredient names and asks the chef to read labels. It can miss things. Keep the warning that the chef must check every package.

**Done when:** a lawyer has approved the agreement and a CPA has answered the tax question in writing.

---

## Stage 8: AI menus and photos

**Build**

- [ ] Call the Claude API from the server, so the key never reaches the browser. The prompt is `askMenu` in `app.js`, and `readMenu` checks the answer.
- [ ] Set a daily limit for each chef to control cost.
- [ ] Run the allergy check on every AI dish before the chef can use it.
- [ ] Store photos in Supabase. Keep the shrinking step (`shrink`), so uploads stay fast on a phone.

**You**

- [ ] Replace the illustrated dishes with real photos. Clients should see the food they will get.

**Done when:** a chef drafts a menu, adds a real photo and sees both on their public page.

---

## Stage 9: Test and launch

- [ ] Remove the sample chefs, clients and bookings, plus the "Switch to chef" and "Test this app" buttons.
- [ ] Run a full booking on an iPhone and an Android phone, with a real card.
- [ ] Try to break it: a wrong date, a card that fails, two people booking one date, no signal, a cancel on the last day.
- [ ] Turn on error alerts, database backups and a spending limit on Vercel.
- [ ] Do one or two real dinners with friendly clients before you advertise.

**Done when:** a real client has booked, paid, eaten and left a review with no help from you.

---

## Can wait until after launch

- Skipping or moving one week of a repeat meal prep booking
- Google or Apple calendar sync
- A phone app in the App Store
- Gift cards, promo codes and referrals
- Bookkeeping export to QuickBooks

---

## For whoever builds it

**Code map for `source/app.js`**

| Section | What is there |
|---|---|
| `facts` | Allergen word lists, tax rates, statuses, run sheet steps |
| `saving` | `put`, `patch`, `del`. Every save goes through `write()`, so this is the one place to swap in the new database |
| `maths` | Quotes, deposits, refunds, profit per meal |
| `allergies, permit, schedule` | Clash check, permit guide, day plan |
| `client screens`, `chef screens` | One function per screen, such as `V.chef`, `V.booking`, `V.job` |
| `actions` | Every button (`A`) and form (`SUB`) |
| `start` | Connects to Claude's built-in database, photo storage and AI. Replace this part |

**Swap these**

| In the prototype | On the real site |
|---|---|
| `claude.use('db')` | Supabase database |
| `claude.use('assets')` and `/_blob/` addresses | Supabase Storage |
| `claude.use('sample')` | Claude API, called from the server |
| `claude.use('user')` | Supabase Auth |
| `window.LADLE_SAMPLE` | Remove it |

**To start building, give Claude this zip and say:**

> Read FINISH-THE-APP.md. Do stage 2, then stage 3. Keep the design exactly as it is in app/index.html. Show me each stage working before you start the next one.

---

## Sources

- Vercel: [Pro plan](https://vercel.com/docs/plans/pro-plan), [domains per project](https://vercel.com/docs/platforms/multi-tenant-platforms/reference), [subdomain setup](https://vercel.com/docs/platforms/multi-tenant-platforms/quickstart)
- Astro: [Vercel adapter](https://docs.astro.build/en/guides/integrations-guide/vercel)
- Supabase: [pricing](https://supabase.com/pricing), [email limits](https://supabase.com/docs/guides/auth/auth-smtp)
- Stripe: [fees](https://stripe.com/pricing), [Connect fees](https://stripe.com/connect/pricing), [charge types](https://docs.stripe.com/connect/charges), [Apple Pay](https://docs.stripe.com/apple-pay?platform=web)
- Twilio: [registration fees](https://support.twilio.com/hc/en-us/articles/1260803965530)
- Resend: [pricing](https://resend.com/pricing)
- Georgia: [marketplace sales tax](https://dor.georgia.gov/marketplace-facilitators), [rate charts](https://dor.georgia.gov/documents/sales-tax-rate-chart), [food service rules](https://dph.georgia.gov/environmental-health/food-service)
