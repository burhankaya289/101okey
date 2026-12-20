-- Prevent recursive RLS evaluation on game_tables membership checks.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_game_table_member(p_table_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_tables gt
    where gt.id = p_table_id
      and (
        gt.host_uid = p_user_id
        or exists (
          select 1 from jsonb_array_elements(gt.seats) s
          where s->>'uid' = p_user_id::text
        )
      )
  );
$$;
revoke all on function private.is_game_table_member(uuid, uuid) from public, anon;
grant execute on function private.is_game_table_member(uuid, uuid) to authenticated;

drop policy if exists "authenticated reads public tables" on public.game_tables;
create policy "authenticated reads public tables" on public.game_tables
for select to authenticated
using (is_public = true or (select private.is_game_table_member(id, (select auth.uid()))));

drop policy if exists "player reads own hand" on public.game_hands;
create policy "player reads own hand" on public.game_hands
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "profile owner inserts" on public.profiles;
create policy "profile owner inserts" on public.profiles
for insert to authenticated with check (id = (select auth.uid()));

drop policy if exists "profile owner updates" on public.profiles;
create policy "profile owner updates" on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists "wallet owner reads" on public.wallets;
create policy "wallet owner reads" on public.wallets
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "ledger owner reads" on public.wallet_ledger;
create policy "ledger owner reads" on public.wallet_ledger
for select to authenticated using (user_id = (select auth.uid()));

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
