// plan-tournament-eval: runs the plan-tournament prompt for the eval suite
// (evals/tournament/run.ts), on ANTHROPIC_EVAL_API_KEY (never the app's key; see
// plan-round-eval for why). Not called by the app. Locked by a one-off token sent in
// x-eval-token; only its SHA-256 lives here. Returns the draft exactly as plan-tournament would.
import Anthropic from "npm:@anthropic-ai/sdk@1.12.0";
import { TOURNAMENT_SCHEMA, TOURNAMENT_SYSTEM, toDraft, tournamentUserContent } from "../_shared/planTournamentPrompt.ts";

const TOKEN_SHA256 = "2f9d5756cae55532a8d286f20634a9cff7a78c1e07dc257fa589cac2b6a45bdf";
const MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
const EFFORTS = ["low", "medium", "high"];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const token = req.headers.get("x-eval-token") ?? "";
  if (!token || (await sha256(token)) !== TOKEN_SHA256) return json({ error: "unauthorized" }, 401);
  let body: { model?: unknown; effort?: unknown; text?: unknown };
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const model = String(body.model ?? "claude-opus-5-5");
  const effort = String(body.effort ?? "low");
  const text = typeof body.text === "string" ? body.text.slice(0, 600) : "";
  if (!MODELS.includes(model) || !EFFORTS.includes(effort) || text.length < 3) return json({ error: "bad_request" }, 400);
  const apiKey = Deno.env.get("ANTHROPIC_EVAL_API_KEY");
  if (!apiKey || apiKey === Deno.env.get("ANTHROPIC_API_KEY")) return json({ error: "not_configured" }, 503);
  const client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 2 });
  const started = Date.now();
  try {
    const msg = await client.messages.create({
      model,
      max_tokens: 2048,
      system: [{ type: "text", text: TOURNAMENT_SYSTEM, cache_control: { type: "ephemeral" } }],
      output_config: { effort, format: { type: "json_schema", schema: TOURNAMENT_SCHEMA as unknown as Record<string, unknown> } },
      messages: [{ role: "user", content: tournamentUserContent(text) }],
    } as Anthropic.MessageCreateParamsNonStreaming);
    const out = (msg.content.find(b => b.type === "text") as { text?: string } | undefined)?.text ?? "";
    let draft: unknown = null;
    let finalError: string | null = null;
    try { draft = toDraft(JSON.parse(out)); } catch (e) { finalError = `non-JSON output: ${String(e).slice(0, 200)}`; }
    return json({ model: msg.model, text: out, draft, finalError, usage: msg.usage, ms: Date.now() - started });
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? err.status : 0;
    const message = err instanceof Anthropic.APIError ? err.message : String(err);
    return json({ error: "model_error", status, message: message.slice(0, 500) }, 502);
  }
});
