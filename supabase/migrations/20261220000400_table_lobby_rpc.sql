-- Atomic table creation/joining. Every seat pays 100 virtual coins.
create or replace function public.create_game_table(
  p_name text,
  p_settings jsonb,
  p_is_public boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  player_id uuid := auth.uid();
  player_name text;
  table_id uuid := gen_random_uuid();
  room_code text;
  current_balance bigint;
begin
  if player_id is null then raise exception 'UNAUTHENTICATED' using errcode = '28000'; end if;
  player_name := left(coalesce(nullif(trim(p_name), ''), 'Misafir'), 16);

  insert into public.wallets(user_id, balance) values (player_id, 1000)
  on conflict (user_id) do nothing;
  select balance into current_balance from public.wallets where user_id = player_id for update;
  if current_balance < 100 then raise exception 'INSUFFICIENT_COINS' using errcode = 'P0001'; end if;

  loop
    room_code := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from public.game_tables where code = room_code and status <> 'finished');
  end loop;

  update public.wallets set balance = balance - 100, updated_at = now() where user_id = player_id;
  insert into public.game_tables(
    id, code, is_public, status, host_uid, settings, seats, seat_count, coin_pool
  ) values (
    table_id, room_code, coalesce(p_is_public, true), 'waiting', player_id,
    coalesce(p_settings, '{}'::jsonb),
    jsonb_build_array(jsonb_build_object('uid', player_id::text, 'name', player_name)),
    1, 100
  );

  insert into public.wallet_ledger(user_id, table_id, amount, reason)
  values (player_id, table_id, -100, 'table_entry');

  insert into public.profiles(id, display_name) values (player_id, player_name)
  on conflict (id) do update set display_name = excluded.display_name;

  return jsonb_build_object('tableId', table_id, 'code', room_code);
end;
$$;

create or replace function public.join_game_table(p_code text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  player_id uuid := auth.uid();
  player_name text := left(coalesce(nullif(trim(p_name), ''), 'Misafir'), 16);
  target public.game_tables%rowtype;
  updated_seats jsonb;
  current_balance bigint;
begin
  if player_id is null then raise exception 'UNAUTHENTICATED' using errcode = '28000'; end if;

  select * into target from public.game_tables
  where code = upper(trim(p_code)) and status = 'waiting'
  for update;
  if not found then raise exception 'TABLE_NOT_FOUND' using errcode = 'P0001'; end if;

  if exists (select 1 from jsonb_array_elements(target.seats) s where s->>'uid' = player_id::text) then
    return jsonb_build_object('tableId', target.id);
  end if;
  if target.seat_count >= 4 then raise exception 'TABLE_FULL' using errcode = 'P0001'; end if;

  insert into public.wallets(user_id, balance) values (player_id, 1000)
  on conflict (user_id) do nothing;
  select balance into current_balance from public.wallets where user_id = player_id for update;
  if current_balance < 100 then raise exception 'INSUFFICIENT_COINS' using errcode = 'P0001'; end if;

  update public.wallets set balance = balance - 100, updated_at = now() where user_id = player_id;
  insert into public.wallet_ledger(user_id, table_id, amount, reason)
  values (player_id, target.id, -100, 'table_entry');

  updated_seats := target.seats || jsonb_build_array(jsonb_build_object('uid', player_id::text, 'name', player_name));
  update public.game_tables
  set seats = updated_seats, seat_count = target.seat_count + 1,
      coin_pool = coin_pool + 100, updated_at = now()
  where id = target.id;

  insert into public.profiles(id, display_name) values (player_id, player_name)
  on conflict (id) do update set display_name = excluded.display_name;

  return jsonb_build_object('tableId', target.id);
end;
$$;

create or replace function public.find_game_table(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  player_id uuid := auth.uid();
  player_name text := left(coalesce(nullif(trim(p_name), ''), 'Misafir'), 16);
  target_id uuid;
  target_code text;
begin
  if player_id is null then raise exception 'UNAUTHENTICATED' using errcode = '28000'; end if;

  select id, code into target_id, target_code
  from public.game_tables
  where is_public = true and status = 'waiting' and seat_count < 4
  order by created_at
  for update skip locked
  limit 1;

  if target_id is not null then
    return public.join_game_table(target_code, player_name);
  end if;

  return public.create_game_table(player_name, '{}'::jsonb, true);
end;
$$;

revoke all on function public.create_game_table(text, jsonb, boolean) from public, anon;
revoke all on function public.join_game_table(text, text) from public, anon;
revoke all on function public.find_game_table(text) from public, anon;
grant execute on function public.create_game_table(text, jsonb, boolean) to authenticated;
grant execute on function public.join_game_table(text, text) to authenticated;
grant execute on function public.find_game_table(text) to authenticated;
