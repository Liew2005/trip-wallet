-- Run once in Supabase > SQL Editor > New query > Run
alter table public.pool_contributions add column if not exists currency text;
alter table public.settlements add column if not exists currency text;
