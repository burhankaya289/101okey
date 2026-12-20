-- Create a profile and starter virtual-coin wallet for every new guest/account.
-- Wallets are server-managed; clients only receive SELECT access to their own row.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_name text;
begin
  requested_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if requested_name is null then
    requested_name := 'Misafir-' || upper(substr(replace(new.id::text, '-', ''), 1, 4));
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, left(requested_name, 16))
  on conflict (id) do nothing;

  insert into public.wallets (user_id, balance)
  values (new.id, 1000)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Keep profile timestamps current without allowing clients to alter wallet balances.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

drop trigger if exists wallets_set_updated_at on public.wallets;
create trigger wallets_set_updated_at
  before update on public.wallets
  for each row execute procedure public.set_updated_at();

drop trigger if exists game_tables_set_updated_at on public.game_tables;
create trigger game_tables_set_updated_at
  before update on public.game_tables
  for each row execute procedure public.set_updated_at();

-- Explicitly deny anonymous access to game data.
revoke all on public.profiles, public.wallets, public.game_tables, public.game_hands, public.wallet_ledger from anon;
