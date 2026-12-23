# Putting Ladle online

The code is done. These steps need your accounts, so only you can do them. Do them in this order. Payments, texts and AI can each wait: the app hides whatever is not set up.

## 1. Database and sign-in (Supabase)

1. Make a project at supabase.com. Pick the East US region.
2. On your computer, inside this folder:

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link
   ```

   ```bash
   npx supabase db push
   ```

   That builds every table, privacy rule and photo folder. Do not run `supabase config push`: the file in this folder is set up for testing.
3. In the dashboard, under Authentication:
   - **URL Configuration**: set Site URL to `https://yourdomain.com`.
   - **Email Templates**: paste `supabase/templates/code.html` into both "Magic link" and "Confirm signup". Subject: `Your Ladle sign-in code`.
   - **Sign In / Providers, Email**: code length 6, expiry 600 seconds, confirm email on.
   - **SMTP Settings**: turn on custom SMTP and use Resend's details (step 3 below). Without this only you can receive codes.
   - **Rate Limits**: everyone signs in through your server, so raise sign-ins and token verifications to 300 and emails to at least 100 an hour. Keep 60 seconds between emails to one person. The app has its own limits for each visitor and each email address.

## 2. The site (Vercel)

1. Import this repository at vercel.com. Choose US East for functions, near the database.
2. Add the settings listed in `.env.example`, except `MAILPIT_URL`. `DATABASE_URL` is Supabase's **Transaction pooler** address, port 6543. Mark every key as Sensitive.
3. Under Domains add `yourdomain.com` **and** `*.yourdomain.com`. The second one gives each chef an address such as `nia.yourdomain.com`; Vercel asks you to use its nameservers for it. Set `SITE_HOST=yourdomain.com` and deploy again.
4. Use Vercel's Pro plan. The free plan is for non-commercial use and refuses the timed job, which runs every ten minutes.
5. In Supabase, under Database, Settings, turn on **Enforce SSL**. The app always asks for an encrypted connection.

A chef's own domain: add it in Vercel, point it as Vercel says, then enter it at `/owner` under that chef. Their page shows there. Booking and signing in happen on the chef's address under your domain, so a sign-in is never stored on a domain you do not control.

## 3. Email (Resend)

Add and verify your domain, make an API key, and set `RESEND_API_KEY` and `EMAIL_FROM`.

## 3b. Beta label and help

- Set `BETA=on` to show a Beta label and a note on the help and terms pages. Clear it when the beta ends.
- Set `SUPPORT_EMAIL` to an address made for this, such as `help@yourdomain.com`. Everyone can see it. Make sure mail to it reaches you.
- Reports from people and anything that breaks are emailed to every `OWNER_EMAILS` address and listed at `/owner`. Each kind of error is emailed once a day, ten at most.
- Point a free uptime monitor at `https://yourdomain.com/api/health`. It answers `ok`, or an error when the site or its database is down. This also covers a day when email itself is broken.

For a beta without card payments, skip step 4. Clients then pay their cook directly, the way each cook sets under Profile, Getting paid.

## 4. Payments (Stripe)

1. Turn on Connect. Choose the setup where connected accounts are paid directly, use the full Stripe dashboard, pay their own fees and carry their own losses.
2. Set `STRIPE_SECRET_KEY`. Start with the test key.
3. Add a webhook to `https://yourdomain.com/api/stripe/webhook` that listens to **connected accounts**, with these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `account.updated`, `charge.refunded`, `refund.failed`, `charge.dispute.created`, `account.application.deauthorized`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Each chef opens Profile, Getting paid, Connect Stripe.
5. Pay a test deposit with card 4242 4242 4242 4242, cancel it, and see the refund in Stripe. Then switch to live keys.

## 5. Texts (Twilio, optional)

Make a Messaging Service, register the brand and campaign (US carriers require it and approval takes days), and set the three `TWILIO_` values. Set its incoming message address to `https://yourdomain.com/api/twilio/inbound` so STOP works in the app too. Only US numbers get texts, and only after the person types in a code sent to that number.

## 6. Menu drafts (Claude, optional)

Make a key at platform.claude.com, set a monthly spend limit there, and set `ANTHROPIC_API_KEY`. Each chef gets `AI_DAILY_LIMIT` requests a day. The default model keeps requests for 30 days, so your organization's data retention must allow that. If Claude declines a request for safety reasons, the app lets Anthropic answer with another Claude model.

## 7. Before the first real client

- Have a Georgia attorney read the agreement (`src/core/words.js`), terms and privacy pages (`src/ui/account.js`).
- Check with a CPA how sales tax applies to your services. The rates in the app run through March 31, 2027. The owner page asks for each new quarter; quotes for later dates wait until then.
- Sign in with an `OWNER_EMAILS` address and open `/owner` to approve cooks. A kitchen is not public until you do.
- The rules at `/start` and the home kitchen notice come from Georgia's pages as they were in December 2026. Read them again before you open, and once a year.
- Turn on daily backups in Supabase, and try restoring one.

## If something goes wrong

- Look at `/owner` first. Vercel, Logs has the full errors. Alerts that did not send are in the `outbox` table with the reason.
- The timed job runs every ten minutes to retry refunds and alerts. Reminders go out between 9 am and 6 pm Atlanta time.
