


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';

-- Restrict automatic privileges before creating application objects.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
IN SCHEMA public
REVOKE ALL ON TABLES
FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
IN SCHEMA public
REVOKE ALL ON SEQUENCES
FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
IN SCHEMA public
REVOKE ALL ON FUNCTIONS
FROM anon, authenticated;



CREATE OR REPLACE FUNCTION "public"."check_contact_rate_limit"("p_visitor_hash" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_count INTEGER;
BEGIN
  IF p_visitor_hash IS NULL
     OR length(p_visitor_hash) <> 64
     OR p_visitor_hash !~ '^[0-9a-f]{64}$'
  THEN
    RETURN FALSE;
  END IF;

  -- Serialize requests for the same visitor.
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_visitor_hash, 0)
  );

  SELECT count(*)
  INTO v_count
  FROM public.contact_rate_limits
  WHERE visitor_hash = p_visitor_hash
    AND created_at > now() - INTERVAL '1 hour';

  IF v_count >= 3 THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.contact_rate_limits (
    visitor_hash
  )
  VALUES (
    p_visitor_hash
  );

  RETURN TRUE;
END;
$_$;


ALTER FUNCTION "public"."check_contact_rate_limit"("p_visitor_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_igdb_rate_limit"("p_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_count INTEGER;
BEGIN
    INSERT INTO public.igdb_rate_limits AS rl (
        user_id,
        window_start,
        request_count
    )
    VALUES (p_user_id, now(), 1)
    ON CONFLICT (user_id)
    DO UPDATE SET
        window_start = CASE
            WHEN rl.window_start <= now() - INTERVAL '1 minute'
            THEN now()
            ELSE rl.window_start
        END,
        request_count = CASE
            WHEN rl.window_start <= now() - INTERVAL '1 minute'
            THEN 1
            ELSE rl.request_count + 1
        END
    RETURNING request_count INTO v_count;

    RETURN v_count <= 30;
END;
$$;


ALTER FUNCTION "public"."check_igdb_rate_limit"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_registration_enabled"("event" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  registration_allowed boolean;
BEGIN
  SELECT value INTO registration_allowed
  FROM public.site_settings
  WHERE key = 'registration_enabled';

  IF registration_allowed IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'New registrations are temporarily disabled.'
      )
    );
  END IF;

  RETURN event;
END;
$$;


ALTER FUNCTION "public"."check_registration_enabled"("event" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_user_collection"("target_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    target_role TEXT;
BEGIN
    SELECT role INTO target_role
    FROM public.profiles
    WHERE id = target_user_id
    FOR UPDATE;

    IF target_role IS DISTINCT FROM 'user' THEN
        RAISE EXCEPTION 'Only regular user accounts may be deleted';
    END IF;

    -- Preserve the original deletion timestamp on retries.
    UPDATE public.profiles
    SET deletion_started_at = COALESCE(
        deletion_started_at,
        NOW()
    )
    WHERE id = target_user_id;

    DELETE FROM public.games
    WHERE user_id = target_user_id;

    DELETE FROM public.series
    WHERE user_id = target_user_id;
END;
$$;


ALTER FUNCTION "public"."delete_user_collection"("target_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_daily_login_stats"() RETURNS TABLE("login_date" "date", "total_signins" bigint, "unique_users" bigint)
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
    SELECT
        (signed_in_at AT TIME ZONE 'UTC')::DATE AS login_date,
        COUNT(*) AS total_signins,
        COUNT(DISTINCT user_id) AS unique_users
    FROM public.login_activity
    WHERE signed_in_at >= NOW() - INTERVAL '30 days'
    GROUP BY 1
    ORDER BY 1;
$$;


ALTER FUNCTION "public"."get_daily_login_stats"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  INSERT INTO public.profiles (id, role)
  VALUES (NEW.id, 'user')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_account_active"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = (SELECT auth.uid())
          AND deletion_started_at IS NULL
    );
$$;


ALTER FUNCTION "public"."is_account_active"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = (SELECT auth.uid())
          AND role = 'admin'
          AND deletion_started_at IS NULL
    );
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_pending_deletion_completions"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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


ALTER FUNCTION "public"."prevent_pending_deletion_completions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_pending_deletion_login_activity"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    deletion_time TIMESTAMPTZ;
BEGIN
    -- Serialize inserts against account deletion.
    SELECT deletion_started_at
    INTO deletion_time
    FROM public.profiles
    WHERE id = NEW.user_id
    FOR UPDATE;

    IF NOT FOUND OR deletion_time IS NOT NULL THEN
        RAISE EXCEPTION 'Account is pending deletion or does not exist';
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."prevent_pending_deletion_login_activity"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_pending_deletion_writes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    account_id UUID;
    deletion_time TIMESTAMPTZ;
BEGIN
    account_id := auth.uid();

    IF account_id IS NOT NULL THEN
        SELECT deletion_started_at
        INTO deletion_time
        FROM public.profiles
        WHERE id = account_id
        FOR UPDATE;

        IF deletion_time IS NOT NULL THEN
            RAISE EXCEPTION 'Account is pending deletion';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."prevent_pending_deletion_writes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_pending_deletion_role"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
    IF OLD.deletion_started_at IS NOT NULL
       AND NEW.role IS DISTINCT FROM OLD.role
    THEN
        RAISE EXCEPTION
            'Cannot change the role of an account pending deletion';
    END IF;

    IF OLD.deletion_started_at IS NOT NULL
       AND NEW.deletion_started_at IS NULL
    THEN
        RAISE EXCEPTION
            'Cannot clear deletion status through a normal update';
    END IF;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."protect_pending_deletion_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reserve_account_deletion_attempt"("target_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    attempt RECORD;
    v_now TIMESTAMPTZ := now();
BEGIN
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(target_user_id::text, 0)
    );

    SELECT failed_attempts, first_failed_at, locked_until
    INTO attempt
    FROM public.account_deletion_attempts
    WHERE user_id = target_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO public.account_deletion_attempts
            (user_id, failed_attempts, first_failed_at)
        VALUES (target_user_id, 1, v_now);

        RETURN TRUE;
    END IF;

    IF attempt.locked_until > v_now THEN
        RETURN FALSE;
    END IF;

    IF attempt.locked_until IS NOT NULL
       OR attempt.first_failed_at <= v_now - INTERVAL '15 minutes'
    THEN
        UPDATE public.account_deletion_attempts
        SET failed_attempts = 1,
            first_failed_at = v_now,
            locked_until = NULL
        WHERE user_id = target_user_id;

        RETURN TRUE;
    END IF;

    IF attempt.failed_attempts >= 5 THEN
        RETURN FALSE;
    END IF;

    UPDATE public.account_deletion_attempts
    SET failed_attempts = attempt.failed_attempts + 1,
        locked_until = CASE
            WHEN attempt.failed_attempts + 1 >= 5
            THEN v_now + INTERVAL '15 minutes'
            ELSE NULL
        END
    WHERE user_id = target_user_id;

    RETURN TRUE;
END;
$$;


ALTER FUNCTION "public"."reserve_account_deletion_attempt"("target_user_id" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."account_deletion_attempts" (
    "user_id" "uuid" NOT NULL,
    "failed_attempts" integer DEFAULT 0 NOT NULL,
    "first_failed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "locked_until" timestamp with time zone
);


ALTER TABLE "public"."account_deletion_attempts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."console_models" (
    "id" bigint NOT NULL,
    "platform_id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "model_name" "text" NOT NULL,
    "model_number" "text",
    "ownership_status" "text" DEFAULT 'owned'::"text" NOT NULL,
    "condition" "text",
    "image_url" "text",
    "image_path" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "console_models_condition_check" CHECK (("condition" = ANY (ARRAY['New'::"text", 'Excellent'::"text", 'Good'::"text", 'Fair'::"text", 'For parts'::"text"]))),
    CONSTRAINT "console_models_ownership_status_check" CHECK (("ownership_status" = ANY (ARRAY['owned'::"text", 'wishlist'::"text", 'previously_owned'::"text"])))
);


ALTER TABLE "public"."console_models" OWNER TO "postgres";


ALTER TABLE "public"."console_models" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."console_models_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."contact_rate_limits" (
    "id" bigint NOT NULL,
    "visitor_hash" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."contact_rate_limits" OWNER TO "postgres";


ALTER TABLE "public"."contact_rate_limits" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."contact_rate_limits_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."game_achievements" (
    "id" bigint NOT NULL,
    "game_id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "achievement_id" "text" NOT NULL,
    "earned_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."game_achievements" OWNER TO "postgres";


ALTER TABLE "public"."game_achievements" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."game_achievements_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."game_completions" (
    "id" bigint NOT NULL,
    "game_id" bigint NOT NULL,
    "completed_year" smallint NOT NULL,
    "completed_month" smallint,
    "completed_day" smallint,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completion_time_seconds" integer,
    CONSTRAINT "day_requires_month" CHECK ((("completed_day" IS NULL) OR ("completed_month" IS NOT NULL))),
    CONSTRAINT "game_completions_completion_time_seconds_check" CHECK (("completion_time_seconds" >= 0)),
    CONSTRAINT "valid_completion_date" CHECK ((("completed_month" IS NULL) OR ("completed_day" IS NULL) OR ((EXTRACT("year" FROM "make_date"(("completed_year")::integer, ("completed_month")::integer, 1)) = ("completed_year")::numeric) AND (("completed_day")::numeric <= EXTRACT("day" FROM ("make_date"(("completed_year")::integer, ("completed_month")::integer, 1) + '1 mon -1 days'::interval)))))),
    CONSTRAINT "valid_completion_day" CHECK ((("completed_day" IS NULL) OR (("completed_day" >= 1) AND ("completed_day" <= 31)))),
    CONSTRAINT "valid_completion_month" CHECK ((("completed_month" IS NULL) OR (("completed_month" >= 1) AND ("completed_month" <= 12)))),
    CONSTRAINT "valid_completion_year" CHECK ((("completed_year" >= 1970) AND ("completed_year" <= 2100)))
);


ALTER TABLE "public"."game_completions" OWNER TO "postgres";


ALTER TABLE "public"."game_completions" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."game_completions_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."game_links" (
    "id" bigint NOT NULL,
    "game_id" bigint NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "name" "text" NOT NULL,
    "url" "text" NOT NULL,
    "category" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "game_links_name_not_empty" CHECK (("length"(TRIM(BOTH FROM "name")) > 0)),
    CONSTRAINT "game_links_url_valid" CHECK (("url" ~* '^https?://[^[:space:]]+$'::"text"))
);


ALTER TABLE "public"."game_links" OWNER TO "postgres";


ALTER TABLE "public"."game_links" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."game_links_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."game_memories" (
    "id" bigint NOT NULL,
    "game_id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "memory" "text" NOT NULL,
    "played_year" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "image_path" "text",
    CONSTRAINT "game_memories_memory_check" CHECK (("length"(TRIM(BOTH FROM "memory")) > 0)),
    CONSTRAINT "game_memories_played_year_check" CHECK ((("played_year" >= 1970) AND ("played_year" <= 2100)))
);


ALTER TABLE "public"."game_memories" OWNER TO "postgres";


ALTER TABLE "public"."game_memories" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."game_memories_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."games" (
    "id" bigint NOT NULL,
    "title" "text" NOT NULL,
    "platform_id" bigint NOT NULL,
    "release_year" integer,
    "genre" "text",
    "developer" "text",
    "cover_url" "text",
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "series_id" bigint,
    "favorite" boolean DEFAULT false NOT NULL,
    "completed" boolean DEFAULT false NOT NULL,
    "in_progress" boolean DEFAULT false NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "music_url" "text",
    "walkthrough_url" "text"
);


ALTER TABLE "public"."games" OWNER TO "postgres";


ALTER TABLE "public"."games" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."games_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."igdb_rate_limits" (
    "user_id" "uuid" NOT NULL,
    "window_start" timestamp with time zone DEFAULT "now"() NOT NULL,
    "request_count" integer DEFAULT 1 NOT NULL,
    CONSTRAINT "igdb_rate_limits_request_count_check" CHECK (("request_count" >= 0))
);


ALTER TABLE "public"."igdb_rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."login_activity" (
    "id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "signed_in_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."login_activity" OWNER TO "postgres";


ALTER TABLE "public"."login_activity" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."login_activity_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."platforms" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "manufacturer" "text",
    "release_year" integer,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "image_url" "text",
    "igdb_id" integer
);


ALTER TABLE "public"."platforms" OWNER TO "postgres";


ALTER TABLE "public"."platforms" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."platforms_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'user'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "deletion_started_at" timestamp with time zone,
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['user'::"text", 'admin'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."series" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "image_path" "text"
);


ALTER TABLE "public"."series" OWNER TO "postgres";


ALTER TABLE "public"."series" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."series_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."site_settings" (
    "key" "text" NOT NULL,
    "value" boolean NOT NULL
);


ALTER TABLE "public"."site_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_platforms" (
    "id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "platform_id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_platforms" OWNER TO "postgres";


ALTER TABLE "public"."user_platforms" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."user_platforms_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."websites" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "url" "text" NOT NULL,
    "category" "text" NOT NULL,
    "description" "text",
    "description_hu" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_visible" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "image_path" "text",
    CONSTRAINT "websites_url_check" CHECK (("url" ~* '^https://'::"text"))
);


ALTER TABLE "public"."websites" OWNER TO "postgres";


ALTER TABLE "public"."websites" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."websites_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



ALTER TABLE ONLY "public"."account_deletion_attempts"
    ADD CONSTRAINT "account_deletion_attempts_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."console_models"
    ADD CONSTRAINT "console_models_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_rate_limits"
    ADD CONSTRAINT "contact_rate_limits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_achievements"
    ADD CONSTRAINT "game_achievements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_achievements"
    ADD CONSTRAINT "game_achievements_unique" UNIQUE ("user_id", "game_id", "achievement_id");



ALTER TABLE ONLY "public"."game_completions"
    ADD CONSTRAINT "game_completions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_links"
    ADD CONSTRAINT "game_links_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_memories"
    ADD CONSTRAINT "game_memories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_memories"
    ADD CONSTRAINT "game_memories_unique_user_game" UNIQUE ("user_id", "game_id");



ALTER TABLE ONLY "public"."games"
    ADD CONSTRAINT "games_id_user_id_unique" UNIQUE ("id", "user_id");



ALTER TABLE ONLY "public"."games"
    ADD CONSTRAINT "games_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."igdb_rate_limits"
    ADD CONSTRAINT "igdb_rate_limits_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."login_activity"
    ADD CONSTRAINT "login_activity_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."platforms"
    ADD CONSTRAINT "platforms_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."platforms"
    ADD CONSTRAINT "platforms_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."series"
    ADD CONSTRAINT "series_id_user_id_key" UNIQUE ("id", "user_id");



ALTER TABLE ONLY "public"."series"
    ADD CONSTRAINT "series_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."series"
    ADD CONSTRAINT "series_user_name_key" UNIQUE ("user_id", "name");



ALTER TABLE ONLY "public"."site_settings"
    ADD CONSTRAINT "site_settings_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."user_platforms"
    ADD CONSTRAINT "user_platforms_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_platforms"
    ADD CONSTRAINT "user_platforms_unique" UNIQUE ("user_id", "platform_id");



ALTER TABLE ONLY "public"."websites"
    ADD CONSTRAINT "websites_pkey" PRIMARY KEY ("id");



CREATE INDEX "console_models_user_platform_idx" ON "public"."console_models" USING "btree" ("user_id", "platform_id");



CREATE INDEX "contact_rate_limits_lookup_idx" ON "public"."contact_rate_limits" USING "btree" ("visitor_hash", "created_at" DESC);



CREATE INDEX "game_links_game_user_idx" ON "public"."game_links" USING "btree" ("game_id", "user_id");



CREATE INDEX "idx_game_completions_game_id" ON "public"."game_completions" USING "btree" ("game_id");



CREATE INDEX "idx_game_completions_year" ON "public"."game_completions" USING "btree" ("completed_year" DESC);



CREATE INDEX "idx_games_user_id" ON "public"."games" USING "btree" ("user_id");



CREATE INDEX "idx_login_activity_date" ON "public"."login_activity" USING "btree" ("signed_in_at");



CREATE INDEX "idx_series_user_id" ON "public"."series" USING "btree" ("user_id");



CREATE INDEX "idx_websites_category" ON "public"."websites" USING "btree" ("category");



CREATE INDEX "idx_websites_sort" ON "public"."websites" USING "btree" ("sort_order", "name");



CREATE OR REPLACE TRIGGER "block_pending_deletion_completions" BEFORE INSERT OR DELETE OR UPDATE ON "public"."game_completions" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_pending_deletion_completions"();



CREATE OR REPLACE TRIGGER "block_pending_deletion_game_writes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."games" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_pending_deletion_writes"();



CREATE OR REPLACE TRIGGER "block_pending_deletion_login_activity" BEFORE INSERT ON "public"."login_activity" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_pending_deletion_login_activity"();



CREATE OR REPLACE TRIGGER "block_pending_deletion_series_writes" BEFORE INSERT OR DELETE OR UPDATE ON "public"."series" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_pending_deletion_writes"();



CREATE OR REPLACE TRIGGER "protect_pending_deletion_role_trigger" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."protect_pending_deletion_role"();



ALTER TABLE ONLY "public"."account_deletion_attempts"
    ADD CONSTRAINT "account_deletion_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."console_models"
    ADD CONSTRAINT "console_models_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "public"."platforms"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."console_models"
    ADD CONSTRAINT "console_models_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_achievements"
    ADD CONSTRAINT "game_achievements_game_owner_fkey" FOREIGN KEY ("game_id", "user_id") REFERENCES "public"."games"("id", "user_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_achievements"
    ADD CONSTRAINT "game_achievements_user_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_completions"
    ADD CONSTRAINT "game_completions_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_links"
    ADD CONSTRAINT "game_links_game_owner_fk" FOREIGN KEY ("game_id", "user_id") REFERENCES "public"."games"("id", "user_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_memories"
    ADD CONSTRAINT "game_memories_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_memories"
    ADD CONSTRAINT "game_memories_game_owner_fkey" FOREIGN KEY ("game_id", "user_id") REFERENCES "public"."games"("id", "user_id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_memories"
    ADD CONSTRAINT "game_memories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."games"
    ADD CONSTRAINT "games_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "public"."platforms"("id");



ALTER TABLE ONLY "public"."games"
    ADD CONSTRAINT "games_series_owner_fkey" FOREIGN KEY ("series_id", "user_id") REFERENCES "public"."series"("id", "user_id");



ALTER TABLE ONLY "public"."games"
    ADD CONSTRAINT "games_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."igdb_rate_limits"
    ADD CONSTRAINT "igdb_rate_limits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."login_activity"
    ADD CONSTRAINT "login_activity_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."series"
    ADD CONSTRAINT "series_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_platforms"
    ADD CONSTRAINT "user_platforms_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "public"."platforms"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_platforms"
    ADD CONSTRAINT "user_platforms_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Admin can delete platforms" ON "public"."platforms" FOR DELETE TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Admin can delete websites" ON "public"."websites" FOR DELETE TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Admin can insert platforms" ON "public"."platforms" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Admin can insert websites" ON "public"."websites" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Admin can read all websites" ON "public"."websites" FOR SELECT TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Admin can update platforms" ON "public"."platforms" FOR UPDATE TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin")) WITH CHECK (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Admin can update websites" ON "public"."websites" FOR UPDATE TO "authenticated" USING (( SELECT "public"."is_admin"() AS "is_admin")) WITH CHECK (( SELECT "public"."is_admin"() AS "is_admin"));



CREATE POLICY "Administrators can update site settings" ON "public"."site_settings" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = ( SELECT "auth"."uid"() AS "uid")) AND ("profiles"."role" = 'admin'::"text"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = ( SELECT "auth"."uid"() AS "uid")) AND ("profiles"."role" = 'admin'::"text")))));



CREATE POLICY "Anyone can read site settings" ON "public"."site_settings" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "Authenticated users can view websites" ON "public"."websites" FOR SELECT TO "authenticated" USING (("is_visible" = true));



CREATE POLICY "Block pending deletion completion access" ON "public"."game_completions" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."is_account_active"() AS "is_account_active")) WITH CHECK (( SELECT "public"."is_account_active"() AS "is_account_active"));



CREATE POLICY "Block pending deletion game access" ON "public"."games" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."is_account_active"() AS "is_account_active")) WITH CHECK (( SELECT "public"."is_account_active"() AS "is_account_active"));



CREATE POLICY "Block pending deletion login activity" ON "public"."login_activity" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."is_account_active"() AS "is_account_active"));



CREATE POLICY "Block pending deletion series access" ON "public"."series" AS RESTRICTIVE TO "authenticated" USING (( SELECT "public"."is_account_active"() AS "is_account_active")) WITH CHECK (( SELECT "public"."is_account_active"() AS "is_account_active"));



CREATE POLICY "Public can read platforms" ON "public"."platforms" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "Users can add own console models" ON "public"."console_models" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can add own game links" ON "public"."game_links" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can add their own platforms" ON "public"."user_platforms" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can create their own achievements" ON "public"."game_achievements" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can create their own memories" ON "public"."game_memories" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can delete own console models" ON "public"."console_models" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete own game completions" ON "public"."game_completions" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."games"
  WHERE (("games"."id" = "game_completions"."game_id") AND ("games"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users can delete own game links" ON "public"."game_links" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can delete own games" ON "public"."games" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete own series" ON "public"."series" FOR DELETE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can delete their own achievements" ON "public"."game_achievements" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can delete their own memories" ON "public"."game_memories" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can insert own game completions" ON "public"."game_completions" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."games"
  WHERE (("games"."id" = "game_completions"."game_id") AND ("games"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users can insert own games" ON "public"."games" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can insert own series" ON "public"."series" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read own console models" ON "public"."console_models" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read own game completions" ON "public"."game_completions" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."games"
  WHERE (("games"."id" = "game_completions"."game_id") AND ("games"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users can read own games" ON "public"."games" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read own series" ON "public"."series" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can read their own achievements" ON "public"."game_achievements" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can read their own memories" ON "public"."game_memories" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can record their own login activity" ON "public"."login_activity" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = ( SELECT "auth"."uid"() AS "uid")) AND ("profiles"."deletion_started_at" IS NULL))))));



CREATE POLICY "Users can remove their own platforms" ON "public"."user_platforms" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can update own console models" ON "public"."console_models" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update own game completions" ON "public"."game_completions" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."games"
  WHERE (("games"."id" = "game_completions"."game_id") AND ("games"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."games"
  WHERE (("games"."id" = "game_completions"."game_id") AND ("games"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Users can update own game links" ON "public"."game_links" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can update own games" ON "public"."games" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update own series" ON "public"."series" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Users can update their own memories" ON "public"."game_memories" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view own game links" ON "public"."game_links" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view their own platforms" ON "public"."user_platforms" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view their own profile" ON "public"."profiles" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "id"));



ALTER TABLE "public"."account_deletion_attempts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."console_models" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."contact_rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_achievements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_completions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_links" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_memories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."games" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."igdb_rate_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."login_activity" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."platforms" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."series" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_platforms" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."websites" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";
GRANT USAGE ON SCHEMA "public" TO "supabase_auth_admin";



REVOKE ALL ON FUNCTION "public"."check_contact_rate_limit"("p_visitor_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_contact_rate_limit"("p_visitor_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."check_igdb_rate_limit"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_igdb_rate_limit"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."check_registration_enabled"("event" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_registration_enabled"("event" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."check_registration_enabled"("event" "jsonb") TO "supabase_auth_admin";



REVOKE ALL ON FUNCTION "public"."delete_user_collection"("target_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_user_collection"("target_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_daily_login_stats"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_daily_login_stats"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_account_active"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_account_active"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_account_active"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."prevent_pending_deletion_completions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."prevent_pending_deletion_completions"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."prevent_pending_deletion_login_activity"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."prevent_pending_deletion_login_activity"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."prevent_pending_deletion_writes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."prevent_pending_deletion_writes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."protect_pending_deletion_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."protect_pending_deletion_role"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."reserve_account_deletion_attempt"("target_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reserve_account_deletion_attempt"("target_user_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."account_deletion_attempts" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."console_models" TO "authenticated";
GRANT ALL ON TABLE "public"."console_models" TO "service_role";



GRANT ALL ON SEQUENCE "public"."console_models_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."contact_rate_limits" TO "service_role";



GRANT ALL ON SEQUENCE "public"."contact_rate_limits_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE ON TABLE "public"."game_achievements" TO "authenticated";
GRANT ALL ON TABLE "public"."game_achievements" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_achievements_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."game_completions" TO "authenticated";
GRANT ALL ON TABLE "public"."game_completions" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_completions_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."game_links" TO "authenticated";
GRANT ALL ON TABLE "public"."game_links" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_links_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."game_memories" TO "authenticated";
GRANT ALL ON TABLE "public"."game_memories" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_memories_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."games" TO "authenticated";
GRANT ALL ON TABLE "public"."games" TO "service_role";



GRANT ALL ON SEQUENCE "public"."games_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."igdb_rate_limits" TO "service_role";



GRANT INSERT ON TABLE "public"."login_activity" TO "authenticated";
GRANT ALL ON TABLE "public"."login_activity" TO "service_role";



GRANT ALL ON SEQUENCE "public"."login_activity_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."platforms" TO "authenticated";
GRANT ALL ON TABLE "public"."platforms" TO "service_role";
GRANT SELECT ON TABLE "public"."platforms" TO "anon";



GRANT ALL ON SEQUENCE "public"."platforms_id_seq" TO "service_role";



GRANT SELECT ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."series" TO "authenticated";
GRANT ALL ON TABLE "public"."series" TO "service_role";



GRANT ALL ON SEQUENCE "public"."series_id_seq" TO "service_role";



GRANT SELECT,UPDATE ON TABLE "public"."site_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."site_settings" TO "service_role";
GRANT SELECT ON TABLE "public"."site_settings" TO "anon";



GRANT SELECT,INSERT,DELETE ON TABLE "public"."user_platforms" TO "authenticated";
GRANT ALL ON TABLE "public"."user_platforms" TO "service_role";



GRANT ALL ON SEQUENCE "public"."user_platforms_id_seq" TO "service_role";



GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."websites" TO "authenticated";
GRANT ALL ON TABLE "public"."websites" TO "service_role";



GRANT ALL ON SEQUENCE "public"."websites_id_seq" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";

-- Application-specific authentication trigger.

CREATE OR REPLACE TRIGGER "on_auth_user_created"
AFTER INSERT ON "auth"."users"
FOR EACH ROW
EXECUTE FUNCTION "public"."handle_new_user"();


-- Application-specific storage buckets.

INSERT INTO storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
VALUES
    (
        'console-images',
        'console-images',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    ),
    (
        'game-covers',
        'game-covers',
        true,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    ),
    (
        'memory-images',
        'memory-images',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    ),
    (
        'platform-images',
        'platform-images',
        true,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    ),
    (
        'series-icons',
        'series-icons',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    ),
    (
        'user-banners',
        'user-banners',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    ),
    (
        'website-covers',
        'website-covers',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
ON CONFLICT (id) DO NOTHING;


-- Application-specific storage RLS policies.

-- ==================================================
-- Console images
-- ==================================================

CREATE POLICY "Console owners can delete images"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'console-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Console owners can upload images"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'console-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Console owners can view images"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'console-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);


-- ==================================================
-- Game covers
-- ==================================================

CREATE POLICY "Admin can delete game covers"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'game-covers'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Admin can select game covers"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'game-covers'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Admin can upload game covers"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'game-covers'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Users can delete own game covers"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'game-covers'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can select own game covers"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'game-covers'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can upload own game covers"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'game-covers'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);


-- ==================================================
-- Memory images
-- ==================================================

CREATE POLICY "Users can delete their own memory images"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'memory-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can upload their own memory images"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'memory-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can view their own memory images"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'memory-images'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);


-- ==================================================
-- Platform images
-- ==================================================

CREATE POLICY "Admin can delete platform images"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'platform-images'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Admin can select platform images"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'platform-images'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Admin can upload platform images"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'platform-images'
    AND (SELECT public.is_admin())
);


-- ==================================================
-- Series icons
-- ==================================================

CREATE POLICY "Users can delete own series icons"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'series-icons'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can read own series icons"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'series-icons'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can upload own series icons"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'series-icons'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);


-- ==================================================
-- User banners
-- ==================================================

CREATE POLICY "Users can delete own banner"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'user-banners'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can read own banner"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'user-banners'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can update own banner"
ON storage.objects
AS PERMISSIVE FOR UPDATE TO authenticated
USING (
    bucket_id = 'user-banners'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
)
WITH CHECK (
    bucket_id = 'user-banners'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users can upload own banner"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'user-banners'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);


-- ==================================================
-- Website covers
-- ==================================================

CREATE POLICY "Admin can delete website covers"
ON storage.objects
AS PERMISSIVE FOR DELETE TO authenticated
USING (
    bucket_id = 'website-covers'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Admin can update website covers"
ON storage.objects
AS PERMISSIVE FOR UPDATE TO authenticated
USING (
    bucket_id = 'website-covers'
    AND (SELECT public.is_admin())
)
WITH CHECK (
    bucket_id = 'website-covers'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Admin can upload website covers"
ON storage.objects
AS PERMISSIVE FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'website-covers'
    AND (SELECT public.is_admin())
);

CREATE POLICY "Authenticated users can view website covers"
ON storage.objects
AS PERMISSIVE FOR SELECT TO authenticated
USING (
    bucket_id = 'website-covers'
);