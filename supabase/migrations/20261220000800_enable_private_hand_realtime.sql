do $$
begin
  alter publication supabase_realtime add table public.game_hands;
exception when duplicate_object then null;
end $$;
