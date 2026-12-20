-- Server-side wallet operations. These functions are the only client-callable
-- paths that may change virtual coin balances.
create or replace function public.get_wallet()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_wallet public.wallets%rowtype;
  today_istanbul date := (now() at time zone 'Europe/Istanbul')::date;
begin
  insert into public.wallets (user_id, balance)
  values (auth.uid(), 1000)
  on conflict (user_id) do nothing;

  select * into current_wallet
  from public.wallets
  where user_id = auth.uid();

  return jsonb_build_object(
    'balance', current_wallet.balance,
    'dailyBonus', 250,
    'dailyBonusAvailable', current_wallet.last_daily_claim_date is distinct from today_istanbul
  );
end;
$$;

create or replace function public.claim_daily_bonus()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_wallet public.wallets%rowtype;
  today_istanbul date := (now() at time zone 'Europe/Istanbul')::date;
  did_claim boolean := false;
begin
  if auth.uid() is null then
    raise exception 'UNAUTHENTICATED' using errcode = '28000';
  end if;

  insert into public.wallets (user_id, balance)
  values (auth.uid(), 1000)
  on conflict (user_id) do nothing;

  select * into current_wallet
  from public.wallets
  where user_id = auth.uid()
  for update;

  if current_wallet.last_daily_claim_date is distinct from today_istanbul then
    update public.wallets
    set balance = balance + 250,
        last_daily_claim_date = today_istanbul,
        updated_at = now()
    where user_id = auth.uid()
    returning * into current_wallet;
    did_claim := true;
  end if;

  return jsonb_build_object(
    'balance', current_wallet.balance,
    'claimed', did_claim,
    'dailyBonus', 250
  );
end;
$$;

revoke all on function public.get_wallet() from public, anon;
revoke all on function public.claim_daily_bonus() from public, anon;
grant execute on function public.get_wallet() to authenticated;
grant execute on function public.claim_daily_bonus() to authenticated;
