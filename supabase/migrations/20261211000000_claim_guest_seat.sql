-- Invite your group: a golfer the host added by name can claim that seat.
--
-- Joining by code used to make you a spectator only, so guests named on the
-- card never became app users (92% of rounds had one app user). These two
-- functions let someone holding the round's join code see the unclaimed
-- seats and take one. The seat keeps its id, so scores already entered stay.

CREATE OR REPLACE FUNCTION public.list_open_seats(code text)
RETURNS TABLE(round_id uuid, player_id uuid, name text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT p.round_id, p.id, p.name
  FROM public.rounds r
  JOIN public.players p ON p.round_id = r.id
  WHERE auth.uid() IS NOT NULL
    AND r.join_code = upper(trim(code))
    AND r.status <> 'complete'
    AND p.profile_id IS NULL
    AND p.is_ghost = false
  ORDER BY p.order_index;
$$;

CREATE OR REPLACE FUNCTION public.claim_guest_seat(code text, seat uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_round uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000';
  END IF;

  SELECT r.id INTO v_round
  FROM public.rounds r
  WHERE r.join_code = upper(trim(code)) AND r.status <> 'complete';
  IF v_round IS NULL THEN
    RAISE EXCEPTION 'round not found' USING ERRCODE = 'P0002';
  END IF;

  -- Already playing in this round: nothing to claim, just open it.
  IF EXISTS (SELECT 1 FROM public.players WHERE round_id = v_round AND profile_id = auth.uid()) THEN
    RETURN v_round;
  END IF;

  UPDATE public.players
  SET profile_id = auth.uid()
  WHERE id = seat
    AND round_id = v_round
    AND profile_id IS NULL
    AND is_ghost = false;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'seat taken' USING ERRCODE = 'P0001';
  END IF;

  RETURN v_round;
END;
$$;

REVOKE ALL ON FUNCTION public.list_open_seats(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_guest_seat(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_open_seats(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_seat(text, uuid) TO authenticated;
