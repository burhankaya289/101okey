import {
  buildSlots, faceValue, isIslek, isOkeyTile, meldPoints, slotOf, tryExtend,
  type Action, type Color, type MatchState, type MeldContext, type MeldInput, type PlayerHand, type Tile,
} from '@okey101/engine';

type Candidate = { input: MeldInput; ids: number[]; points: number; kind: 'run' | 'set' | 'pair' };

function candidates(rack: Tile[], ctx: MeldContext): Candidate[] {
  const out: Candidate[] = [];
  const okeys = rack.filter((tile) => isOkeyTile(tile, ctx.okey));
  const normal = rack.filter((tile) => !isOkeyTile(tile, ctx.okey));
  const add = (kind: Candidate['kind'], entries: { tile: Tile; joker: boolean }[]) => {
    const slots = buildSlots(kind, entries, ctx);
    if (!slots) return;
    out.push({
      input: { kind, tiles: slots.map((slot) => ({ tileId: slot.tile.id, joker: slot.joker || undefined })) },
      ids: slots.map((slot) => slot.tile.id),
      points: meldPoints(kind, slots.map((slot) => slotOf(slot, ctx))),
      kind,
    });
  };

  const byColor: Partial<Record<Color, Tile[]>> = {};
  for (const tile of normal) {
    const color = tile.color === 'fake' ? ctx.okey.color : tile.color;
    (byColor[color] ??= []).push(tile);
  }
  for (const group of Object.values(byColor)) {
    const sorted = (group ?? []).slice().sort((a, b) => faceValue(a, ctx.okey) - faceValue(b, ctx.okey));
    const unique: Tile[] = [];
    const seen = new Set<number>();
    for (const tile of sorted) {
      const value = faceValue(tile, ctx.okey);
      if (!seen.has(value)) { seen.add(value); unique.push(tile); }
    }
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 2; j < unique.length; j++) {
        const run = unique.slice(i, j + 1).map((tile) => ({ tile, joker: false }));
        add('run', run);
        if (okeys[0]) {
          for (let at = 0; at <= run.length; at++) {
            add('run', [...run.slice(0, at), { tile: okeys[0], joker: true }, ...run.slice(at)]);
          }
        }
      }
      if (okeys[0]) {
        for (let j = i + 1; j < unique.length; j++) {
          const pair = unique.slice(i, j + 1);
          if (pair.length !== 2) continue;
          for (let at = 0; at <= 2; at++) {
            add('run', [...pair.slice(0, at).map((tile) => ({ tile, joker: false })), { tile: okeys[0], joker: true }, ...pair.slice(at).map((tile) => ({ tile, joker: false }))]);
          }
        }
      }
    }
  }

  const byNumber = new Map<number, Tile[]>();
  for (const tile of normal) {
    const number = faceValue(tile, ctx.okey);
    (byNumber.get(number) ?? byNumber.set(number, []).get(number)!).push(tile);
  }
  for (const group of byNumber.values()) {
    const byUniqueColor = new Map<Color, Tile>();
    for (const tile of group) {
      const color = tile.color === 'fake' ? ctx.okey.color : tile.color;
      if (!byUniqueColor.has(color)) byUniqueColor.set(color, tile);
    }
    const unique = [...byUniqueColor.values()];
    if (unique.length >= 3) {
      add('set', unique.map((tile) => ({ tile, joker: false })));
      if (unique.length === 4) {
        for (let skip = 0; skip < 4; skip++) add('set', unique.filter((_, index) => index !== skip).map((tile) => ({ tile, joker: false })));
      }
    } else if (unique.length === 2 && okeys[0]) {
      add('set', [...unique.map((tile) => ({ tile, joker: false })), { tile: okeys[0], joker: true }]);
    }
    const pairs = new Map<Color, Tile[]>();
    for (const tile of group) {
      const color = tile.color === 'fake' ? ctx.okey.color : tile.color;
      (pairs.get(color) ?? pairs.set(color, []).get(color)!).push(tile);
    }
    for (const pair of pairs.values()) if (pair.length >= 2) add('pair', pair.slice(0, 2).map((tile) => ({ tile, joker: false })));
  }
  return out;
}

function disjoint<T extends { ids: number[]; points: number }>(items: T[]): T[] {
  const used = new Set<number>();
  const selected: T[] = [];
  for (const item of items.slice().sort((a, b) => b.points - a.points)) {
    if (item.ids.some((id) => used.has(id))) continue;
    item.ids.forEach((id) => used.add(id));
    selected.push(item);
  }
  return selected;
}

export function decideBotAction(match: MatchState, seat: number): Action {
  const hand = match.hand;
  if (!hand) return { type: 'timeout' };
  const player: PlayerHand = hand.players[seat];
  const ctx: MeldContext = { okey: hand.okey, gosterge: hand.gosterge, k3: match.settings.rules.k3 };

  if (hand.phase === 'draw') return { type: 'draw' };

  const options = candidates(player.rack, ctx);
  if (player.opened === 'none') {
    const series = disjoint(options.filter((candidate) => candidate.kind !== 'pair'));
    const total = series.reduce((sum, candidate) => sum + candidate.points, 0);
    const required = match.settings.rules.k4 ? Math.max(101, hand.highestSeriesOpening + 1) : 101;
    if (total >= required && !player.declaredPairs) return { type: 'open', kind: 'series', melds: series.map((candidate) => candidate.input) };

    const pairs = disjoint(options.filter((candidate) => candidate.kind === 'pair'));
    const pairRequired = match.settings.rules.k4 ? Math.max(5, hand.highestPairOpening + 1) : 5;
    if (pairs.length >= pairRequired) return { type: 'open', kind: 'pairs', melds: pairs.map((candidate) => candidate.input) };
  } else {
    const layable = options.find((candidate) =>
      (player.opened === 'pairs' ? candidate.kind === 'pair' : candidate.kind !== 'pair') &&
      candidate.ids.length < player.rack.length,
    );
    if (layable) return { type: 'layMeld', meld: layable.input };

    for (const tile of player.rack) {
      if (player.rack.length < 2) break;
      for (const meld of hand.melds) {
        if (meld.kind === 'pair') continue;
        const limit = player.opened === 'pairs' ? 2 : 99;
        const backKey = `${meld.id}:${meld.kind === 'set' ? 'set' : 'back'}`;
        if ((hand.extendsThisTurn[backKey] ?? 0) < limit && tryExtend(meld, tile, false, 'back', ctx)) {
          return { type: 'extend', meldId: meld.id, tileId: tile.id, end: 'back' };
        }
        const frontKey = `${meld.id}:front`;
        if (meld.kind === 'run' && (hand.extendsThisTurn[frontKey] ?? 0) < limit && tryExtend(meld, tile, false, 'front', ctx)) {
          return { type: 'extend', meldId: meld.id, tileId: tile.id, end: 'front' };
        }
      }
    }
  }

  let pool = player.rack.filter((tile) => !isOkeyTile(tile, hand.okey));
  if (player.sideTakenTileId !== null && player.sideObligation) pool = pool.filter((tile) => tile.id !== player.sideTakenTileId);
  if (!pool.length) pool = player.rack.slice();
  const stolen = new Set(player.stolen.map((entry) => entry.okeyTileId));
  pool = pool.filter((tile) => !stolen.has(tile.id));
  const safe = pool.filter((tile) => !isIslek(tile, hand.melds, ctx));
  if (safe.length) pool = safe;
  pool.sort((a, b) => faceValue(a, hand.okey) - faceValue(b, hand.okey));
  return pool[0] ? { type: 'discard', tileId: pool[0].id } : { type: 'timeout' };
}
