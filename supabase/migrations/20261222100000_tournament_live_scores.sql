-- Tournament live updates carry the score itself, so the board patches one row instead
-- of refetching every group's scores on every putt (80 players = ~1,400 score rows).
-- Receivers are tournament members only (policy from 20261221000000), and members can
-- already read every tournament score through get_tournament_board, so nothing new leaks.
-- Messages without a score (rounds joining or finishing) still mean "refetch".

CREATE OR REPLACE FUNCTION public.broadcast_tournament_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_round uuid; v_t uuid; v_payload jsonb; r record;
BEGIN
  IF TG_TABLE_NAME = 'scores' THEN
    IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
    v_round := r.round_id;
    SELECT tournament_id INTO v_t FROM public.rounds WHERE id = v_round;
    v_payload := jsonb_build_object('round_id', v_round, 'op', TG_OP, 'id', r.id,
      'player_id', r.player_id, 'hole_number', r.hole_number,
      'strokes', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE r.strokes END);
  ELSE -- rounds: joined a tournament, or finished
    v_round := NEW.id;
    v_t := COALESCE(NEW.tournament_id, OLD.tournament_id);
    v_payload := jsonb_build_object('round_id', v_round);
  END IF;
  IF v_t IS NOT NULL THEN
    BEGIN
      PERFORM realtime.send(v_payload, 'scores', 'tournament:' || v_t, true);
    EXCEPTION WHEN others THEN NULL; -- never block a score save on the live signal
    END;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.broadcast_tournament_change() FROM PUBLIC, anon, authenticated;
