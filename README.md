# Ladle

Private chef bookings for Atlanta. Clients browse menus, ask for a date, approve a quote and pay. Chefs get requests, quotes with real profit, allergy checks, grocery lists, run sheets and receipts. Each chef has their own address.

To put it online, follow [SETUP.md](SETUP.md).

## Run it on your computer

You need Node 22 or newer and Docker.

```bash
npm install
```

```bash
npm run db
```

Copy `.env.example` to `.env` and fill in the two Supabase keys that command printed. Then:

```bash
npm run seed
```

```bash
npm run dev
```

Open http://localhost:4321, or http://nia.localhost:4321 for one chef's own site. Sign in as `nia@example.com` (chef), `dana@example.com` (client) or your `OWNER_EMAILS` address. Codes arrive at http://127.0.0.1:54324.

## Tests

`npm test` checks types, the money and allergy maths. `npm run test:all` also builds the app and drives it, with stand-ins for Stripe, Claude and Twilio. It needs the local database, the sample data and Playwright.

## Where things are

| Folder | What |
| --- | --- |
| `supabase/migrations` | Tables and privacy rules. Browsers can read what is theirs and write nothing. |
| `src/server/actions.ts` | Every change anyone can make, with its rules |
| `src/core` | Prices, tax, allergies and dates, shared by server and browser |
| `src/ui`, `src/client` | Screens, and the script that makes them work |
| `prototype` | The original design and plan |
