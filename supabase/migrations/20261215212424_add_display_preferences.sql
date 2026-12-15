ALTER TABLE public.games
ADD COLUMN display_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.user_platforms
ADD COLUMN display_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.games
ADD CONSTRAINT games_display_preferences_check
CHECK (jsonb_typeof(display_preferences) = 'object');

ALTER TABLE public.user_platforms
ADD CONSTRAINT user_platforms_display_preferences_check
CHECK (jsonb_typeof(display_preferences) = 'object');