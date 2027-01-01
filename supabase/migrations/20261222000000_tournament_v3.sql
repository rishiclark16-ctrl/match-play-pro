-- Tournaments v3: settings (teams, flights, handicap allowance, skins, contests,
-- Ryder Cup, series, pairings, final results), a tournament feed, and live updates
-- when the organizer changes settings (e.g. a closest-to-the-pin winner).

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(settings) = 'object' AND pg_column_size(settings) <= 65536);

-- Feed: short posts from members. Hidden both ways between blocked users.
CREATE TABLE IF NOT EXISTS public.tournament_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  author_name text NOT NULL DEFAULT '' CHECK (char_length(author_name) <= 80),
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournament_posts_t_idx ON public.tournament_posts(tournament_id, created_at DESC);
ALTER TABLE public.tournament_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read tournament posts" ON public.tournament_posts;
CREATE POLICY "Members read tournament posts" ON public.tournament_posts
  FOR SELECT TO authenticated
  USING (public.is_tournament_member(tournament_id) AND NOT public.is_blocked_with(author_id));
DROP POLICY IF EXISTS "Members post to tournaments" ON public.tournament_posts;
CREATE POLICY "Members post to tournaments" ON public.tournament_posts
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND public.is_tournament_member(tournament_id));
DROP POLICY IF EXISTS "Authors and organizers delete posts" ON public.tournament_posts;
CREATE POLICY "Authors and organizers delete posts" ON public.tournament_posts
  FOR DELETE TO authenticated
  USING (author_id = auth.uid() OR EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = tournament_id AND t.created_by = auth.uid()));

ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('profile', 'watch_party_message', 'round_message', 'round_comment', 'feed_round', 'tournament_post'));

-- Live signal for settings changes and new posts (same private topic as scores).
CREATE OR REPLACE FUNCTION public.broadcast_tournament_meta()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'tournament_posts' THEN
      PERFORM realtime.send(jsonb_build_object('id', NEW.id), 'posts', 'tournament:' || NEW.tournament_id, true);
    ELSE
      PERFORM realtime.send(jsonb_build_object('t', NEW.id), 'scores', 'tournament:' || NEW.id, true);
    END IF;
  EXCEPTION WHEN others THEN NULL;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.broadcast_tournament_meta() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tournaments_live ON public.tournaments;
CREATE TRIGGER tournaments_live AFTER UPDATE ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.broadcast_tournament_meta();
DROP TRIGGER IF EXISTS tournament_posts_live ON public.tournament_posts;
CREATE TRIGGER tournament_posts_live AFTER INSERT ON public.tournament_posts
  FOR EACH ROW EXECUTE FUNCTION public.broadcast_tournament_meta();
