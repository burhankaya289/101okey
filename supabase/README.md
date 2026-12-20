# Supabase migration

This folder is the free-tier backend foundation for 101 Okey.

- Apply migrations with the Supabase CLI: `supabase db push`.
- Browser clients receive only the anon/publishable key.
- Never put the service-role key in the browser or commit it.
- Game mutations, coin charges, payouts and secret match state must run in authenticated Edge Functions using server-side credentials.
- Realtime broadcasts public `game_tables` changes; private hands are protected by row-level security.

The current Firebase client/API remains in place until the Supabase Edge Functions and browser adapter are implemented and tested. Do not disable or delete the Firebase project yet.
