-- Supabase foundation for 101 Okey.
-- All game mutations are performed by Edge Functions using the service role.
-- Clients can only read public lobby/match views and their own wallet/hand.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Misafir' check (char_length(display_name) between 1 and 16),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance bigint not null default 1000 check (balance >= 0),
  last_daily_claim_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_tables (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  is_public boolean not null default true,
  status text not null default 'waiting' check (status in ('waiting','playing','finished')),
  host_uid uuid not null references auth.users(id),
  settings jsonb not null default '{}'::jsonb,
  seats jsonb not null default '[]'::jsonb,
  seat_count smallint not null default 1 check (seat_count between 1 and 4),
  coin_pool bigint not null default 0 check (coin_pool >= 0),
  view_json jsonb,
  payout_processed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists game_tables_lobby_idx
  on public.game_tables (is_public, status, created_at desc);
create index if not exists game_tables_code_status_idx
  on public.game_tables (code, status);

-- Private server state and hands are never readable directly by browser clients.
create table if not exists public.game_private_state (
  table_id uuid primary key references public.game_tables(id) on delete cascade,
  state_json jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.game_hands (
  table_id uuid not null references public.game_tables(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  hand_json jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (table_id, user_id)
);

create table if not exists public.wallet_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  table_id uuid references public.game_tables(id) on delete set null,
  amount bigint not null,
  reason text not null check (reason in ('daily_bonus','table_entry','table_refund','table_reward','admin_adjustment')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.game_tables enable row level security;
alter table public.game_private_state enable row level security;
alter table public.game_hands enable row level security;
alter table public.wallet_ledger enable row level security;

-- Profiles are visible to signed-in users for player names; users edit only themselves.
create policy "profiles readable by authenticated" on public.profiles
  for select to authenticated using (true);
create policy "profile owner inserts" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "profile owner updates" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Wallet values and ledger are read-only to their owner. Writes stay server-side.
create policy "wallet owner reads" on public.wallets
  for select to authenticated using (auth.uid() = user_id);
create policy "ledger owner reads" on public.wallet_ledger
  for select to authenticated using (auth.uid() = user_id);

-- Lobby and public table state can be read by signed-in users.
create policy "authenticated reads public tables" on public.game_tables
  for select to authenticated using (is_public = true or host_uid = auth.uid()
    or exists (select 1 from jsonb_array_elements(seats) s where s->>'uid' = auth.uid()::text));

-- Only seated players can read their own hand. No browser access to secret state.
create policy "player reads own hand" on public.game_hands
  for select to authenticated using (user_id = auth.uid());

-- No client insert/update/delete policies on game state, wallets, ledger or hands.
grant select on public.profiles, public.wallets, public.game_tables, public.game_hands, public.wallet_ledger to authenticated;
grant insert, update on public.profiles to authenticated;
revoke all on public.game_private_state from anon, authenticated;
revoke insert, update, delete on public.wallets, public.game_tables, public.game_hands, public.wallet_ledger from anon, authenticated;

-- Realtime is used for lobby and public game-view updates only.
do $$
begin
  alter publication supabase_realtime add table public.game_tables;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
