# Supabase backend

This project is being migrated from Firebase to Supabase Free.

## Database migrations

Run the SQL files in Supabase Dashboard → SQL Editor, in this exact order:

1. `migrations/20261220000100_initial_game_schema.sql`
2. `migrations/20261220000200_auth_wallet_bootstrap.sql`
3. `migrations/20261220000300_wallet_rpc.sql`
4. `migrations/20261220000400_table_lobby_rpc.sql`
5. `migrations/20261220000500_leave_table_rpc.sql`

Each file is a separate migration; run each file once.

## Implemented in SQL

- Player profiles and automatic starter wallets (1,000 virtual coins).
- Daily bonus wallet functions (250 virtual coins, once per Istanbul calendar day).
- Public/private waiting-room creation.
- Joining by six-character room code.
- Quick-match room selection.
- 100-coin entry fee, transactional wallet debit and ledger entry.
- Leaving a waiting room refunds the 100-coin entry fee.
- Row-level security: clients cannot directly change balances, table state, hands or the match secret.

## Client keys

The browser uses only the project URL and publishable key. Never put a Secret key / service-role key in browser code or commit it.

Required Vite environment variables:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

## Migration status

The existing browser application still uses Firebase for authentication, live snapshots and game actions. Do not disable or delete Firebase yet. The Supabase database and wallet/lobby RPC foundation is not the completed live-game migration. The next required work is the Supabase browser adapter, authenticated Edge Function for engine actions and private-hand writes, then end-to-end multiplayer tests.
