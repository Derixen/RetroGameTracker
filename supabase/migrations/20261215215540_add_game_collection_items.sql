CREATE TABLE public.game_collection_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  game_id bigint NOT NULL,

  user_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES auth.users(id) ON DELETE CASCADE,

  edition text,

  ownership text NOT NULL DEFAULT 'owned'
    CHECK (ownership IN (
      'owned', 'wishlist', 'previously_owned'
    )),

  format text
    CHECK (format IN ('physical', 'digital')),

  completeness text
    CHECK (completeness IN (
      'loose', 'boxed', 'cib', 'sealed'
    )),

  condition text
    CHECK (condition IN (
      'new', 'excellent', 'very_good',
      'good', 'fair', 'poor'
    )),

  region text
    CHECK (region IN (
      'pal', 'ntsc_u', 'ntsc_j', 'other'
    )),

  purchase_date date,

  purchase_price numeric(12, 2)
    CHECK (purchase_price >= 0),

  purchase_currency text
    CHECK (purchase_currency ~ '^[A-Z]{3}$'),

  purchased_from text,

  notes text,

  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT game_collection_items_game_owner_fkey
    FOREIGN KEY (game_id, user_id)
    REFERENCES public.games(id, user_id)
    ON DELETE CASCADE,

  CONSTRAINT game_collection_items_price_currency_check
    CHECK (
      (purchase_price IS NULL AND purchase_currency IS NULL)
      OR
      (purchase_price IS NOT NULL AND purchase_currency IS NOT NULL)
    )
);

CREATE INDEX idx_game_collection_items_game_owner
ON public.game_collection_items (game_id, user_id);

ALTER TABLE public.game_collection_items
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.game_collection_items
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.game_collection_items
TO authenticated;

GRANT ALL ON public.game_collection_items
TO service_role;

CREATE POLICY "Users can manage own collection items"
ON public.game_collection_items
FOR ALL
TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND (SELECT public.is_account_active())
)
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND (SELECT public.is_account_active())
);