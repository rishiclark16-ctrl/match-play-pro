-- Only scorekeepers (the round creator or someone they promoted) may write scores.
-- Migration 20260201 added "Editors can ..." policies that let any player in a round
-- insert, change or delete anyone's score, though the app only lets scorekeepers
-- enter scores (Scorecard.tsx canEditScores). Policies are OR'd, so those broad ones
-- made the scorekeeper policies meaningless.
DROP POLICY IF EXISTS "Editors can insert scores" ON public.scores;
DROP POLICY IF EXISTS "Editors can update scores" ON public.scores;
DROP POLICY IF EXISTS "Editors can delete scores" ON public.scores;

-- Deleting a round deletes its scores; the creator is a scorekeeper.
DROP POLICY IF EXISTS "Scorekeepers can delete scores" ON public.scores;
CREATE POLICY "Scorekeepers can delete scores"
  ON public.scores FOR DELETE
  USING (is_scorekeeper(round_id, auth.uid()));

-- Updates must stay inside a round the caller keeps score for.
DROP POLICY IF EXISTS "Scorekeepers can update scores" ON public.scores;
CREATE POLICY "Scorekeepers can update scores"
  ON public.scores FOR UPDATE
  USING (is_scorekeeper(round_id, auth.uid()))
  WITH CHECK (is_scorekeeper(round_id, auth.uid()));
