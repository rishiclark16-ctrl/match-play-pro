-- A promoted scorekeeper's change to the round's games (e.g. the wolf's pick on a
-- hole) was dropped without a word.
-- The app wrote rounds.games with a plain UPDATE on public.rounds, and the only
-- UPDATE policy is "Round creator can update" (auth.uid() = created_by, migration
-- 20260201000000). For anyone else RLS filtered the row out, PostgREST answered 200
-- with zero rows and no error, and the pick never reached the server or other phones.
--
-- Scorekeepers (the creator, or a player in rounds.scorekeeper_ids) enter the scores
-- (migration 20261127000100) and record the wolf's picks, so they may write the games.
-- Widening the UPDATE policy would let them change every column (created_by,
-- scorekeeper_ids, status), so this function changes only games and updated_at.
-- is_scorekeeper() uses auth.uid() internally (migration 20260428000000).
CREATE OR REPLACE FUNCTION public.set_round_games(p_round_id uuid, p_games jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_scorekeeper(p_round_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only the scorekeeper can change the games'
      USING ERRCODE = '42501';
  END IF;

  IF p_games IS NULL OR jsonb_typeof(p_games) <> 'array' THEN
    RAISE EXCEPTION 'games must be a list'
      USING ERRCODE = '22023';
  END IF;

  -- A round's games are a few KB; refuse anything absurd.
  IF octet_length(p_games::text) > 262144 THEN
    RAISE EXCEPTION 'games are too large'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.rounds
     SET games = p_games,
         updated_at = now()
   WHERE id = p_round_id;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.set_round_games(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_round_games(uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_round_games(uuid, jsonb) TO authenticated;
