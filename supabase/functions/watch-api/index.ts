// watch-api: the Apple Watch app's backend.
//
//   POST /watch-api/pair        (iPhone, signed in)  -> { tokenHash, userId }
//        A one-time sign-in token the phone hands to the watch over WatchConnectivity.
//        The watch exchanges it at /auth/v1/verify for its OWN session, so the watch
//        never shares (and never rotates) the phone's refresh token.
//   GET  /watch-api/rounds      (watch)               -> { rounds: WatchRoundSummary[] }
//        Live rounds the user plays in or created, newest first.
//   GET  /watch-api/round?id=…  (watch)               -> { round: WatchRound }
//        Holes, players, scores and the round's money, computed by the app's own
//        money engine (engine.bundle.js, built from src/lib/watch/watchRound.ts).
//
// Score writes don't come through here: the watch upserts `scores` directly with
// its own session, under the same RLS as the phone (scorekeepers only).
//
// Reads use the caller's JWT, so RLS decides what the watch can see.
import { createClient } from "npm:@supabase/supabase-js@2";
// @ts-ignore generated JS bundle, no types
import { buildWatchRound, buildWatchRoundSummary } from "./engine.bundle.js";

const LIVE_ROUND_DAYS = 3;
const MAX_ROUNDS = 10;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

// ── Per-user rate limits (warm instance) ──
const hits = new Map<string, number[]>();
function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter(t => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const url = new URL(req.url);
  const route = url.pathname.split("/").filter(Boolean).pop() ?? "";

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "unauthorized" }, 401);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "unauthorized" }, 401);

  try {
    if (route === "pair" && req.method === "POST") {
      // A handful a day is normal (new watch, reinstall); this stops a loop.
      if (limited(`pair:${user.id}`, 10, 60 * 60_000)) return json({ error: "rate_limited" }, 429);
      if (!user.email) return json({ error: "no_email" }, 409);
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      // generateLink sends no email; it only mints a single-use token for this user.
      // It lives as long as the project's Email OTP Expiration (Auth > Providers > Email;
      // Supabase default 3600 s, max 86400 s), and each new one replaces the user's
      // previous one. The phone sends it with transferUserInfo, which can be late, so the
      // watch asks for a fresh token when one is refused (docs/apple-watch.md).
      const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.email });
      const tokenHash = data?.properties?.hashed_token;
      if (error || !tokenHash) {
        console.error("watch-api pair: generateLink failed", error?.message);
        return json({ error: "pair_failed" }, 502);
      }
      return json({ tokenHash, userId: user.id });
    }

    if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    // The watch refreshes every ~15 s while open, and on every save.
    if (limited(`read:${user.id}`, 120, 60_000)) return json({ error: "rate_limited" }, 429);

    if (route === "rounds") {
      const since = new Date(Date.now() - LIVE_ROUND_DAYS * 86_400_000).toISOString();
      const [mine, created] = await Promise.all([
        supabase.from("players").select("round_id").eq("profile_id", user.id).gte("created_at", since),
        supabase.from("rounds").select("id").eq("created_by", user.id).gte("created_at", since),
      ]);
      if (mine.error) throw mine.error;
      if (created.error) throw created.error;
      const ids = [...new Set([
        ...(mine.data ?? []).map((p: { round_id: string | null }) => p.round_id),
        ...(created.data ?? []).map((r: { id: string }) => r.id),
      ].filter((id): id is string => !!id))];
      if (ids.length === 0) return json({ rounds: [] });

      const { data: rounds, error } = await supabase
        .from("rounds")
        .select("*")
        .in("id", ids)
        .eq("status", "active")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(MAX_ROUNDS);
      if (error) throw error;
      if (!rounds?.length) return json({ rounds: [] });

      const roundIds = rounds.map((r: { id: string }) => r.id);
      const [players, scores] = await Promise.all([
        supabase.from("players").select("id, round_id, name, order_index, is_ghost").in("round_id", roundIds),
        supabase.from("scores").select("round_id, player_id, hole_number").in("round_id", roundIds),
      ]);
      if (players.error) throw players.error;
      if (scores.error) throw scores.error;

      return json({
        rounds: rounds.map((r: { id: string }) => buildWatchRoundSummary(
          r,
          (players.data ?? []).filter((p: { round_id: string }) => p.round_id === r.id),
          (scores.data ?? []).filter((s: { round_id: string }) => s.round_id === r.id),
          user.id,
        )),
      });
    }

    if (route === "round") {
      const id = url.searchParams.get("id") ?? "";
      if (!UUID.test(id)) return json({ error: "bad_request" }, 400);
      const { data: round, error } = await supabase.from("rounds").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!round) return json({ error: "not_found" }, 404);

      const [players, scores, presses, propBets] = await Promise.all([
        supabase.from("players").select("*").eq("round_id", id).order("order_index"),
        supabase.from("scores").select("*").eq("round_id", id),
        supabase.from("presses").select("*").eq("round_id", id),
        supabase.from("prop_bets").select("*").eq("round_id", id),
      ]);
      for (const r of [players, scores, presses, propBets]) if (r.error) throw r.error;

      return json({
        round: buildWatchRound({
          round,
          players: players.data ?? [],
          scores: scores.data ?? [],
          presses: presses.data ?? [],
          propBets: propBets.data ?? [],
        }, user.id),
      });
    }

    return json({ error: "not_found" }, 404);
  } catch (err) {
    console.error(`watch-api ${route} failed`, err instanceof Error ? err.message : JSON.stringify(err));
    return json({ error: "server_error" }, 500);
  }
});
