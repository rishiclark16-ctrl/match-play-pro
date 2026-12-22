-- Avatar uploads use upsert: true (web and native). Supabase Storage needs
-- SELECT as well as INSERT and UPDATE for an upsert, and the only SELECT policy
-- on storage.objects was dropped in 20260427100000. This one lets a user read
-- only the rows in their own folder, so the bucket still can't be listed by
-- others. Public URLs don't use it.
DROP POLICY IF EXISTS "Users can read own avatar" ON storage.objects;
CREATE POLICY "Users can read own avatar" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
