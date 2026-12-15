GRANT UPDATE (display_preferences)
ON public.user_platforms
TO authenticated;

CREATE POLICY "Users can update own platform preferences"
ON public.user_platforms
FOR UPDATE
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);