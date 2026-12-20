-- AI seats are not authenticated wallet owners; persist only human hands and pay only human winners.
create or replace function public.persist_match_state(
  p_table_id uuid, p_expected_updated_at timestamptz, p_state jsonb, p_view jsonb, p_hands jsonb
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare new_updated_at timestamptz := clock_timestamp(); current_pool bigint;
begin
  if coalesce((select auth.jwt()->>'role'), '') <> 'service_role' then raise exception 'SERVER_ONLY' using errcode='42501'; end if;
  update public.game_tables set status=p_state->>'status', view_json=p_view, updated_at=new_updated_at
  where id=p_table_id and updated_at=p_expected_updated_at;
  if not found then raise exception 'MATCH_VERSION_CONFLICT' using errcode='40001'; end if;
  insert into public.game_private_state(table_id,state_json,updated_at) values(p_table_id,p_state,new_updated_at)
  on conflict(table_id) do update set state_json=excluded.state_json,updated_at=excluded.updated_at;
  delete from public.game_hands where table_id=p_table_id;
  insert into public.game_hands(table_id,user_id,hand_json,updated_at)
  select p_table_id,(h->>'user_id')::uuid,h->'hand_json',new_updated_at
  from jsonb_array_elements(coalesce(p_hands,'[]'::jsonb)) h;
  select coin_pool into current_pool from public.game_tables where id=p_table_id;
  if p_state->>'status'='finished' then
    update public.game_tables set payout_processed=true where id=p_table_id and payout_processed=false;
    if found then
      with winner_ids as (
        select distinct (p_state->'seats'->(w.value::text)->>'uid')::uuid user_id
        from jsonb_array_elements(coalesce(p_state->'winner'->'seats','[]'::jsonb)) w(value)
        where p_state->'seats'->(w.value::text)->>'uid' is not null
          and coalesce((p_state->'seats'->(w.value::text)->>'isBot')::boolean,false)=false
      ), shares as (
        select user_id,(current_pool/count(*) over())+
          case when row_number() over(order by user_id)<=current_pool%count(*) over() then 1 else 0 end amount
        from winner_ids
      )
      insert into public.wallet_ledger(user_id,table_id,amount,reason)
      select user_id,p_table_id,amount,'table_reward' from shares where amount>0;
      with winner_ids as (
        select distinct (p_state->'seats'->(w.value::text)->>'uid')::uuid user_id
        from jsonb_array_elements(coalesce(p_state->'winner'->'seats','[]'::jsonb)) w(value)
        where p_state->'seats'->(w.value::text)->>'uid' is not null
          and coalesce((p_state->'seats'->(w.value::text)->>'isBot')::boolean,false)=false
      ), shares as (
        select user_id,(current_pool/count(*) over())+
          case when row_number() over(order by user_id)<=current_pool%count(*) over() then 1 else 0 end amount
        from winner_ids
      )
      insert into public.wallets(user_id,balance,updated_at)
      select user_id,amount,new_updated_at from shares
      on conflict(user_id) do update set balance=public.wallets.balance+excluded.balance,updated_at=excluded.updated_at;
    end if;
  end if;
  return new_updated_at;
end; $$;
revoke all on function public.persist_match_state(uuid,timestamptz,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.persist_match_state(uuid,timestamptz,jsonb,jsonb,jsonb) to service_role;
