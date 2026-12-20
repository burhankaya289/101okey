/**
 * Emulator integration test for the real server-driven AI opponents and coin wallet.
 * Usage: npx tsx scripts/e2e-server-bots.ts
 * Requires auth/firestore/functions emulators on the repository's configured ports.
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { faceValue, isIslek, isOkeyTile, type MatchState, type MeldContext } from '@okey101/engine';

const PROJECT = 'demo-101okey';
const AUTH = 'http://127.0.0.1:9199';
const FN = `http://127.0.0.1:5101/${PROJECT}/europe-west1`;
const POLL_MS = 250;
const MAX_RUNTIME_MS = 3 * 60 * 1000;

initializeApp({ projectId: PROJECT });
const db = getFirestore();

async function signIn(): Promise<{ token: string; uid: string }> {
  const response = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  if (!response.ok) throw new Error(`Auth emulator failed: ${response.status} ${await response.text()}`);
  const body = await response.json() as { idToken: string; localId: string };
  return { token: body.idToken, uid: body.localId };
}

async function tableReadStatus(token: string, tableId: string): Promise<number> {
  const response = await fetch(
    `http://127.0.0.1:8180/v1/projects/${PROJECT}/databases/(default)/documents/tables/${tableId}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return response.status;
}

async function callable<T>(token: string, name: string, data: unknown): Promise<T> {
  const response = await fetch(`${FN}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ data }),
  });
  const body = await response.json() as { result?: T; error?: { message?: string; details?: unknown } };
  if (!response.ok || body.error) throw new Error(`${name}: ${body.error?.message ?? response.statusText}`);
  if (body.result === undefined) throw new Error(`${name} returned no result`);
  return body.result;
}

async function main() {
  const human = await signIn();
  const initial = await callable<{ balance: number }>(human.token, 'getWallet', {});
  if (initial.balance !== 1000) throw new Error(`Expected initial wallet 1000, got ${initial.balance}`);

  const bonus = await callable<{ balance: number; claimed: boolean }>(human.token, 'claimDailyBonus', {});
  if (!bonus.claimed || bonus.balance !== 1250) throw new Error('Daily bonus did not credit 250 coins');
  const duplicateBonus = await callable<{ balance: number; claimed: boolean }>(human.token, 'claimDailyBonus', {});
  if (duplicateBonus.claimed || duplicateBonus.balance !== 1250) throw new Error('Daily bonus was claimable twice');

  // Exercise a real private friend room, room-code join and waiting-room refund.
  const friend = await signIn();
  const friendInitial = await callable<{ balance: number }>(friend.token, 'getWallet', {});
  if (friendInitial.balance !== 1000) throw new Error('Friend wallet was not initialized');
  const room = await callable<{ tableId: string; code: string }>(human.token, 'createTable', {
    name: 'Room Host',
    isPublic: false,
    settings: { mode: 'single', hands: 5, turnSeconds: 10, finishReward: 'finisher', k6Mode: 'self', rules: Object.fromEntries(
      ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10'].map((key) => [key, false]),
    ) },
  });
  const privateBeforeJoin = await tableReadStatus(friend.token, room.tableId);
  if (privateBeforeJoin !== 403) {
    throw new Error(`Unseated friend could read a private room: HTTP ${privateBeforeJoin}`);
  }
  await callable(friend.token, 'joinTable', { name: 'Friend', code: room.code });
  const privateAfterJoin = await tableReadStatus(friend.token, room.tableId);
  if (privateAfterJoin !== 200) {
    throw new Error(`Seated friend could not read their private room: HTTP ${privateAfterJoin}`);
  }
  const roomDoc = await db.doc(`tables/${room.tableId}`).get();
  if (roomDoc.get('seatCount') !== 2 || roomDoc.get('coinPool') !== 200) {
    throw new Error('Friend room join did not seat both players and add both entry fees');
  }
  const friendAfterJoin = await callable<{ balance: number }>(friend.token, 'getWallet', {});
  if (friendAfterJoin.balance !== 900) throw new Error('Friend room did not charge 100 coins');
  await callable(friend.token, 'leaveTable', { tableId: room.tableId });
  const friendAfterLeave = await callable<{ balance: number }>(friend.token, 'getWallet', {});
  const roomAfterLeave = await db.doc(`tables/${room.tableId}`).get();
  if (friendAfterLeave.balance !== 1000 || roomAfterLeave.get('seatCount') !== 1 || roomAfterLeave.get('coinPool') !== 100) {
    throw new Error('Waiting-room exit did not refund the player and remove their entry from the prize pool');
  }

  const rules = Object.fromEntries(
    ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10'].map((key) => [key, false]),
  );
  const created = await callable<{ tableId: string; code: string }>(human.token, 'createBotTable', {
    name: 'Emulator Test',
    settings: { mode: 'single', hands: 5, turnSeconds: 10, finishReward: 'finisher', k6Mode: 'self', rules },
  });
  const walletAfterEntry = await callable<{ balance: number }>(human.token, 'getWallet', {});
  if (walletAfterEntry.balance !== 1050) {
    throw new Error(`Bot table entry fee was not charged: expected 1050, got ${walletAfterEntry.balance}`);
  }

  const secretRef = db.doc(`tables/${created.tableId}/secret/state`);
  const tableRef = db.doc(`tables/${created.tableId}`);
  const start = Date.now();
  let actions = 0;
  let lastActionKey = '';
  let lastHand = 0;

  while (Date.now() - start < MAX_RUNTIME_MS) {
    const snap = await secretRef.get();
    if (!snap.exists) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      continue;
    }
    const match = JSON.parse(snap.get('json') as string) as MatchState;
    if (match.status === 'finished') break;
    const hand = match.hand;
    if (!hand || hand.phase === 'finished') {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      continue;
    }

    const seat = hand.turnSeat;
    if (match.seats[seat]?.uid !== human.uid) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      continue;
    }

    const key = `${hand.handNumber}:${hand.turnIndex}:${hand.phase}`;
    if (key === lastActionKey) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      continue;
    }
    lastActionKey = key;
    lastHand = hand.handNumber;

    if (hand.phase === 'draw') {
      await callable(human.token, 'playAction', { tableId: created.tableId, action: { type: 'draw' } });
      actions++;
      continue;
    }

    const player = hand.players[seat];
    const ctx: MeldContext = { okey: hand.okey, gosterge: hand.gosterge, k3: match.settings.rules.k3 };
    const nonOkeys = player.rack.filter((tile) => !isOkeyTile(tile, hand.okey));
    const nonIslek = nonOkeys.filter((tile) => !isIslek(tile, hand.melds, ctx));
    const candidates = (nonIslek.length ? nonIslek : nonOkeys.length ? nonOkeys : player.rack)
      .slice().sort((a, b) => faceValue(a, hand.okey) - faceValue(b, hand.okey));
    if (!candidates[0]) throw new Error('Human test seat has no tile to discard');
    await callable(human.token, 'playAction', {
      tableId: created.tableId,
      action: { type: 'discard', tileId: candidates[0].id },
    });
    actions++;
  }

  const finalSnap = await secretRef.get();
  if (!finalSnap.exists) throw new Error('Server bot match state disappeared');
  const finalMatch = JSON.parse(finalSnap.get('json') as string) as MatchState;
  if (finalMatch.status !== 'finished') {
    throw new Error(`AI match did not finish within ${MAX_RUNTIME_MS / 1000}s (last hand: ${lastHand})`);
  }

  let paid = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const table = await tableRef.get();
    if (table.get('payoutProcessed') === true) { paid = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!paid) throw new Error('Finished match prize settlement did not run');

  const finalWallet = await callable<{ balance: number }>(human.token, 'getWallet', {});
  if (finalWallet.balance < 1050) throw new Error(`Wallet balance unexpectedly fell to ${finalWallet.balance}`);
  const table = await tableRef.get();
  if (Number(table.get('coinPool')) !== 100) throw new Error('Bot table counted fake bot entry fees in the prize pool');

  console.log(JSON.stringify({
    ok: true,
    tableId: created.tableId,
    code: created.code,
    handsPlayed: finalMatch.results.length,
    actions,
    payoutProcessed: paid,
    coinPool: table.get('coinPool'),
    walletAfter: finalWallet.balance,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
