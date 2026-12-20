import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { startMatch, applyAction } from "./engine/turn.ts";
import { publicView, privateView } from "./engine/views.ts";
import { faceValue } from "./engine/tiles.ts";
import { DEFAULT_SETTINGS, type Action, type MatchState, type SeatInfo, type TableSettings } from "./engine/types.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function sanitizeSettings(raw: any): TableSettings {
  const rules = { ...DEFAULT_SETTINGS.rules };
  for (const key of Object.keys(rules) as (keyof typeof rules)[]) rules[key] = !!raw?.rules?.[key];
  if (raw?.doubling === true) rules.k4 = true;
  const hands = Number.isInteger(Number(raw?.hands)) && Number(raw.hands) >= 1 && Number(raw.hands) <= 10 ? Number(raw.hands) as TableSettings["hands"] : DEFAULT_SETTINGS.hands;
  const tableFee = Math.min(100000, Math.max(10, Math.round(Number(raw?.tableFee) || DEFAULT_SETTINGS.tableFee)));
  return {
    mode: raw?.mode === "teams" ? "teams" : "single",
    hands,
    tableFee,
    assisted: raw?.assisted !== false,
    doubling: raw?.doubling === true,
    turnSeconds: Math.min(120, Math.max(10, Math.round(Number(raw?.turnSeconds) || DEFAULT_SETTINGS.turnSeconds))),
    finishReward: raw?.finishReward === "opponents" ? "opponents" : "finisher",
    k6Mode: raw?.k6Mode === "others" ? "others" : "self",
    rules,
  };
}

function seed32() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "UNAUTHENTICATED" }, 401);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !anonKey || !serviceKey) return json({ error: "SERVER_CONFIG_MISSING" }, 500);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return json({ error: "UNAUTHENTICATED" }, 401);
  const uid = authData.user.id;

  async function persist(table: any, match: MatchState) {
    const hands = match.seats.map((seat, index) => ({
      user_id: seat.uid,
      hand_json: privateView(match, index),
    })).filter((_, index) => !match.seats[index].isBot);
    const { error } = await admin.rpc("persist_match_state", {
      p_table_id: table.id,
      p_expected_updated_at: table.updated_at,
      p_state: match,
      p_view: publicView(match),
      p_hands: hands,
    });
    if (error) throw new Error(error.message);
  }

  function runBotTurns(match: MatchState) {
    for (let guard = 0; guard < 8 && match.status === 'playing' && match.hand && match.hand.phase !== 'finished' && match.seats[match.hand.turnSeat]?.isBot; guard++) {
      const seat = match.hand.turnSeat;
      if (match.hand.phase === 'draw') applyAction(match, { type: 'draw' }, { now: Date.now(), seat });
      if (match.hand.phase === 'act') {
        const rack = match.hand.players[seat].rack;
        // Bots shed low-value tiles, but vary their choice instead of repeating a fixed sort.
        const ranked = rack.slice().sort((x, y) => faceValue(x, match.hand!.okey) - faceValue(y, match.hand!.okey));
        const safePool = ranked.filter((tile) => faceValue(tile, match.hand!.okey) <= 8);
        const pool = safePool.length ? safePool : ranked.slice(0, Math.max(1, Math.ceil(ranked.length * 0.65)));
        const discard = pool[Math.floor(Math.random() * pool.length)];
        if (discard) applyAction(match, { type: 'discard', tileId: discard.id }, { now: Date.now(), seat });
      }
    }
  }

  async function maybeStart(tableId: string) {
    const { data: table, error } = await admin.from("game_tables").select("*").eq("id", tableId).single();
    if (error || !table) throw new Error(error?.message ?? "TABLE_NOT_FOUND");
    if (table.status === "waiting" && table.seat_count === 4) {
      const match = startMatch(
        table.settings as TableSettings,
        table.seats as SeatInfo[],
        seed32(),
        Date.now(),
      );
      runBotTurns(match);
      await persist(table, match);
    }
    return tableId;
  }

  try {
    const { action, payload = {} } = await req.json();
    let result: unknown;
    switch (action) {
      case "wallet": {
        const { data, error } = await userClient.rpc("get_wallet", { p_name: payload.name ?? null });
        if (error) throw error;
        result = data;
        break;
      }
      case "daily_bonus": {
        const { data, error } = await userClient.rpc("claim_daily_bonus");
        if (error) throw error;
        result = data;
        break;
      }
      case "create_table": {
        const { data, error } = await userClient.rpc("create_game_table", {
          p_name: payload.name,
          p_settings: sanitizeSettings(payload.settings),
          p_is_public: payload.isPublic ?? true,
        });
        if (error) throw error;
        result = data;
        break;
      }
      case "create_bot_table": {
        const settings = sanitizeSettings(payload.settings);
        const { data, error } = await userClient.rpc("create_game_table", { p_name: payload.name, p_settings: settings, p_is_public: false });
        if (error) throw error;
        const names = ["Ahmet", "Mehmet", "Emre", "Burak", "Mert", "Kerem", "Can", "Eren", "Yusuf", "Onur", "Kaan", "Furkan", "Serkan", "Tolga", "Berk", "Oğuz"];
        for (let i = names.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [names[i], names[j]] = [names[j], names[i]];
        }
        const bots = names.slice(0, 3).map((name) => ({ uid: crypto.randomUUID(), name, isBot: true }));
        const { data: created, error: getError } = await admin.from("game_tables").select("seats").eq("id", data.tableId).single();
        if (getError || !created) throw getError ?? new Error("TABLE_NOT_FOUND");
        const { error: updateError } = await admin.from("game_tables").update({ seats: [...created.seats, ...bots], seat_count: 4 }).eq("id", data.tableId);
        if (updateError) throw updateError;
        await maybeStart(data.tableId);
        result = { tableId: data.tableId };
        break;
      }
      case "join_table":
      case "find_table": {
        const rpc = action === "join_table" ? "join_game_table" : "find_game_table";
        const args = action === "join_table"
          ? { p_code: payload.code, p_name: payload.name }
          : { p_name: payload.name };
        const { data, error } = await userClient.rpc(rpc, args);
        if (error) throw error;
        await maybeStart(data.tableId);
        result = data;
        break;
      }
      case "leave_table": {
        const { data, error } = await userClient.rpc("leave_game_table", { p_table_id: payload.tableId });
        if (error) throw error;
        result = data;
        break;
      }
      case "play": {
        const tableId = String(payload.tableId ?? "");
        const actionData = payload.action as Action;
        if (!tableId || !actionData || typeof actionData.type !== "string") throw new Error("INVALID_ACTION");

        const { data: table, error: tableError } = await admin.from("game_tables").select("*").eq("id", tableId).single();
        if (tableError || !table) throw new Error("TABLE_NOT_FOUND");
        const seats = table.seats as SeatInfo[];
        const seat = seats.findIndex((s) => s.uid === uid);
        if (seat < 0) throw new Error("NOT_SEATED");

        const { data: stateRow, error: stateError } = await admin.from("game_private_state")
          .select("state_json").eq("table_id", tableId).single();
        if (stateError || !stateRow) throw new Error("NOT_PLAYING");

        const match = stateRow.state_json as MatchState;
        const now = Date.now();
        if (actionData.type === "timeout") {
          if (!match.hand || now < match.hand.turnDeadline) throw new Error("NOT_EXPIRED");
          applyAction(match, actionData, { now, seat: null });
        } else if (actionData.type === "nextHand") {
          if (!match.nextHandAt || now < match.nextHandAt) throw new Error("TOO_EARLY");
          applyAction(match, actionData, { now, seat: null });
        } else {
          applyAction(match, actionData, { now, seat });
        }
        runBotTurns(match);
        await persist(table, match);
        result = { ok: true, serverNow: now };
        break;
      }
      default:
        return json({ error: "UNKNOWN_ACTION" }, 400);
    }
    return json({ data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "INTERNAL_ERROR";
    const status = /UNAUTHENTICATED/.test(message) ? 401 : /NOT_SEATED|permission denied/.test(message) ? 403 : 400;
    return json({ error: message }, status);
  }
});