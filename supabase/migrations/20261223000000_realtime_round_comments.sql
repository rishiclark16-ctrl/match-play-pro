-- Native comment threads subscribe to postgres_changes on round_comments
-- (features/round-social/ThreadScreen), but the table is not in the realtime
-- publication, so another person's comment only appears after a reload.
-- RLS (rc_select) still decides who receives the rows.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'round_comments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.round_comments;
  END IF;
END $$;
