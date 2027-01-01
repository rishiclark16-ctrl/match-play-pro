-- Three access fixes. Safe for app builds already installed: none of them stop working,
-- but builds older than this change can't find friends by email or phone until they update.
--
-- 1. Contact details (email, phone, PayPal email, old push token) move from profiles, which
--    every signed-in user can read, to profile_contacts, which only the owner can read.
-- 2. A friend request can only be created as pending, and only its recipient can accept it.
-- 3. Group money can only be written by people in the group, about people in the group.

-- Give up rather than queue behind a busy table and hold up the app.
SET LOCAL lock_timeout = '5s';

-- ---------------------------------------------------------------------------
-- 1. Private contact details
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_contacts (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text,
  phone text,
  paypal_email text,
  push_token text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profile_contacts_email_idx ON public.profile_contacts (email);
CREATE INDEX IF NOT EXISTS profile_contacts_phone_idx ON public.profile_contacts (phone);
CREATE INDEX IF NOT EXISTS profile_contacts_phone_end_idx ON public.profile_contacts (right(phone, 8));

ALTER TABLE public.profile_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_contacts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profile_contacts TO authenticated;
GRANT ALL ON public.profile_contacts TO service_role;

CREATE POLICY "Users can read their own contact details"
  ON public.profile_contacts FOR SELECT TO authenticated USING (profile_id = auth.uid());
CREATE POLICY "Users can add their own contact details"
  ON public.profile_contacts FOR INSERT TO authenticated WITH CHECK (profile_id = auth.uid());
CREATE POLICY "Users can change their own contact details"
  ON public.profile_contacts FOR UPDATE TO authenticated
  USING (profile_id = auth.uid()) WITH CHECK (profile_id = auth.uid());

-- Same clean-up as normalize_profile_fields().
CREATE OR REPLACE FUNCTION public.normalize_profile_contacts()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.email := nullif(lower(trim(NEW.email)), '');
  NEW.phone := nullif(regexp_replace(coalesce(NEW.phone, ''), '\D', '', 'g'), '');
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER normalize_profile_contacts_trigger
  BEFORE INSERT OR UPDATE ON public.profile_contacts
  FOR EACH ROW EXECUTE FUNCTION public.normalize_profile_contacts();

-- Older app builds and handle_new_user() still write these columns on profiles. Move
-- whatever they write and empty the public row in the same transaction, so nobody else
-- ever sees it. This runs AFTER the write on purpose: the app that saved it still gets its
-- own value back. (Older builds auto-save in a loop if a saved phone comes back blank.)
-- An empty value is ignored, because an older build sends blanks when it can no longer
-- read the saved ones.
CREATE OR REPLACE FUNCTION public.move_profile_contacts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  INSERT INTO public.profile_contacts AS c (profile_id, email, phone, paypal_email, push_token)
  VALUES (NEW.id, NEW.email, NEW.phone, NEW.paypal_email, NEW.push_token)
  ON CONFLICT (profile_id) DO UPDATE SET
    email = coalesce(EXCLUDED.email, c.email),
    phone = coalesce(EXCLUDED.phone, c.phone),
    paypal_email = coalesce(EXCLUDED.paypal_email, c.paypal_email),
    push_token = coalesce(EXCLUDED.push_token, c.push_token);
  UPDATE public.profiles SET email = NULL, phone = NULL, paypal_email = NULL, push_token = NULL
  WHERE id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.move_profile_contacts() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER move_profile_contacts_trigger
  AFTER INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  WHEN (num_nonnulls(NEW.email, NEW.phone, NEW.paypal_email, NEW.push_token) > 0)
  EXECUTE FUNCTION public.move_profile_contacts();

-- Move what is there today: touching each row fires the trigger above.
UPDATE public.profiles SET email = email
WHERE num_nonnulls(email, phone, paypal_email, push_token) > 0;

-- How many emails and phones each person has looked up today, so the function below can't
-- be used to trawl through numbers. No policies: only the function touches it.
CREATE TABLE IF NOT EXISTS public.contact_lookup_usage (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL,
  lookups integer NOT NULL
);
ALTER TABLE public.contact_lookup_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_lookup_usage FROM PUBLIC, anon, authenticated;

-- Find people by an exact email or phone the caller already has. Returns the caller's own
-- input back, never the stored details. A phone also matches when only one side has the
-- country code: leading zeros are dropped, then the longer number may have up to three more
-- digits in front (07911 123456 = +44 7911 123456). Two different country codes never match.
CREATE OR REPLACE FUNCTION public.find_profiles_by_contact(p_emails text[], p_phones text[])
RETURNS TABLE (id uuid, full_name text, avatar_url text, handicap numeric, friend_code text,
               matched_email text, matched_phone text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  asked integer := coalesce(cardinality(p_emails), 0) + coalesce(cardinality(p_phones), 0);
  used integer;
BEGIN
  IF auth.uid() IS NULL OR asked = 0 THEN RETURN; END IF;
  IF coalesce(cardinality(p_emails), 0) > 500 OR coalesce(cardinality(p_phones), 0) > 500 THEN
    RAISE EXCEPTION 'Too many contacts in one request' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.contact_lookup_usage AS u (profile_id, day, lookups)
  VALUES (auth.uid(), current_date, asked)
  ON CONFLICT (profile_id) DO UPDATE SET
    lookups = CASE WHEN u.day = current_date THEN u.lookups + asked ELSE asked END,
    day = current_date
  RETURNING u.lookups INTO used;
  IF used > 10000 THEN
    RAISE EXCEPTION 'Too many contact lookups today' USING ERRCODE = '54000';
  END IF;
  RETURN QUERY
  WITH hits AS (
    SELECT c.profile_id, e.v AS hit_email, NULL::text AS hit_phone
    FROM (SELECT DISTINCT unnest(p_emails) AS v) e
    JOIN public.profile_contacts c ON c.email = lower(trim(e.v))
    UNION
    SELECT c.profile_id, NULL, n.v
    FROM (SELECT d.v, ltrim(regexp_replace(d.v, '\D', '', 'g'), '0') AS digits
          FROM (SELECT DISTINCT unnest(p_phones) AS v) d) n
    JOIN public.profile_contacts c ON right(c.phone, 8) = right(n.digits, 8)
    CROSS JOIN LATERAL (SELECT ltrim(c.phone, '0') AS digits) s
    WHERE length(n.digits) >= 8 AND length(s.digits) >= 8
      AND abs(length(n.digits) - length(s.digits)) <= 3
      AND right(n.digits, least(length(n.digits), length(s.digits)))
        = right(s.digits, least(length(n.digits), length(s.digits)))
  )
  SELECT p.id, p.full_name, p.avatar_url, p.handicap, p.friend_code, h.hit_email, h.hit_phone
  FROM hits h JOIN public.profiles p ON p.id = h.profile_id
  WHERE p.id <> auth.uid() AND NOT public.is_blocked_with(p.id);
END;
$$;
REVOKE ALL ON FUNCTION public.find_profiles_by_contact(text[], text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_profiles_by_contact(text[], text[]) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Friend requests need the other person's yes
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create friend requests" ON public.friendships;
CREATE POLICY "Users can create friend requests"
  ON public.friendships FOR INSERT
  WITH CHECK (auth.uid() = user_id AND user_id <> friend_id AND status = 'pending'
              AND NOT public.is_blocked_with(friend_id));

DROP POLICY IF EXISTS "Users can update own friendships" ON public.friendships;
CREATE POLICY "Recipients can accept friend requests"
  ON public.friendships FOR UPDATE
  USING (auth.uid() = friend_id AND status = 'pending')
  WITH CHECK (auth.uid() = friend_id AND status = 'accepted');

-- Without this a recipient could swap in someone else as the sender while accepting.
REVOKE UPDATE ON public.friendships FROM anon, authenticated;
GRANT UPDATE (status, accepted_at) ON public.friendships TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Group money
-- ---------------------------------------------------------------------------
-- Owner, member, or already on the tab (someone who left can still be settled up with).
CREATE OR REPLACE FUNCTION public.is_on_group_tab(p_group_id uuid, p_profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (public.is_group_owner(p_group_id, auth.uid()) OR public.is_group_member(p_group_id, auth.uid()))
    AND (EXISTS (SELECT 1 FROM public.golf_groups g WHERE g.id = p_group_id AND g.owner_id = p_profile_id)
      OR EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = p_group_id AND m.profile_id = p_profile_id)
      OR EXISTS (SELECT 1 FROM public.group_ledger_entries e WHERE e.group_id = p_group_id AND e.profile_id = p_profile_id));
$$;
-- The group's owner, or the round's creator if they are in the group.
CREATE OR REPLACE FUNCTION public.can_write_group_tab(p_group_id uuid, p_round_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_group_owner(p_group_id, auth.uid())
    OR (public.is_group_member(p_group_id, auth.uid()) AND public.is_round_creator(p_round_id, auth.uid()));
$$;
-- A round posted to a tab can include a guest from outside the group.
CREATE OR REPLACE FUNCTION public.is_in_round(p_round_id uuid, p_profile_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_round_access(p_round_id, auth.uid())
    AND EXISTS (SELECT 1 FROM public.players WHERE round_id = p_round_id AND profile_id = p_profile_id);
$$;
REVOKE ALL ON FUNCTION public.is_on_group_tab(uuid, uuid), public.can_write_group_tab(uuid, uuid),
  public.is_in_round(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_on_group_tab(uuid, uuid), public.can_write_group_tab(uuid, uuid),
  public.is_in_round(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "group_ledger_entries_insert" ON public.group_ledger_entries;
CREATE POLICY "group_ledger_entries_insert" ON public.group_ledger_entries FOR INSERT TO authenticated
  WITH CHECK (public.can_write_group_tab(group_id, round_id)
    AND (public.is_on_group_tab(group_id, profile_id) OR public.is_in_round(round_id, profile_id)));

DROP POLICY IF EXISTS "group_ledger_entries_update" ON public.group_ledger_entries;
CREATE POLICY "group_ledger_entries_update" ON public.group_ledger_entries FOR UPDATE TO authenticated
  USING (public.can_write_group_tab(group_id, round_id))
  WITH CHECK (public.can_write_group_tab(group_id, round_id)
    AND (public.is_on_group_tab(group_id, profile_id) OR public.is_in_round(round_id, profile_id)));

DROP POLICY IF EXISTS "group_ledger_entries_delete" ON public.group_ledger_entries;
CREATE POLICY "group_ledger_entries_delete" ON public.group_ledger_entries FOR DELETE TO authenticated
  USING (public.can_write_group_tab(group_id, round_id));

DROP POLICY IF EXISTS "group_settlements_insert" ON public.group_settlements;
CREATE POLICY "group_settlements_insert" ON public.group_settlements FOR INSERT TO authenticated
  WITH CHECK ((from_profile_id = auth.uid() OR public.is_group_owner(group_id, auth.uid()))
    AND public.is_on_group_tab(group_id, from_profile_id)
    AND public.is_on_group_tab(group_id, to_profile_id));

-- The table was empty in production on 2027-01-01, so these can't fail on old rows.
ALTER TABLE public.group_settlements
  ADD CONSTRAINT group_settlements_amount_positive CHECK (amount > 0),
  ADD CONSTRAINT group_settlements_two_people CHECK (from_profile_id <> to_profile_id);

-- To undo part 1: drop move_profile_contacts_trigger, then copy email, phone, paypal_email and
-- push_token from profile_contacts back onto profiles.
