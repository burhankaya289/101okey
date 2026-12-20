create or replace function public.leave_game_table(p_table_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  player_id uuid := auth.uid();
  target public.game_tables%rowtype;
  remaining jsonb;
begin
  if player_id is null then raise exception 'UNAUTHENTICATED' using errcode = '28000'; end if;
  select * into target from public.game_tables where id = p_table_id for update;
  if not found then return jsonb_build_object('ok', true); end if;
  if target.status <> 'waiting' then raise exception 'GAME_STARTED' using errcode = 'P0001'; end if;
  if not exists (select 1 from jsonb_array_elements(target.seats) s where s->>'uid' = player_id::text) then
    return jsonb_build_object('ok', true);
  end if;

  remaining := coalesce((
    select jsonb_agg(s.value order by s.ordinality)
    from jsonb_array_elements(target.seats) with ordinality s(value, ordinality)
    where s.value->>'uid' <> player_id::text
  ), '[]'::jsonb);

  update public.wallets
  set balance = balance + 100, updated_at = now()
  where user_id = player_id;
  insert into public.wallet_ledger(user_id, table_id, amount, reason)
  values (player_id, p_table_id, 100, 'table_refund');

  if jsonb_array_length(remaining) = 0 then
    delete from public.game_tables where id = p_table_id;
  else
    update public.game_tables
    set seats = remaining,
        seat_count = jsonb_array_length(remaining),
        host_uid = (remaining->0->>'uid')::uuid,
        coin_pool = greatest(0, coin_pool - 100),
        updated_at = now()
    where id = p_table_id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.leave_game_table(uuid) from public, anon;
grant execute on function public.leave_game_table(uuid) to authenticated;
