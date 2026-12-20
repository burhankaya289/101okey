# 101 Okey

Online 4-player **101 Okey** (Turkish rummy) for the browser: create a table, share a six-letter code, pick your house rules, play.

**Deployment:** No verified production Firebase project is connected yet. Local Firebase emulators use the safe demo project ID `demo-101okey`.

The rules engine runs only on the server (Firebase Functions), so clients can't cheat: every move is validated against the full match state and players only ever receive their own rack plus a public view of the table.

## Screenshots

| Menu | Table setup (10 optional rules) |
| --- | --- |
| ![Menu](docs/images/menu.png) | ![Create table](docs/images/create-table.png) |

| Lobby | Final scoreboard |
| --- | --- |
| ![Lobby](docs/images/lobby.png) | ![Scoreboard](docs/images/scoreboard.png) |

![Game table](docs/images/game-table.png)

<p align="center"><img src="docs/images/game-mobile.png" width="320" alt="Mobile layout"></p>

## Features

- **Full 101 Okey rules**: dealing, gösterge/okey, side-take, opening with series (101+) or pairs (5+), extending melds, okey stealing, işlek penalties, deck exhaustion, finish multipliers, team mode.
- **Ten switchable house rules (K1–K10)**: no side-take on the first round, side-take opening penalty, gösterge's twin as pair joker, escalating openings, pairs declaration, high-opening bonus, "33 yan 2" counting, keeping stolen okeys, manual işlek calls, penalty-free return.
- **Server-authoritative engine**: a pure TypeScript engine (`applyAction`) with zero dependencies, bundled into Cloud Functions. Firestore holds the secret state, one private rack doc per player, and a public view.
- **Live opening counter**: the rack shows the best possible opening (points and pair count) as you arrange tiles, with rings around the tiles that would be used.
- **Staged opening with take-back**: lay out melds before committing; taking them back costs the penalty the rules require.
- **Turn timer with server clock sync**, automatic timeout discards, reconnect-safe state.
- **Guest play**: anonymous Firebase auth with a persistent guest identity, so virtual coins remain with the player between browser sessions. A session-only mode is available for local multi-tab testing.
- **Solo vs AI**: create a private table against three server-controlled AI opponents; bot turns run through the same validated match engine as human moves.
- **Virtual coin wallet**: new accounts start with 1,000 coins, each real seat pays 100 coins, a waiting-room exit refunds the fee, a match winner receives the contributed pool, and a 250-coin daily claim is available. Coins have no cash value.
- **Installable web app**: PWA manifest, branded app icon and a minimal offline shell; gameplay still requires an internet connection.
- **Responsive table** that works from phones to wide desktops.
- **Bot harness**: four bots play complete matches through the emulated backend as an end-to-end test.

UI is Turkish (all strings in `packages/shared/src/i18n/tr.ts`); the engine and code are in English.

## Production deployment

A manual GitHub Actions workflow is available at **Actions → Deploy production → Run workflow**. It deploys Firestore rules/indexes, Cloud Functions and Hosting to the Firebase project explicitly selected by the production project-ID secret (it does not use the demo project in `.firebaserc`).

Add these repository or `production` environment secrets before running it:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `FIREBASE_SERVICE_ACCOUNT_JSON` — the full JSON key for a service account with permission to deploy Firebase Hosting, Cloud Functions, and Firestore rules/indexes.

In Firebase Console, create/select a production project, enable **Anonymous** sign-in in Authentication, create the Firestore database in the required region, and ensure the project is on the Blaze plan for deployed Cloud Functions. Register a Web app and use its config for the six `VITE_*` secrets. Create a dedicated deployment service account, grant the minimum required deployment roles, and store its JSON key only as the GitHub secret above. Never paste the private service-account key into chat or commit it to the repository. After the workflow succeeds, the app is served at `https://PROJECT_ID.web.app`.

The game is not publicly live until this workflow succeeds against the user's own production Firebase project.

## Android package

A Capacitor 8 configuration and a manual GitHub Actions APK build are included. Before running the `Android APK` workflow, add these six Firebase web-app values as GitHub Actions secrets: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID`. The workflow produces a debug APK for device testing, not a Play Store release. A Play Store release still needs a production Firebase project, an upload keystore, Play Console setup, privacy/data-safety disclosures, and real ads / billing integrations.

## Tech stack

- **TypeScript** everywhere, npm workspaces monorepo
- **Engine**: pure TS, tested with **Vitest** (44 tests covering every rule section and K1–K10)
- **Backend**: **Firebase** Functions v2 (`europe-west1`), Firestore, Anonymous Auth, Hosting; functions bundled with **esbuild**
- **Web**: **React 18**, **Vite 6**, react-router, plain CSS

## Running locally

Prerequisites: Node 22+, Java 21+ (for the Firestore emulator), and `npm i -g firebase-tools`.

```bash
git clone https://github.com/burhankaya289/101okey.git
cd 101okey
npm install

# Firebase web config: create a Firebase project (Blaze plan for Functions),
# enable Anonymous Auth and Firestore, then paste the web-app config into apps/web/.env
cp apps/web/.env.example apps/web/.env
```

Run the tests and typecheck:

```bash
npm test            # engine tests
npm run typecheck   # all workspaces
```

Start the emulated backend and the web app in two terminals:

```bash
npm run build -w functions && firebase emulators:start --only auth,functions,firestore
```

```bash
cd apps/web && VITE_USE_EMULATORS=1 VITE_AUTH_PERSISTENCE=session npx vite
```

Open http://localhost:5173 in four tabs (session mode makes each tab a separate guest), or seat three bots and join the table they print:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8180 npx tsx scripts/e2e-bots.ts 5 --bots 3 --turn 60
```

Run a full four-bot match as a smoke test:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8180 npx tsx scripts/e2e-bots.ts 1
```

Verify the real server-controlled AI opponents, wallet fees and final payout through the emulators:

```bash
npx --yes firebase-tools emulators:exec --only auth,firestore,functions --project demo-101okey "npx tsx scripts/e2e-server-bots.ts"
```

Deploy to your own Firebase project only after setting `.firebaserc` and `apps/web/.env` to your own Firebase project:

```bash
npm run build && firebase deploy --only firestore:rules,functions,hosting
```

## Project structure

```
packages/engine/    pure rules engine: tiles, melds, dealing, scoring, turn state machine, views + tests
packages/shared/    Firestore doc shapes, callable request/response types, Turkish strings
functions/          Firebase Functions: table lifecycle, bot turn automation, wallet and match payouts
apps/web/           React client (menu, table setup, lobby, game table, scoreboard)
scripts/            e2e-bots.ts (bot players), dev-set-rack.ts (emulator-only rack editor)
docs/rules-tr.md    the authoritative rules specification (Turkish)
```

Firestore layout: `tables/{id}` (public table view and coin pool), `tables/{id}/hands/{uid}` (owner-readable rack), `tables/{id}/secret/state` (full match state, no client access), `wallets/{uid}` (owner-readable balance, server writes only).

**Firestore privacy:** public table documents are readable by signed-in players; private friend-room documents are readable only by players already seated in that room. Private room codes are exchanged through the server callable, and clients cannot read secret match state or another player's rack.

## License

MIT
