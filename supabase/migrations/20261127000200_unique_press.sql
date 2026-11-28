-- Every phone in a round ran the Nassau auto-press check, so the same press could be
-- inserted once per phone and paid several times. One press per round, start hole and
-- player. (No duplicates existed when this was applied.) The app also runs the check
-- only on the round creator's phone and treats a duplicate insert as already done.
CREATE UNIQUE INDEX IF NOT EXISTS presses_round_hole_player_key
  ON public.presses (round_id, start_hole, initiated_by) NULLS NOT DISTINCT;
