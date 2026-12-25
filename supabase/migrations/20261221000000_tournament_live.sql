-- Tournaments v2: live leaderboard.
-- Players can only read their own group's scores, so the board can't subscribe to
-- other groups' score rows. Instead every score write in a tournament round sends a
-- small private broadcast ("scores", {round_id}) to topic 'tournament:<id>'. Only
-- tournament members may receive it (policy on realtime.messages). The app then
-- refetches the board through get_tournament_board, which does the access check.

CREATE OR REPLACE FUNCTION public.tournament_topic_member(topic text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v uuid;
BEGIN
  IF topic IS NULL OR topic NOT LIKE 'tournament:%' THEN RETURN false; END IF;
  BEGIN v := substring(topic FROM 12)::uuid;
  EXCEPTION WHEN others THEN RETURN false; END;
  RETURN public.is_tournament_member(v);
END;
$$;
REVOKE ALL ON FUNCTION public.tournament_topic_member(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tournament_topic_member(text) TO authenticated;

DROP POLICY IF EXISTS "Tournament members receive live updates" ON realtime.messages;
CREATE POLICY "Tournament members receive live updates" ON realtime.messages
  FOR SELECT TO authenticated
  USING (realtime.messages.extension = 'broadcast' AND public.tournament_topic_member(realtime.topic()));

CREATE OR REPLACE FUNCTION public.broadcast_tournament_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_round uuid; v_t uuid;
BEGIN
  IF TG_TABLE_NAME = 'scores' THEN
    v_round := COALESCE(NEW.round_id, OLD.round_id);
    SELECT tournament_id INTO v_t FROM public.rounds WHERE id = v_round;
  ELSE -- rounds: joined a tournament, or finished
    v_round := NEW.id;
    v_t := COALESCE(NEW.tournament_id, OLD.tournament_id);
  END IF;
  IF v_t IS NOT NULL THEN
    BEGIN
      PERFORM realtime.send(jsonb_build_object('round_id', v_round), 'scores', 'tournament:' || v_t, true);
    EXCEPTION WHEN others THEN NULL; -- never block a score save on the live signal
    END;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.broadcast_tournament_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS scores_tournament_live ON public.scores;
CREATE TRIGGER scores_tournament_live AFTER INSERT OR UPDATE OR DELETE ON public.scores
  FOR EACH ROW EXECUTE FUNCTION public.broadcast_tournament_change();

DROP TRIGGER IF EXISTS rounds_tournament_live ON public.rounds;
CREATE TRIGGER rounds_tournament_live AFTER UPDATE OF tournament_id, status ON public.rounds
  FOR EACH ROW WHEN (NEW.tournament_id IS NOT NULL OR OLD.tournament_id IS NOT NULL)
  EXECUTE FUNCTION public.broadcast_tournament_change();
