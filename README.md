# Trip Wallet

Shared trip expense tracker (PWA). React + Vite + Tailwind, Supabase for database, receipt storage and sync.

## Set up (about 10 minutes)
1. Create a free project at supabase.com.
2. Dashboard > SQL Editor > paste `supabase/schema.sql` > Run.
3. Dashboard > Project Settings > API: copy the Project URL and the `anon` public key.
4. `cp .env.example .env` and fill in both values.
5. `npm install && npm run dev` to try it locally. `npm test` runs the balance tests.

## Deploy (free)
Push to GitHub, import the repo in Vercel (or Cloudflare Pages), add the two env vars
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, deploy. Build command `npm run build`, output `dist`.

## Use
Open the deployed URL, create a trip with everyone's names, send the trip link (Trip tab > Share link)
to the group chat. Each friend opens it, picks their name, then taps "Add to Home Screen".

## How it works
- No logins. The trip id (random UUID in the link) is sent as an `x-trip-id` header and Row Level Security only
  exposes that one trip. Anyone with the link can read and edit it.
- Money is stored as integer cents in the trip's main currency. Foreign expenses keep the original amount and the rate you typed.
- `src/lib/balance.js` holds all the maths (tested). The pool is treated as its own account so everything sums to zero;
  leftover pool cash shows up as "Pool pays X".
- Live sync: each save pings a Supabase broadcast channel, other phones refetch. Also refetches on app focus and every 30 seconds.
