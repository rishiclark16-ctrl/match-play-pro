-- Tournaments: one event across several groups (and days), one leaderboard, one pot.
--
-- Each group plays an ordinary round (its own games, scorekeeper and settle-up).
-- A round joins a tournament through rounds.tournament_id. The leaderboard reads
-- every linked round's players and scores through get_tournament_board(), because
-- score RLS only lets you see rounds you play in.

CREATE TABLE IF NOT EXISTS public.tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  format text NOT NULL DEFAULT 'net' CHECK (format IN ('gross', 'net', 'stableford')),
  entry_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (entry_fee >= 0 AND entry_fee <= 10000),
  payouts jsonb NOT NULL DEFAULT '[0.5, 0.3, 0.2]'::jsonb CHECK (jsonb_typeof(payouts) = 'array' AND jsonb_array_length(payouts) <= 20),
  join_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'complete')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rounds
  ADD COLUMN IF NOT EXISTS tournament_id uuid REFERENCES public.tournaments(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS rounds_tournament_id_idx ON public.rounds(tournament_id) WHERE tournament_id IS NOT NULL;

-- Creator, or an app user playing in any of the tournament's rounds.
CREATE OR REPLACE FUNCTION public.is_tournament_member(t uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.tournaments WHERE id = t AND created_by = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.rounds r JOIN public.players p ON p.round_id = r.id
      WHERE r.tournament_id = t AND p.profile_id = auth.uid()
    )
  );
$$;

ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can view tournaments" ON public.tournaments
  FOR SELECT TO authenticated USING (public.is_tournament_member(id));
CREATE POLICY "Users create their own tournaments" ON public.tournaments
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "Creators update their tournaments" ON public.tournaments
  FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());
CREATE POLICY "Creators delete their tournaments" ON public.tournaments
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- Name and id for a join code (so a group's host can confirm before linking).
CREATE OR REPLACE FUNCTION public.lookup_tournament(code text)
RETURNS TABLE(id uuid, name text, format text, entry_fee numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT t.id, t.name, t.format, t.entry_fee FROM public.tournaments t
  WHERE auth.uid() IS NOT NULL AND t.join_code = upper(trim(code)) AND t.status = 'active';
$$;

-- The round's creator puts their group into a tournament (or takes it out with code NULL).
CREATE OR REPLACE FUNCTION public.set_round_tournament(p_round uuid, code text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_t uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.rounds WHERE id = p_round AND created_by = auth.uid()) THEN
    RAISE EXCEPTION 'not your round' USING ERRCODE = '42501';
  END IF;
  IF code IS NOT NULL THEN
    SELECT t.id INTO v_t FROM public.tournaments t WHERE t.join_code = upper(trim(code)) AND t.status = 'active';
    IF v_t IS NULL THEN RAISE EXCEPTION 'tournament not found' USING ERRCODE = 'P0002'; END IF;
  END IF;
  UPDATE public.rounds SET tournament_id = v_t, updated_at = now() WHERE id = p_round;
  RETURN v_t;
END;
$$;

-- Everything the leaderboard needs, for members only.
CREATE OR REPLACE FUNCTION public.get_tournament_board(t uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT CASE WHEN NOT public.is_tournament_member(t) THEN NULL ELSE jsonb_build_object(
    'tournament', (SELECT to_jsonb(x) FROM public.tournaments x WHERE x.id = t),
    'rounds', COALESCE((SELECT jsonb_agg(to_jsonb(r) - 'join_code' - 'invited_player_ids') FROM public.rounds r WHERE r.tournament_id = t), '[]'::jsonb),
    'players', COALESCE((SELECT jsonb_agg(to_jsonb(p)) FROM public.players p JOIN public.rounds r ON r.id = p.round_id WHERE r.tournament_id = t AND p.is_ghost = false), '[]'::jsonb),
    'scores', COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM public.scores s JOIN public.players p ON p.id = s.player_id JOIN public.rounds r ON r.id = p.round_id WHERE r.tournament_id = t), '[]'::jsonb)
  ) END;
$$;

REVOKE ALL ON FUNCTION public.is_tournament_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lookup_tournament(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_round_tournament(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_tournament_board(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_tournament_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_tournament(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_round_tournament(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_tournament_board(uuid) TO authenticated;
