-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- One row per user with the whole portfolio JSON ({ assets: [...], buyTargets: [...] }).
create table if not exists public.portfolio (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{"assets": [], "buyTargets": []}'::jsonb,
  prev_data  jsonb,
  updated_at timestamptz not null default now()
);

alter table public.portfolio enable row level security;

-- Each signed-in user can see and change only their own row.
grant select, insert, update on public.portfolio to authenticated;
drop policy if exists "own portfolio: select" on public.portfolio;
drop policy if exists "own portfolio: insert" on public.portfolio;
drop policy if exists "own portfolio: update" on public.portfolio;
create policy "own portfolio: select" on public.portfolio for select to authenticated using ((select auth.uid()) = user_id);
create policy "own portfolio: insert" on public.portfolio for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own portfolio: update" on public.portfolio for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Keeps the previous version on every write, like data/assets.json.bak does locally.
create or replace function public.portfolio_keep_previous() returns trigger language plpgsql set search_path = '' as $$
begin
  new.prev_data := old.data;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists portfolio_keep_previous on public.portfolio;
create trigger portfolio_keep_previous before update on public.portfolio
  for each row execute function public.portfolio_keep_previous();
