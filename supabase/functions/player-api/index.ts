import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "METHOD_NOT_ALLOWED" }, { status: 405, headers: corsHeaders });

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return Response.json({ error: "UNAUTHENTICATED" }, { status: 401, headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } },
  );

  try {
    const { action, payload = {} } = await req.json();
    let result: unknown;
    let error: { message: string } | null = null;
    switch (action) {
      case "wallet": ({ data: result, error } = await supabase.rpc("get_wallet")); break;
      case "daily_bonus": ({ data: result, error } = await supabase.rpc("claim_daily_bonus")); break;
      case "create_table":
        ({ data: result, error } = await supabase.rpc("create_game_table", {
          p_name: payload.name, p_settings: payload.settings ?? {}, p_is_public: payload.isPublic ?? true,
        }));
        break;
      case "join_table":
        ({ data: result, error } = await supabase.rpc("join_game_table", {
          p_code: payload.code, p_name: payload.name,
        }));
        break;
      case "find_table":
        ({ data: result, error } = await supabase.rpc("find_game_table", { p_name: payload.name }));
        break;
      case "leave_table":
        ({ data: result, error } = await supabase.rpc("leave_game_table", { p_table_id: payload.tableId }));
        break;
      default:
        return Response.json({ error: "UNKNOWN_ACTION" }, { status: 400, headers: corsHeaders });
    }
    if (error) throw new Error(error.message);
    return Response.json({ data: result }, { status: 200, headers: corsHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "INTERNAL_ERROR";
    const status = message.includes("UNAUTHENTICATED") ? 401 : 400;
    return Response.json({ error: message }, { status, headers: corsHeaders });
  }
});
