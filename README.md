# Ladle

For anyone who sells food in Atlanta: private chefs, bakers, caterers, meal prep cooks, home food makers and cooking teachers.

Clients browse, book a date or order items, approve the price and pay. Cooks get requests, a cost calculator for items, dinners, meal prep, catering and classes (package prices, packaging, time and running costs, down to a suggested price), prices with real profit, allergy checks, grocery lists, run sheets and receipts. Each one has their own page and address.

There are five things to sell: dinner parties, meal prep, catering, cooking classes and food to order. Food to order has items with sizes and flavors, several orders a day, pickup or delivery, and days of notice. `/start` lists what Georgia asks for before someone can sell.

To put it online, follow [SETUP.md](SETUP.md).

## Run it on your computer

You need Node 22 or newer and Docker.

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run db
```

That starts a database, a mail catcher and photo storage, and builds the tables. Then:

```bash
npm run seed
```

```bash
npm run dev
```

Open http://localhost:4321, or http://nia.localhost:4321 for one chef's own site. Sign in as `nia@example.com` (private chef), `ruby@example.com` (baker), `sam@example.com` (caterer and teacher), `dana@example.com` (client) or your `OWNER_EMAILS` address. Codes arrive at http://127.0.0.1:54324.

## Tests

`npm test` checks types, the money and allergy maths. `npm run test:all` also builds the app and drives it, with stand-ins for Stripe, Claude and Twilio. It needs the local database, the sample data and Playwright.

## Where things are

| Folder | What |
| --- | --- |
| `db/migrations` | Tables and privacy rules. Each file runs once, when the site starts. |
| `src/server/signin.ts` | Sign-in codes and staying signed in |
| `src/server/actions.ts` | Every change anyone can make, with its rules |
| `src/core` | Prices, tax, allergies and dates, shared by server and browser |
| `src/ui`, `src/client` | Screens, and the script that makes them work |
| `prototype` | The original design and plan |
