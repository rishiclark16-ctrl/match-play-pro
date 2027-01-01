-- Creating a tournament always failed (42501): the insert returns the row, which
-- must pass the SELECT policy, and is_tournament_member() can't see a row inserted
-- in the same statement. Let the creator read their own tournament directly.
DROP POLICY IF EXISTS "Members can view tournaments" ON public.tournaments;
CREATE POLICY "Members can view tournaments" ON public.tournaments
  FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR public.is_tournament_member(id));
