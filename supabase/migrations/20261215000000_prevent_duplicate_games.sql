CREATE UNIQUE INDEX games_user_platform_title_unique
ON public.games (
    user_id,
    platform_id,
    LOWER(TRIM(title))
);