-- Configurable independent table options and per-table entry fees.
create or replace function public.create_game_table(p_name text, p_settings jsonb, p_is_public boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare player_id uuid:=auth.uid(); player_name text; table_id uuid:=gen_random_uuid(); room_code text; current_balance bigint; entry_fee bigint; normalized_settings jsonb;
begin
 if player_id is null then raise exception 'UNAUTHENTICATED' using errcode='28000'; end if;
 player_name:=left(coalesce(nullif(trim(p_name),''),'Misafir'),16);
 entry_fee:=greatest(10,least(100000,coalesce(nullif(p_settings->>'tableFee','')::bigint,100)));
 normalized_settings:=jsonb_set(coalesce(p_settings,'{}'::jsonb),'{tableFee}',to_jsonb(entry_fee),true);
 insert into public.wallets(user_id,balance) values(player_id,1000) on conflict(user_id) do nothing;
 select balance into current_balance from public.wallets where user_id=player_id for update;
 if current_balance<entry_fee then raise exception 'INSUFFICIENT_COINS' using errcode='P0001'; end if;
 loop
  room_code:=(select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',1+floor(random()*32)::int,1),'') from generate_series(1,6));
  exit when not exists(select 1 from public.game_tables where code=room_code and status<>'finished');
 end loop;
 update public.wallets set balance=balance-entry_fee,updated_at=now() where user_id=player_id;
 insert into public.game_tables(id,code,is_public,status,host_uid,settings,seats,seat_count,coin_pool)
 values(table_id,room_code,coalesce(p_is_public,true),'waiting',player_id,normalized_settings,jsonb_build_array(jsonb_build_object('uid',player_id::text,'name',player_name)),1,entry_fee);
 insert into public.wallet_ledger(user_id,table_id,amount,reason) values(player_id,table_id,-entry_fee,'table_entry');
 insert into public.profiles(id,display_name) values(player_id,player_name) on conflict(id) do update set display_name=excluded.display_name;
 return jsonb_build_object('tableId',table_id,'code',room_code);
end; $$;

create or replace function public.join_game_table(p_code text,p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare player_id uuid:=auth.uid(); player_name text:=left(coalesce(nullif(trim(p_name),''),'Misafir'),16); target public.game_tables%rowtype; updated_seats jsonb; current_balance bigint; entry_fee bigint;
begin
 if player_id is null then raise exception 'UNAUTHENTICATED' using errcode='28000'; end if;
 select * into target from public.game_tables where code=upper(trim(p_code)) and status='waiting' for update;
 if not found then raise exception 'TABLE_NOT_FOUND' using errcode='P0001'; end if;
 if exists(select 1 from jsonb_array_elements(target.seats) s where s->>'uid'=player_id::text) then return jsonb_build_object('tableId',target.id); end if;
 if target.seat_count>=4 then raise exception 'TABLE_FULL' using errcode='P0001'; end if;
 entry_fee:=greatest(10,least(100000,coalesce(nullif(target.settings->>'tableFee','')::bigint,100)));
 insert into public.wallets(user_id,balance) values(player_id,1000) on conflict(user_id) do nothing;
 select balance into current_balance from public.wallets where user_id=player_id for update;
 if current_balance<entry_fee then raise exception 'INSUFFICIENT_COINS' using errcode='P0001'; end if;
 update public.wallets set balance=balance-entry_fee,updated_at=now() where user_id=player_id;
 insert into public.wallet_ledger(user_id,table_id,amount,reason) values(player_id,target.id,-entry_fee,'table_entry');
 updated_seats:=target.seats||jsonb_build_array(jsonb_build_object('uid',player_id::text,'name',player_name));
 update public.game_tables set seats=updated_seats,seat_count=target.seat_count+1,coin_pool=coin_pool+entry_fee,updated_at=now() where id=target.id;
 insert into public.profiles(id,display_name) values(player_id,player_name) on conflict(id) do update set display_name=excluded.display_name;
 return jsonb_build_object('tableId',target.id);
end; $$;

create or replace function public.find_game_table(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare player_id uuid:=auth.uid(); player_name text:=left(coalesce(nullif(trim(p_name),''),'Misafir'),16); target_code text;
 quick_settings jsonb:=jsonb_build_object('mode','single','hands',5,'tableFee',100,'assisted',true,'doubling',false,'turnSeconds',30,'finishReward','finisher','k6Mode','self','rules',jsonb_build_object('k1',false,'k2',false,'k3',false,'k4',false,'k5',false,'k6',false,'k7',false,'k8',false,'k9',false,'k10',false));
begin
 if player_id is null then raise exception 'UNAUTHENTICATED' using errcode='28000'; end if;
 select code into target_code from public.game_tables where is_public=true and status='waiting' and seat_count<4 and settings=quick_settings order by created_at for update skip locked limit 1;
 if target_code is not null then return public.join_game_table(target_code,player_name); end if;
 return public.create_game_table(player_name,quick_settings,true);
end; $$;

create or replace function public.leave_game_table(p_table_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare player_id uuid:=auth.uid(); target public.game_tables%rowtype; remaining jsonb; entry_fee bigint;
begin
 if player_id is null then raise exception 'UNAUTHENTICATED' using errcode='28000'; end if;
 select * into target from public.game_tables where id=p_table_id for update;
 if not found then return jsonb_build_object('ok',true); end if;
 if target.status<>'waiting' then raise exception 'GAME_STARTED' using errcode='P0001'; end if;
 if not exists(select 1 from jsonb_array_elements(target.seats) s where s->>'uid'=player_id::text) then return jsonb_build_object('ok',true); end if;
 entry_fee:=greatest(10,least(100000,coalesce(nullif(target.settings->>'tableFee','')::bigint,100)));
 remaining:=coalesce((select jsonb_agg(s.value order by s.ordinality) from jsonb_array_elements(target.seats) with ordinality s(value,ordinality) where s.value->>'uid'<>player_id::text),'[]'::jsonb);
 update public.wallets set balance=balance+entry_fee,updated_at=now() where user_id=player_id;
 insert into public.wallet_ledger(user_id,table_id,amount,reason) values(player_id,p_table_id,entry_fee,'table_refund');
 if jsonb_array_length(remaining)=0 then delete from public.game_tables where id=p_table_id;
 else update public.game_tables set seats=remaining,seat_count=jsonb_array_length(remaining),host_uid=(remaining->0->>'uid')::uuid,coin_pool=greatest(0,coin_pool-entry_fee),updated_at=now() where id=p_table_id;
 end if;
 return jsonb_build_object('ok',true);
end; $$;
