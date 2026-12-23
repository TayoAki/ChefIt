# Putting Ladle online

The code is done. These steps need your accounts, so only you can do them. Do them in this order. Payments, texts and AI can each wait: the app hides whatever is not set up.

## 1. The site, database and photos (Railway)

1. Make a project at railway.com. Put the site, database and bucket in the same region, near your customers: US East for Atlanta. Railway may start in another one, so check each under Settings before there is any data.
2. Press Create and add a **PostgreSQL** database. Keep the name `Postgres`.
3. Press Create and add a **Bucket**. Name it `photos`.
4. Press Create, choose **GitHub Repo** and pick this repository. Under Settings, pick the branch to run.
5. Open the new service's **Variables**, choose Raw Editor and paste this, with your own email address:

   ```
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   AWS_ENDPOINT_URL=${{photos.ENDPOINT}}
   AWS_S3_BUCKET_NAME=${{photos.BUCKET}}
   AWS_DEFAULT_REGION=${{photos.REGION}}
   AWS_ACCESS_KEY_ID=${{photos.ACCESS_KEY_ID}}
   AWS_SECRET_ACCESS_KEY=${{photos.SECRET_ACCESS_KEY}}
   OWNER_EMAILS=you@example.com
   RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30
   BETA=on
   ```

6. Under Settings:
   - **Healthcheck path**: `/api/alive`. A new version then takes over only once it has started. Do not use `/api/health` here: it follows the database, so a short database problem would restart the site for nothing.
   - **Start command**: `node scripts/start.mjs`. With the 30 seconds above, people in the middle of something can finish while a new version takes over.
   - **Restart policy**: Always, if your plan offers it.
   - **Serverless**: leave it off, or reminders stop when nobody is visiting.
7. Under Settings, Networking, press **Generate Domain**. Deploy, and open that address.

There is nothing else to run. Each time the site starts it brings the database up to date, and it does its own timed job every ten minutes. `DATABASE_URL` must be the private address above, never the public one.

Nobody can sign in until email works, which is the next step.

## 2. Email (Resend)

Sign-in codes come by email, so this one cannot wait. At resend.com add and verify your domain and make an API key. Set `RESEND_API_KEY`, and `EMAIL_FROM` such as `Ladle <hello@yourdomain.com>`.

## 3. Your own web address

1. In Railway, under Settings, Networking, add two custom domains: `yourdomain.com` and `*.yourdomain.com`. The second one gives each cook an address such as `nia.yourdomain.com`.
2. Add the records Railway shows you where you bought the domain, including the `_acme-challenge` and `TXT` ones. The main address needs a company that supports ALIAS records or CNAME flattening.
3. On Cloudflare, set these records to **DNS only** (grey cloud). Otherwise every visitor looks like the same person, and the limits on sign-in codes would lock people out.
4. When both show as working, set `SITE_HOST=yourdomain.com`. Everyone signs in again once after this.

Railway's Hobby plan allows two of your own domains, and these are the two. Cooks who want their own domain need the Pro plan.

A cook's own domain: add it in Railway, point it as Railway says, then enter it at `/owner` under that cook. Their page shows there. Booking and signing in happen on the cook's address under your domain, so a sign-in is never stored on a domain you do not control.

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
- Open the Postgres service, Backups, and turn on daily and weekly backups. Then use **Restore into new service** on one, check it, and delete the copy. Railway does not back up buckets, so photos have no second copy.

## If something goes wrong

- If a new version does not start, read its deploy log. `Missing setting` names the variable to add. If a database update fails, that update is undone and the old version keeps running.
- Look at `/owner` first. The service's logs on Railway have the full errors. Alerts that did not send are in the `outbox` table with the reason.
- The timed job runs every ten minutes to retry refunds and alerts. Reminders go out between 9 am and 6 pm Atlanta time.
