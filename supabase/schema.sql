-- Trip Wallet schema. Paste into Supabase Dashboard > SQL Editor > Run.
-- Access model: no logins. The client sends the trip id in an `x-trip-id` request
-- header and Row Level Security only lets that request see rows of that trip.
-- Anyone who holds the (unguessable UUID) trip link can read/write that trip only.

create extension if not exists pgcrypto;

create or replace function public.req_trip() returns uuid
language sql stable as $$
  select nullif(current_setting('request.headers', true)::json ->> 'x-trip-id', '')::uuid
$$;

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  base_currency text not null default 'MYR',
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null,
  amount_cents bigint not null check (amount_cents > 0),   -- in the expense's own currency
  currency text not null,
  rate numeric check (rate > 0),                         -- optional: 1 base currency = rate units of this currency
  fx_rate numeric not null default 1 check (fx_rate > 0),  -- 1 unit of currency = fx_rate base units
  base_cents bigint not null check (base_cents > 0),       -- amount converted to base currency
  paid_by uuid references public.members(id) on delete restrict, -- NULL = paid from the pool
  category text not null default 'other',
  spent_on date not null default current_date,
  note text,
  receipt_path text,
  created_by uuid references public.members(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.expense_splits (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete restrict,
  share_cents bigint not null check (share_cents >= 0),    -- in base currency
  primary key (expense_id, member_id)
);

create table if not exists public.pool_contributions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  contributed_on date not null default current_date,
  currency text,
  rate numeric check (rate > 0),                         -- optional: 1 base currency = rate units of this currency
  note text,
  created_at timestamptz not null default now()
);

-- from_member / to_member NULL means the pool (kitty cash).
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_member uuid references public.members(id) on delete restrict,
  to_member uuid references public.members(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  settled_on date not null default current_date,
  currency text,
  created_at timestamptz not null default now(),
  check (from_member is distinct from to_member)
);

create index if not exists members_trip_idx on public.members(trip_id);
create index if not exists expenses_trip_idx on public.expenses(trip_id, spent_on desc);
create index if not exists splits_trip_idx on public.expense_splits(trip_id);
create index if not exists contrib_trip_idx on public.pool_contributions(trip_id);
create index if not exists settle_trip_idx on public.settlements(trip_id);

-- Row Level Security: every request only sees the trip named in its x-trip-id header.
alter table public.trips enable row level security;
alter table public.members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.pool_contributions enable row level security;
alter table public.settlements enable row level security;

drop policy if exists trip_access on public.trips;
create policy trip_access on public.trips for all to anon
  using (id = public.req_trip()) with check (id = public.req_trip());

do $$
declare t text;
begin
  foreach t in array array['members','expenses','expense_splits','pool_contributions','settlements']
  loop
    execute format('drop policy if exists trip_access on public.%I', t);
    execute format(
      'create policy trip_access on public.%I for all to anon using (trip_id = public.req_trip()) with check (trip_id = public.req_trip())', t);
  end loop;
end $$;

grant usage on schema public to anon;
grant select, insert, update, delete on all tables in schema public to anon;

-- Receipt photos. Public bucket; files live under <trip_id>/<random>.jpg so URLs are unguessable.
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', true)
on conflict (id) do nothing;

drop policy if exists receipts_read on storage.objects;
drop policy if exists receipts_insert on storage.objects;
drop policy if exists receipts_delete on storage.objects;
create policy receipts_read on storage.objects for select to anon using (bucket_id = 'receipts');
create policy receipts_insert on storage.objects for insert to anon
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = public.req_trip()::text);
create policy receipts_delete on storage.objects for delete to anon
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = public.req_trip()::text);
