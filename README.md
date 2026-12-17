<div align="center">

<img src="docs/screenshots/hero.png" alt="Trip Wallet" width="100%" />

# Trip Wallet

**Shared trip expenses for a group of friends. No sign-up, works on any phone.**

![React](https://img.shields.io/badge/React-19-20232a?logo=react&logoColor=61dafb)
![Vite](https://img.shields.io/badge/Vite-8-20232a?logo=vite&logoColor=ffd62e)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-20232a?logo=tailwindcss&logoColor=38bdf8)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Storage-20232a?logo=supabase&logoColor=3ecf8e)
![PWA](https://img.shields.io/badge/PWA-installable-20232a?logo=pwa&logoColor=5a0fc8)
![Tests](https://img.shields.io/badge/tests-vitest-20232a?logo=vitest&logoColor=6e9f18)

</div>

Trip Wallet is a mobile-first web app for tracking money on a group trip: who paid, who owes whom, and what is left in the shared pool. Everyone opens the same link, picks their name, and sees the same live data. Receipts are photographed and stored with each expense.

It was built for a road trip across two countries, so every currency keeps its own ledger and nothing is silently converted.

## Features

- **Every expense in one place.** Title, category, date, who paid, who it is split between (equally or by custom amounts), a note and a receipt photo.
- **Pool money ("kitty").** Put cash into a shared pool and pay for things straight from it. The pool balance is always visible on the main screen.
- **Multiple currencies, one ledger each.** Toll and fuel in MYR, food and hotels in THB. Each currency has its own pool, balances and settlements.
- **Optional exchange rates.** Record the rate you paid or exchanged at to see everything totalled back in the home currency, per person. Entries without a rate are flagged, never guessed.
- **Personal settle-up view.** Pick who you are and see only what you owe and what you will receive, with the fewest possible transfers. Mark a payment as done and it updates for everyone.
- **Receipts from camera or gallery.** Photos are compressed on the phone before upload.
- **Live sync.** Changes appear on the other phones within seconds.
- **Installable.** Add to the home screen on iOS or Android; it behaves like an app. No App Store or Play Store needed.
- **CSV export.** Take the whole trip into a spreadsheet afterwards.

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/01-expenses-thb.png" width="230" /><br /><sub><b>Expenses</b><br />pool left, totals, receipts</sub></td>
    <td align="center"><img src="docs/screenshots/03-add-expense.png" width="230" /><br /><sub><b>Add expense</b><br />pool or friend, split, optional rate</sub></td>
    <td align="center"><img src="docs/screenshots/05-settle.png" width="230" /><br /><sub><b>Settle up</b><br />your payments only</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/04-pool.png" width="230" /><br /><sub><b>Pool</b><br />contributions and average rate</sub></td>
    <td align="center"><img src="docs/screenshots/02-expenses-myr.png" width="230" /><br /><sub><b>Second currency</b><br />its own ledger</sub></td>
    <td align="center"><img src="docs/screenshots/06-trip-summary.png" width="230" /><br /><sub><b>Trip summary</b><br />whole trip in the home currency</sub></td>
  </tr>
</table>

<sub>Screenshots use demo data.</sub>

## How it works

```
Phone (React PWA)  ──►  Supabase Postgres (RLS)  ◄──  Other phones
        │                       ▲
        └──► Supabase Storage (receipts)   Realtime broadcast pings refresh
```

- **No accounts.** A trip is a random UUID. The link `…/#/t/<uuid>` is the key: anyone who has it can view and edit that trip, and nobody can list or guess other trips.
- **Row Level Security does the isolation.** The client sends the trip id in an `x-trip-id` request header, and every table policy compares its `trip_id` to a `req_trip()` SQL function that reads that header. The database, not the client code, decides what a request can see.
- **Money is integer cents.** No floating point in balances. Equal splits give leftover cents to the payer so shares always add up exactly.
- **Balances sum to zero.** The pool is treated as a pseudo account, so every balance in a currency cancels out. A greedy matcher (biggest debtor pays biggest creditor) produces the fewest transfers.
- **Per-currency ledgers.** Expenses, pool contributions and settlements all carry a currency. Balances, transfers and pool totals are computed separately for each one.
- **Rates are informational.** A rate only turns a foreign amount into a home-currency equivalent for totals. It never changes who owes what. Pool-paid expenses without their own rate use the pool's weighted average rate.
- **Live updates.** A Supabase broadcast channel pings other clients after every write; clients also refetch when the tab regains focus and on a 30 second poll.
- **Receipts.** Resized to about 1280 px JPEG in the browser, then uploaded to a Storage bucket under `<trip_id>/<uuid>.jpg`.

## Tech stack

| Area | Choice |
| --- | --- |
| UI | React 19, Tailwind CSS v4, Space Grotesk and Inter |
| Build | Vite 8, `vite-plugin-pwa` (installable, offline shell) |
| Backend | Supabase: Postgres, Row Level Security, Storage, Realtime broadcast |
| Tests | Vitest (balance, split, settlement and rate logic) |
| Hosting | Any static host (Vercel, Netlify, Cloudflare Pages) |

## Deploy your own copy

This repo is the code only. You run your own copy on your own free accounts, so nothing is shared with the author and nobody else pays for your usage. About 15 minutes, no credit card needed.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FLiew2005%2Ftrip-wallet&env=VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY&envDescription=Your%20own%20Supabase%20project%20URL%20and%20anon%20key&envLink=https%3A%2F%2Fgithub.com%2FLiew2005%2Ftrip-wallet%23deploy-your-own-copy)

**Step 1. Get the code.** Click **Use this template** (or **Fork**) at the top of this page to copy the repo into your own GitHub account.

**Step 2. Create your database.**
1. Sign up at [supabase.com](https://supabase.com) and create a new project (the free tier is enough).
2. Open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. This creates the tables, the security policies and the `receipts` storage bucket. A fresh install needs only this file.
3. Open **Project Settings → API** and note two values:
   - **Project URL**, like `https://abcdefgh.supabase.co`. Use the base URL, not the dashboard address.
   - **Publishable (anon) key**, which starts with `sb_publishable_`.

**Step 3. Deploy the app.**
1. Sign up at [vercel.com](https://vercel.com) with GitHub, then **Add New → Project** and import *your* copy of the repo.
2. Keep the detected Vite settings and add two **Environment Variables**:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | your Project URL |
   | `VITE_SUPABASE_ANON_KEY` | your publishable key |

3. Click **Deploy**. You get a link like `https://<your-project>.vercel.app`.

**Step 4. Use it.** Open your link, create a trip, share the trip link from the **Trip** tab, and add the app to your home screen. Each friend opens the link and taps their own name.

If you change the environment variables later, redeploy once so the new values are built in.

### Run it locally

**Prerequisites:** Node 20+.

```bash
git clone https://github.com/<your-username>/trip-wallet.git
cd trip-wallet
npm install
cp .env.example .env     # fill in your own two Supabase values
npm run dev
```

Your `.env` stays on your machine; it is listed in `.gitignore`.

Upgrading a database made from an older version of this repo? Run these once, in order:

| File | Adds |
| --- | --- |
| [`supabase/migration-multi-currency.sql`](supabase/migration-multi-currency.sql) | `currency` on pool contributions and settlements |
| [`supabase/migration-v3-rate.sql`](supabase/migration-v3-rate.sql) | optional `rate` on expenses and pool contributions |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (with PWA service worker) |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the unit tests |
| `npm run check:public` | Scan for keys, project URLs and `.env` files before publishing |

## Project structure

```
src/
├─ lib/
│  ├─ balance.js        pure money logic: splits, balances, transfers, rates
│  ├─ balance.test.js   unit tests for all of the above
│  ├─ api.js            Supabase reads/writes, receipt upload, live sync
│  └─ supabase.js       client with the x-trip-id header
├─ components/
│  ├─ TripView.jsx      shell, tabs, currency switcher, shared state
│  ├─ Feed.jsx          expense list, pool-left and totals
│  ├─ ExpenseForm.jsx   add/edit expense, split, rate, receipt
│  ├─ Pool.jsx          pool contributions
│  ├─ Balances.jsx      personal and group settle-up
│  ├─ TripInfo.jsx      invite link, people, trip totals, CSV export
│  └─ Home.jsx          create a trip, recent trips
└─ index.css            design tokens (dark theme)
scripts/
└─ check-public.mjs     pre-publish scan for secrets
supabase/
├─ schema.sql           tables, RLS policies, storage bucket
└─ migration-*.sql      upgrade scripts for existing databases
```

## Security notes

- The trip link is the only credential. Share it only with the people on the trip.
- The anon key in the browser is public by design; access is enforced by Row Level Security.
- Receipt images sit in a public bucket under unguessable paths. Do not rely on that for sensitive documents.
- Never commit `.env`. It is listed in `.gitignore`.

## Roadmap

- Settle a balance in the home currency at an agreed rate
- Edit rates in bulk
- Optional PIN per trip

---

<sub>Released under the [MIT License](LICENSE). Built with React, Vite and Supabase.</sub>
