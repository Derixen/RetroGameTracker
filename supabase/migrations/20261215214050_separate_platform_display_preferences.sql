DROP POLICY "Users can update own platform preferences"
ON public.user_platforms;

REVOKE UPDATE (display_preferences)
ON public.user_platforms
FROM authenticated;

ALTER TABLE public.user_platforms
DROP COLUMN display_preferences;

CREATE TABLE public.platform_display_preferences (
  user_id uuid NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,

  platform_id bigint NOT NULL
    REFERENCES public.platforms(id) ON DELETE CASCADE,

  display_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,

  PRIMARY KEY (user_id, platform_id),

  CHECK (jsonb_typeof(display_preferences) = 'object')
);

ALTER TABLE public.platform_display_preferences
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_display_preferences
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE
ON public.platform_display_preferences
TO authenticated;

GRANT ALL ON public.platform_display_preferences
TO service_role;

CREATE POLICY "Users can manage own platform display preferences"
ON public.platform_display_preferences
FOR ALL
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);