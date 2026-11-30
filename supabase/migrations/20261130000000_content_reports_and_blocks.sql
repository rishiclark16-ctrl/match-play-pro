-- Report and block (App Review Guideline 1.2, user-generated content).
--
-- MATCH has social features (friends, feed, public profiles, watch-party chat,
-- round chat, round comments), so a user must be able to report offensive content,
-- block abusive users, and the owner must be able to act on reports.
--
--   content_reports  one row per (reporter, thing reported). Users can file and read
--                    their own reports; review happens in the dashboard with the
--                    service role (status open -> reviewed / actioned).
--   user_blocks      one row per (blocker, blocked). Private to the blocker: the
--                    blocked person can't list who blocked them. The app hides the
--                    blocked person's messages, comments, feed rounds and profile.
--
-- Blocks are also enforced server-side where the blocked person could otherwise
-- reach the blocker: push notifications (push_allowed_recipients) and new friend
-- requests (friendships INSERT policy).

-- ---------------------------------------------------------------------------
-- content_reports
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('profile', 'watch_party_message', 'round_message', 'round_comment', 'feed_round')),
  -- text, not uuid: the id of whatever was reported (a message id, a round id, a profile id).
  target_id text NOT NULL CHECK (char_length(target_id) BETWEEN 1 AND 100),
  -- The author/owner of the reported content, when known. No FK: a report must
  -- survive the reported account being deleted, so the owner keeps the record.
  target_user_id uuid NULL,
  reason text NOT NULL CHECK (reason IN ('harassment', 'hate', 'sexual', 'spam', 'violence', 'other')),
  details text NULL CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'actioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Reporting the same thing twice is a no-op (the app treats 23505 as "already reported").
  UNIQUE (reporter_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS content_reports_open_idx
  ON public.content_reports (created_at DESC) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS content_reports_target_user_idx
  ON public.content_reports (target_user_id);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can file reports" ON public.content_reports;
CREATE POLICY "Users can file reports"
ON public.content_reports FOR INSERT TO authenticated
WITH CHECK (reporter_id = auth.uid() AND status = 'open');

DROP POLICY IF EXISTS "Users can see their own reports" ON public.content_reports;
CREATE POLICY "Users can see their own reports"
ON public.content_reports FOR SELECT TO authenticated
USING (reporter_id = auth.uid());

-- No UPDATE/DELETE policies: users can't edit or withdraw a report, and can't change
-- its status. The owner reviews with the service role (bypasses RLS).

-- ---------------------------------------------------------------------------
-- user_blocks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

-- Lookups "who blocked X" for the push / friend-request checks below.
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks (blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can see who they blocked" ON public.user_blocks;
CREATE POLICY "Users can see who they blocked"
ON public.user_blocks FOR SELECT TO authenticated
USING (blocker_id = auth.uid());

DROP POLICY IF EXISTS "Users can block" ON public.user_blocks;
CREATE POLICY "Users can block"
ON public.user_blocks FOR INSERT TO authenticated
WITH CHECK (blocker_id = auth.uid());

DROP POLICY IF EXISTS "Users can unblock" ON public.user_blocks;
CREATE POLICY "Users can unblock"
ON public.user_blocks FOR DELETE TO authenticated
USING (blocker_id = auth.uid());

-- ---------------------------------------------------------------------------
-- is_blocked_with: is there a block either way between the caller and p_other?
-- SECURITY DEFINER because the blocked person can't read the blocker's row.
-- Pinned to auth.uid() (no user parameter), so a caller can only ask about
-- themselves; it reveals no more than a refused friend request would.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_blocked_with(p_other uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_blocks b
    WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p_other)
       OR (b.blocker_id = p_other AND b.blocked_id = auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_blocked_with(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked_with(uuid) TO authenticated;

-- A blocked person can't send the blocker a friend request (and vice versa until
-- unblocked). Same check as before plus the block test.
DROP POLICY IF EXISTS "Users can create friend requests" ON public.friendships;
CREATE POLICY "Users can create friend requests"
ON public.friendships FOR INSERT
WITH CHECK (auth.uid() = user_id AND NOT public.is_blocked_with(friend_id));

-- ---------------------------------------------------------------------------
-- push_allowed_recipients: copied from 20261127000000_push_recipient_check.sql,
-- with user_blocks added to the "blocked" set. A target who blocked the sender,
-- or whom the sender blocked, never receives the sender's push.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.push_allowed_recipients(
  p_sender uuid,
  p_targets uuid[],
  p_round_id uuid DEFAULT NULL
)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH t AS (SELECT DISTINCT unnest(p_targets) AS id),
  blocked AS (
    SELECT CASE WHEN f.user_id = p_sender THEN f.friend_id ELSE f.user_id END AS id
    FROM friendships f
    WHERE f.status = 'blocked' AND (f.user_id = p_sender OR f.friend_id = p_sender)
    UNION
    SELECT CASE WHEN b.blocker_id = p_sender THEN b.blocked_id ELSE b.blocker_id END AS id
    FROM user_blocks b
    WHERE b.blocker_id = p_sender OR b.blocked_id = p_sender
  ),
  my_rounds AS (
    SELECT p.round_id FROM players p WHERE p.profile_id = p_sender
    UNION
    SELECT r.id FROM rounds r WHERE r.created_by = p_sender
  ),
  my_groups AS (
    SELECT gm.group_id FROM group_members gm WHERE gm.profile_id = p_sender
    UNION
    SELECT g.id FROM golf_groups g WHERE g.owner_id = p_sender
  )
  SELECT t.id FROM t
  WHERE t.id <> p_sender
    AND t.id NOT IN (SELECT id FROM blocked)
    AND (
      EXISTS (
        SELECT 1 FROM friendships f
        WHERE f.status IN ('pending', 'accepted')
          AND ((f.user_id = p_sender AND f.friend_id = t.id) OR (f.user_id = t.id AND f.friend_id = p_sender))
      )
      OR EXISTS (
        SELECT 1 FROM my_rounds mr
        WHERE EXISTS (SELECT 1 FROM players p WHERE p.round_id = mr.round_id AND p.profile_id = t.id)
           OR EXISTS (SELECT 1 FROM rounds r WHERE r.id = mr.round_id AND r.created_by = t.id)
      )
      OR EXISTS (
        SELECT 1 FROM my_groups mg
        WHERE EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = mg.group_id AND gm.profile_id = t.id)
           OR EXISTS (SELECT 1 FROM golf_groups g WHERE g.id = mg.group_id AND g.owner_id = t.id)
      )
      OR (
        p_round_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM players p WHERE p.round_id = p_round_id AND p.profile_id = p_sender)
        AND EXISTS (
          SELECT 1 FROM players pl
          JOIN friendships f ON f.status = 'accepted'
            AND ((f.user_id = pl.profile_id AND f.friend_id = t.id) OR (f.friend_id = pl.profile_id AND f.user_id = t.id))
          WHERE pl.round_id = p_round_id AND pl.profile_id IS NOT NULL
        )
      )
    );
$$;

-- Only the edge function (service role) may call it; it takes an arbitrary sender.
REVOKE ALL ON FUNCTION public.push_allowed_recipients(uuid, uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_allowed_recipients(uuid, uuid[], uuid) TO service_role;
