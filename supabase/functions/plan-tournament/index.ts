// plan-tournament: turns a spoken tournament setup into a TournamentDraft.
//
// "Saturday Cup at Sonoma, 16 guys, net best ball, $20 in, two flights, skins and
//  closest to the pin on the par 3s" -> { name, format, entryFee, fieldSize, config, notes }
//
// The model only extracts what was said. The app clamps every value (readConfig in
// src/lib/tournament/config.ts) and shows a review screen before anything is created.
import { createClient } from "npm:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.12.0";
import { TOURNAMENT_MODEL as MODEL, TOURNAMENT_SCHEMA as SCHEMA, TOURNAMENT_SYSTEM as SYSTEM, toDraft, tournamentUserContent } from "../_shared/planTournamentPrompt.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const hits = new Map<string, number[]>();
function limited(id: string) {
  const now = Date.now();
  const r = (hits.get(id) ?? []).filter(t => now - t < 60_000);
  r.push(now);
  hits.set(id, r);
  return r.length > 10;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth) return json({ error: "unauthorized" }, 401);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  if (limited(user.id)) return json({ error: "rate_limited" }, 429);
  let text = "";
  try { const b = await req.json(); text = typeof b.text === "string" ? b.text.trim().slice(0, 600) : ""; } catch { return json({ error: "bad_request" }, 400); }
  if (text.length < 3) return json({ error: "empty" }, 400);
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "not_configured" }, 503);
  const client = new Anthropic({ apiKey, timeout: 20_000, maxRetries: 1 });
  const started = Date.now();
  try {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 2048,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      // deno-lint-ignore no-explicit-any
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA as any } },
      messages: [{ role: "user", content: tournamentUserContent(text) }],
    } as Anthropic.MessageCreateParamsNonStreaming);
    const block = res.content.find(b => b.type === "text");
    if (!block || block.type !== "text") return json({ error: "no_output" }, 502);
    return json({ draft: toDraft(JSON.parse(block.text)), ms: Date.now() - started });
  } catch (e) {
    console.error("plan-tournament model error", e instanceof Error ? e.message : String(e));
    return json({ error: "model_error" }, 502);
  }
});
