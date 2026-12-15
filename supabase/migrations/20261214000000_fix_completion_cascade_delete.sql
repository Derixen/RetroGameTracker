-- Fix completion deletion during parent game cascades.
-- Preserve account status checks and ownership validation.

CREATE OR REPLACE FUNCTION public.prevent_pending_deletion_completions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    account_id UUID;
    deletion_time TIMESTAMPTZ;
    game_owner UUID;
BEGIN
    account_id := auth.uid();

    IF account_id IS NOT NULL THEN
        -- Lock the user's profile to serialize against deletion.
        SELECT deletion_started_at
        INTO deletion_time
        FROM public.profiles
        WHERE id = account_id
        FOR UPDATE;

        IF deletion_time IS NOT NULL THEN
            RAISE EXCEPTION 'Account is pending deletion';
        END IF;

        -- Check ownership through the parent game.
        SELECT user_id INTO game_owner
        FROM public.games
        WHERE id = CASE
            WHEN TG_OP = 'DELETE' THEN OLD.game_id
            ELSE NEW.game_id
        END;

        -- Allow cascading deletion when the parent is already gone.
        IF TG_OP = 'DELETE' AND NOT FOUND THEN
            RETURN OLD;
        END IF;

        IF game_owner IS DISTINCT FROM account_id THEN
            RAISE EXCEPTION 'Game does not belong to current user';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;