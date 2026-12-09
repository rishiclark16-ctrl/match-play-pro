-- "Finish round" by a scorekeeper the creator promoted did nothing.
-- The app marked a round complete with a plain UPDATE on public.rounds, and the only
-- UPDATE policy is "Round creator can update" (auth.uid() = created_by, migration
-- 20260201000000). For anyone else RLS filtered the row out, PostgREST answered
-- 200 with zero rows and no error, and the round stayed live on everyone's phone.
--
-- Scorekeepers (the creator, or a player in rounds.scorekeeper_ids) enter the scores
-- (migration 20261127000100), so they may also finish the round. Widening the UPDATE
-- policy would let them change every column (games, created_by, scorekeeper_ids), so
-- finishing goes through this function, which changes only status and updated_at.
-- is_scorekeeper() uses auth.uid() internally (migration 20260428000000).
CREATE OR REPLACE FUNCTION public.finish_round(p_round_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_scorekeeper(p_round_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only the scorekeeper can finish the round'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.rounds
     SET status = 'complete',
         updated_at = now()
   WHERE id = p_round_id;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.finish_round(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finish_round(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.finish_round(uuid) TO authenticated;
