-- Run once in Supabase > SQL Editor > New query > Run
alter table public.expenses add column if not exists rate numeric check (rate > 0);
alter table public.pool_contributions add column if not exists rate numeric check (rate > 0);
