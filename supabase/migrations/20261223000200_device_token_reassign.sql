-- A phone keeps its push token when someone else signs in on it. Apps upsert
-- device_tokens on `token`; if the old account's row is still there (the session
-- expired, so sign-out never deleted it), the update path is refused by
-- device_tokens_own_update and the new account gets no pushes.
-- Holding the token means holding the phone, so the old row is removed first.
CREATE OR REPLACE FUNCTION public.release_device_token()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.profile_id = auth.uid() THEN
    DELETE FROM public.device_tokens WHERE token = NEW.token AND profile_id <> NEW.profile_id;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.release_device_token() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS release_device_token_trigger ON public.device_tokens;
CREATE TRIGGER release_device_token_trigger
  BEFORE INSERT ON public.device_tokens
  FOR EACH ROW EXECUTE FUNCTION public.release_device_token();
