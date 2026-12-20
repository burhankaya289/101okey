# Supabase backend

Project: `101okey` (`zdmolukipkldoykxdipo`, eu-west-1).

## Applied database migrations

These migrations have been applied to the connected Supabase project:

1. `20261220000100_initial_game_schema.sql`
2. `20261220000200_auth_wallet_bootstrap.sql`
3. `20261220000300_wallet_rpc.sql`
4. `20261220000400_table_lobby_rpc.sql`
5. `20261220000500_leave_table_rpc.sql`
6. `20261220000600_secure_table_rls_helpers.sql`
7. `20261220000700_atomic_match_state_persistence.sql`
8. `20261220000800_enable_private_hand_realtime.sql`
9. `20261220000900_wallet_ledger_and_function_privileges.sql`

The first five migrations create the data model and wallet/lobby RPCs. Migration 6 hardens table membership RLS. Migration 7 adds atomic, server-only match-state persistence and final virtual-coin payout.

## Deployed Edge Function

`player-api` is deployed and active with JWT verification enabled. Its source is versioned in `supabase/functions/player-api`.

Supported operations:
- `wallet`, `daily_bonus`
- `create_table`, `join_table`, `find_table`, `leave_table`
- `play` using the 101 Okey engine (server-authoritative action validation)
- Starts the match automatically when the fourth real player joins.
- Persists public state and each player's private hand; settles the virtual-coin pot once when the match finishes.

The function verifies the caller's Supabase user session. It uses the Supabase service-role key only in the Edge Function runtime to atomically persist game state; that key must never be placed in browser code or GitHub source.

## Client configuration

Browser-safe values:
```env
VITE_SUPABASE_URL=https://zdmolukipkldoykxdipo.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

Never expose a Secret key / service-role key.

## Remaining release work

The React/Vite client now uses the Supabase SDK for anonymous guest auth, the `player-api` Edge Function for wallet/lobby/game actions, and Supabase Realtime for table and private-hand updates. The Firebase browser client has been removed. The GitHub Pages workflow is configured for `/101okey/`; the repository's Pages source still needs to be set to **GitHub Actions** before the site can publish.

Supabase Auth anonymous sign-in must be enabled for the guest-player flow. Realtime publication includes `public.game_tables` and `public.game_hands`; hands remain protected by RLS and each user can only read their own row. Run the CI and a four-distinct-guest multiplayer acceptance test before announcing the app as production-ready.
