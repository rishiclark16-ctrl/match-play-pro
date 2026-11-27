-- send-push used to deliver any title/body to any profile id the caller named.
-- This function returns the subset of p_targets the sender is actually connected to;
-- send-push (service role) drops everyone else.
--
-- Connected means any of:
--   1. a friendship row in either direction that is pending or accepted (friend
--      requests notify someone who isn't a friend yet), and no block either way;
--   2. both are in the same round (as players, or one created it);
--   3. both are in the same golf group (as members, or one owns it);
--   4. watch party: p_round_id is a round the sender plays in, and the target is an
--      accepted friend of one of its players (the "friends teed off" push).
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
