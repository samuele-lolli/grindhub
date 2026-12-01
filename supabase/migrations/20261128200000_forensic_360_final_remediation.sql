-- ============================================================
-- GrindHub Forensic 360 Final Remediation Migration (2026-11-28)
-- Target: Live Supabase PostgreSQL 17 (flreusotdfnybdsvtnop)
-- Covers: BUG-01, BUG-05, BUG-06, BUG-07, BUG-15
-- 100% Idempotent — safe to re-run without data loss.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Non-Exposed `private` Security Helpers for Bidirectional Blocks
--    & Social Post Access (Prevents Direct `social_posts` JSONB Leak)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_blocked_with_caller(target_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL OR target_id IS NULL OR target_id = (SELECT auth.uid()) THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.user_blocks ub
      WHERE (ub.blocker_id = (SELECT auth.uid()) AND ub.blocked_id = target_id)
         OR (ub.blocker_id = target_id AND ub.blocked_id = (SELECT auth.uid()))
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.is_blocked_with_caller(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_blocked_with_caller(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.can_access_social_post(p_post_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL OR p_post_id IS NULL OR NOT private.is_active_user() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.social_posts sp
      WHERE sp.id = p_post_id
        AND (
          sp.author_id = (SELECT auth.uid())
          OR (
            sp.is_public = true
            AND NOT private.is_demo_user(sp.author_id)
            AND NOT private.is_blocked_with_caller(sp.author_id)
          )
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.can_access_social_post(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_access_social_post(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_own_social_post(p_post_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN (SELECT auth.uid()) IS NULL OR p_post_id IS NULL OR NOT private.is_active_user() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.social_posts sp
      WHERE sp.id = p_post_id
        AND sp.author_id = (SELECT auth.uid())
    )
  END;
$$;

REVOKE ALL ON FUNCTION private.is_own_social_post(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_own_social_post(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 2. BUG-01 & BUG-05: Close Direct `social_posts` SELECT Bypass
--    & Enforce Bidirectional Blocks on Comments, Kudos, and Feed
-- ------------------------------------------------------------
-- Non-authors must read community posts exclusively via `fetch_social_feed`,
-- which enforces live `user_private_config.privacy` redaction on `session_data` & `data`.
DROP POLICY IF EXISTS "Public posts viewable by authenticated" ON public.social_posts;
DROP POLICY IF EXISTS "Users can view their own posts." ON public.social_posts;
CREATE POLICY "Users can view their own posts." ON public.social_posts
  FOR SELECT TO authenticated
  USING (
    private.is_active_user()
    AND author_id = (SELECT auth.uid())
  );

-- Social Comments: enforce post access helper + bidirectional user_blocks filter
DROP POLICY IF EXISTS "Comments viewable by authenticated" ON public.social_comments;
CREATE POLICY "Comments viewable by authenticated" ON public.social_comments
  FOR SELECT TO authenticated
  USING (
    private.can_access_social_post(post_id)
    AND NOT private.is_blocked_with_caller(author_id)
  );

DROP POLICY IF EXISTS "Users can insert their own comments." ON public.social_comments;
CREATE POLICY "Users can insert their own comments." ON public.social_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = author_id
    AND private.is_cleared_user((SELECT auth.uid()))
    AND private.can_access_social_post(post_id)
  );

DROP POLICY IF EXISTS "Users can update their own comments." ON public.social_comments;
CREATE POLICY "Users can update their own comments." ON public.social_comments
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = author_id)
  WITH CHECK (
    (SELECT auth.uid()) = author_id
    AND private.can_access_social_post(post_id)
  );

DROP POLICY IF EXISTS "Users can delete their own comments." ON public.social_comments;
CREATE POLICY "Users can delete their own comments." ON public.social_comments
  FOR DELETE TO authenticated
  USING (
    (SELECT auth.uid()) = author_id
    OR private.is_own_social_post(post_id)
  );

-- Social Kudos: enforce post access helper + bidirectional user_blocks filter
DROP POLICY IF EXISTS "Kudos viewable by authenticated" ON public.social_kudos;
CREATE POLICY "Kudos viewable by authenticated" ON public.social_kudos
  FOR SELECT TO authenticated
  USING (
    private.can_access_social_post(post_id)
    AND NOT private.is_blocked_with_caller(user_id)
  );

DROP POLICY IF EXISTS "Users can insert their own kudos." ON public.social_kudos;
CREATE POLICY "Users can insert their own kudos." ON public.social_kudos
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND private.is_cleared_user((SELECT auth.uid()))
    AND private.can_access_social_post(post_id)
  );

-- Update `fetch_social_feed` so `kudos_stats` also filters bidirectional `user_blocks`
CREATE OR REPLACE FUNCTION public.fetch_social_feed(
  p_mode TEXT DEFAULT 'global',
  p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
  p_cursor_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := (SELECT auth.uid());
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
  v_mode TEXT := CASE WHEN p_mode = 'following' THEN 'following' ELSE 'global' END;
  v_result JSONB;
BEGIN
  IF v_caller IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  WITH page_plus_one AS (
    SELECT
      sp.id,
      sp.author_id,
      sp.type,
      sp.content,
      CASE
        WHEN sp.type = 'goal_completed'
          AND sp.data IS NOT NULL
          AND (sp.data ->> 'goalType') IN ('profit', 'bankroll')
          AND NOT private.safe_jsonb_bool(cfg.privacy, 'showProfit', false)
        THEN sp.data - 'target'
        ELSE sp.data
      END AS redacted_data,
      CASE
        WHEN sp.session_data IS NULL THEN NULL
        ELSE
          pg_catalog.jsonb_strip_nulls(
            pg_catalog.jsonb_build_object(
              'id', sp.session_data -> 'id',
              'date', COALESCE(pg_catalog.to_jsonb(s_live.date), sp.session_data -> 'date'),
              'platforms', COALESCE(pg_catalog.to_jsonb(s_live.platforms), sp.session_data -> 'platforms'),
              'duration', COALESCE(pg_catalog.to_jsonb(s_live.duration), sp.session_data -> 'duration'),
              'currency', COALESCE(pg_catalog.to_jsonb(pr.display_currency), sp.session_data -> 'currency'),
              'eventCount', CASE
                WHEN private.safe_jsonb_bool(cfg.privacy, 'showVolume', true)
                THEN COALESCE(pg_catalog.to_jsonb(s_live.event_count), sp.session_data -> 'eventCount')
                ELSE NULL
              END,
              'cashesCount', CASE
                WHEN private.safe_jsonb_bool(cfg.privacy, 'showITM', true)
                THEN COALESCE(pg_catalog.to_jsonb(s_live.cashes_count), sp.session_data -> 'cashesCount')
                ELSE NULL
              END,
              'totalBuyIns', CASE
                WHEN private.safe_jsonb_bool(cfg.privacy, 'showProfit', false)
                THEN COALESCE(pg_catalog.to_jsonb(s_live.total_buy_ins), sp.session_data -> 'totalBuyIns')
                ELSE NULL
              END,
              'totalCashes', CASE
                WHEN private.safe_jsonb_bool(cfg.privacy, 'showProfit', false)
                THEN COALESCE(pg_catalog.to_jsonb(s_live.total_cashes), sp.session_data -> 'totalCashes')
                ELSE NULL
              END
            )
          )
      END AS redacted_session_data,
      sp.is_public,
      sp.created_at,
      pr.username AS author_username,
      pr.display_name AS author_display_name,
      pr.avatar_url AS author_avatar_url,
      pr.display_currency AS author_display_currency
    FROM public.social_posts sp
    JOIN public.profiles pr ON pr.id = sp.author_id
    LEFT JOIN public.user_private_config cfg ON cfg.user_id = sp.author_id
    LEFT JOIN public.sessions s_live
      ON sp.type = 'session_result'
      AND sp.session_data IS NOT NULL
      AND (sp.session_data ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND s_live.id = (sp.session_data ->> 'id')::uuid
      AND s_live.user_id = sp.author_id
    WHERE (sp.author_id = v_caller OR (sp.is_public = true AND COALESCE(cfg.demo_status, 'uninitialized') <> 'active'))
      AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks ub
        WHERE (ub.blocker_id = v_caller AND ub.blocked_id = sp.author_id)
           OR (ub.blocker_id = sp.author_id AND ub.blocked_id = v_caller)
      )
      AND (
        v_mode = 'global'
        OR sp.author_id = v_caller
        OR EXISTS (
          SELECT 1 FROM public.social_follows sf
          WHERE sf.follower_id = v_caller AND sf.following_id = sp.author_id
        )
      )
      AND (
        p_cursor_created_at IS NULL
        OR (sp.created_at, sp.id) < (p_cursor_created_at, COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
      )
    ORDER BY sp.created_at DESC, sp.id DESC
    LIMIT v_limit + 1
  ),
  meta AS (
    SELECT (COUNT(*) > v_limit) AS has_more FROM page_plus_one
  ),
  page AS (
    SELECT * FROM page_plus_one
    ORDER BY created_at DESC, id DESC
    LIMIT v_limit
  ),
  kudos_stats AS (
    SELECT
      k.post_id,
      COUNT(*)::int AS kudos_count,
      bool_or(k.user_id = v_caller) AS viewer_has_kudoed
    FROM public.social_kudos k
    JOIN page p ON p.id = k.post_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = v_caller AND ub.blocked_id = k.user_id)
         OR (ub.blocker_id = k.user_id AND ub.blocked_id = v_caller)
    )
    GROUP BY k.post_id
  ),
  comment_counts AS (
    SELECT
      c.post_id,
      COUNT(*)::int AS comments_count
    FROM public.social_comments c
    JOIN page p ON p.id = c.post_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = v_caller AND ub.blocked_id = c.author_id)
         OR (ub.blocker_id = c.author_id AND ub.blocked_id = v_caller)
    )
    GROUP BY c.post_id
  ),
  recent_comments AS (
    SELECT
      ranked.post_id,
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', ranked.id,
          'author_id', ranked.author_id,
          'content', ranked.content,
          'created_at', ranked.created_at,
          'author', pg_catalog.jsonb_build_object(
            'id', ranked.c_author_id,
            'username', ranked.c_username,
            'display_name', ranked.c_display_name,
            'avatar_url', ranked.c_avatar_url,
            'display_currency', ranked.c_display_currency
          )
        )
        ORDER BY ranked.created_at ASC, ranked.id ASC
      ) AS comments_json
    FROM (
      SELECT
        c.id,
        c.post_id,
        c.author_id,
        c.content,
        c.created_at,
        cpr.id AS c_author_id,
        cpr.username AS c_username,
        cpr.display_name AS c_display_name,
        cpr.avatar_url AS c_avatar_url,
        cpr.display_currency AS c_display_currency,
        row_number() OVER (PARTITION BY c.post_id ORDER BY c.created_at DESC, c.id DESC) AS rn
      FROM public.social_comments c
      JOIN page p ON p.id = c.post_id
      JOIN public.profiles cpr ON cpr.id = c.author_id
      WHERE NOT EXISTS (
        SELECT 1 FROM public.user_blocks ub
        WHERE (ub.blocker_id = v_caller AND ub.blocked_id = c.author_id)
           OR (ub.blocker_id = c.author_id AND ub.blocked_id = v_caller)
      )
    ) ranked
    WHERE ranked.rn <= 20
    GROUP BY ranked.post_id
  )
  SELECT pg_catalog.jsonb_build_object(
    'posts', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', p.id,
          'author_id', p.author_id,
          'type', p.type,
          'content', p.content,
          'data', p.redacted_data,
          'session_data', p.redacted_session_data,
          'is_public', p.is_public,
          'created_at', p.created_at,
          'author', pg_catalog.jsonb_build_object(
            'id', p.author_id,
            'username', p.author_username,
            'display_name', p.author_display_name,
            'avatar_url', p.author_avatar_url,
            'display_currency', p.author_display_currency
          ),
          'kudosCount', COALESCE(ks.kudos_count, 0),
          'viewerHasKudoed', COALESCE(ks.viewer_has_kudoed, false),
          'commentsCount', COALESCE(cc.comments_count, 0),
          'comments', COALESCE(rc.comments_json, '[]'::jsonb)
        )
        ORDER BY p.created_at DESC, p.id DESC
      )
      FROM page p
      LEFT JOIN kudos_stats ks ON ks.post_id = p.id
      LEFT JOIN comment_counts cc ON cc.post_id = p.id
      LEFT JOIN recent_comments rc ON rc.post_id = p.id
    ), '[]'::jsonb),
    'hasMore', (SELECT has_more FROM meta)
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fetch_social_feed(TEXT, TIMESTAMPTZ, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fetch_social_feed(TEXT, TIMESTAMPTZ, UUID, INT) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 3. BUG-06: Bidirectional Profile Discovery Exclusion, Reverse Follow
--    Cleanup (`block_user` RPC), and Blocked Users Resolution (`get_blocked_users`)
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Profiles viewable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles viewable by authenticated users" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    private.is_active_user()
    AND (
      id = (SELECT auth.uid())
      OR (
        private.is_cleared_user(id)
        AND is_discoverable = true
        AND NOT private.is_blocked_with_caller(id)
      )
    )
  );

DROP POLICY IF EXISTS "Follows viewable by authenticated" ON public.social_follows;
CREATE POLICY "Follows viewable by authenticated" ON public.social_follows
  FOR SELECT TO authenticated
  USING (
    private.is_active_user()
    AND (follower_id = (SELECT auth.uid()) OR following_id = (SELECT auth.uid()))
    AND NOT private.is_blocked_with_caller(follower_id)
    AND NOT private.is_blocked_with_caller(following_id)
  );

DROP POLICY IF EXISTS "Users can delete their own follows." ON public.social_follows;
CREATE POLICY "Users can delete their own follows." ON public.social_follows
  FOR DELETE TO authenticated
  USING (
    (SELECT auth.uid()) = follower_id
    OR (SELECT auth.uid()) = following_id
  );

CREATE OR REPLACE FUNCTION public.block_user(p_blocked_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_blocked_id IS NULL OR p_blocked_id = v_uid THEN
    RAISE EXCEPTION 'Invalid target user to block';
  END IF;

  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (v_uid, p_blocked_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

  DELETE FROM public.social_follows
  WHERE (follower_id = v_uid AND following_id = p_blocked_id)
     OR (follower_id = p_blocked_id AND following_id = v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.block_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.block_user(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_blocked_users()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := (SELECT auth.uid());
BEGIN
  IF v_caller IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', ub.blocked_id,
        'username', COALESCE(pr.username, 'player'),
        'displayName', COALESCE(pr.display_name, 'Blocked Player'),
        'avatar', COALESCE(pr.avatar_url, ''),
        'blockedAt', ub.created_at
      )
      ORDER BY ub.created_at DESC, ub.blocked_id DESC
    )
    FROM public.user_blocks ub
    LEFT JOIN public.profiles pr ON pr.id = ub.blocked_id
    WHERE ub.blocker_id = v_caller
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_blocked_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_blocked_users() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_follow_summary(target_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := (SELECT auth.uid());
  v_followers_count BIGINT := 0;
  v_following_count BIGINT := 0;
  v_followers JSONB := '[]'::jsonb;
  v_following JSONB := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF private.is_blocked_with_caller(target_user_id)
     OR (target_user_id <> v_caller AND NOT private.is_cleared_user(target_user_id)) THEN
    RETURN pg_catalog.jsonb_build_object(
      'followersCount', 0,
      'followingCount', 0,
      'followers', '[]'::jsonb,
      'following', '[]'::jsonb
    );
  END IF;

  SELECT COUNT(*)::bigint INTO v_followers_count
  FROM public.social_follows sf
  JOIN public.profiles pr ON pr.id = sf.follower_id
  WHERE sf.following_id = target_user_id
    AND private.is_cleared_user(sf.follower_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = sf.follower_id AND ub.blocked_id = sf.following_id)
         OR (ub.blocker_id = sf.following_id AND ub.blocked_id = sf.follower_id)
    );

  SELECT COUNT(*)::bigint INTO v_following_count
  FROM public.social_follows sf
  JOIN public.profiles pr ON pr.id = sf.following_id
  WHERE sf.follower_id = target_user_id
    AND private.is_cleared_user(sf.following_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = sf.follower_id AND ub.blocked_id = sf.following_id)
         OR (ub.blocker_id = sf.following_id AND ub.blocked_id = sf.follower_id)
    );

  IF target_user_id = v_caller THEN
    SELECT COALESCE(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', pr.id,
        'username', pr.username,
        'displayName', pr.display_name,
        'avatar', pr.avatar_url
      ) ORDER BY sf.created_at DESC
    ), '[]'::jsonb)
    INTO v_followers
    FROM public.social_follows sf
    JOIN public.profiles pr ON pr.id = sf.follower_id
    WHERE sf.following_id = v_caller
      AND private.is_cleared_user(sf.follower_id)
      AND NOT private.is_blocked_with_caller(sf.follower_id);

    SELECT COALESCE(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', pr.id,
        'username', pr.username,
        'displayName', pr.display_name,
        'avatar', pr.avatar_url
      ) ORDER BY sf.created_at DESC
    ), '[]'::jsonb)
    INTO v_following
    FROM public.social_follows sf
    JOIN public.profiles pr ON pr.id = sf.following_id
    WHERE sf.follower_id = v_caller
      AND private.is_cleared_user(sf.following_id)
      AND NOT private.is_blocked_with_caller(sf.following_id);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'followersCount', v_followers_count,
    'followingCount', v_following_count,
    'followers', v_followers,
    'following', v_following
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_follow_summary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_follow_summary(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 4. BUG-07: Atomic Profile + Private Config + Account Currency RPC
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_user_profile_atomic(
  p_public JSONB DEFAULT NULL,
  p_private JSONB DEFAULT NULL,
  p_sync_accounts_currency TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_sync_accounts_currency IS NOT NULL AND p_sync_accounts_currency NOT IN ('EUR', 'USD', 'GBP') THEN
    RAISE EXCEPTION 'Invalid currency: %', p_sync_accounts_currency;
  END IF;

  IF (p_public IS NOT NULL AND jsonb_typeof(p_public) = 'object') OR p_sync_accounts_currency IS NOT NULL THEN
    UPDATE public.profiles
    SET
      username = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'username') AND jsonb_typeof(p_public -> 'username') = 'string'
        THEN btrim(p_public ->> 'username')
        ELSE username
      END,
      display_name = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'display_name') AND jsonb_typeof(p_public -> 'display_name') = 'string'
        THEN btrim(p_public ->> 'display_name')
        ELSE display_name
      END,
      avatar_url = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'avatar_url')
        THEN NULLIF(p_public ->> 'avatar_url', '')
        ELSE avatar_url
      END,
      bio = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'bio')
        THEN p_public ->> 'bio'
        ELSE bio
      END,
      country = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'country')
        THEN p_public ->> 'country'
        ELSE country
      END,
      years_playing = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'years_playing') AND jsonb_typeof(p_public -> 'years_playing') = 'number'
        THEN (p_public ->> 'years_playing')::integer
        ELSE years_playing
      END,
      primary_game_type = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'primary_game_type') AND jsonb_typeof(p_public -> 'primary_game_type') = 'string'
        THEN p_public ->> 'primary_game_type'
        ELSE primary_game_type
      END,
      preferred_stakes = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'preferred_stakes')
        THEN p_public ->> 'preferred_stakes'
        ELSE preferred_stakes
      END,
      platforms = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'platforms') AND jsonb_typeof(p_public -> 'platforms') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(p_public -> 'platforms'))
        ELSE platforms
      END,
      is_discoverable = CASE
        WHEN p_public IS NOT NULL AND (p_public ? 'is_discoverable') AND jsonb_typeof(p_public -> 'is_discoverable') = 'boolean'
        THEN (p_public ->> 'is_discoverable')::boolean
        ELSE is_discoverable
      END,
      display_currency = CASE
        WHEN p_sync_accounts_currency IS NOT NULL THEN p_sync_accounts_currency
        WHEN p_public IS NOT NULL AND (p_public ? 'display_currency') AND jsonb_typeof(p_public -> 'display_currency') = 'string'
        THEN p_public ->> 'display_currency'
        ELSE display_currency
      END,
      updated_at = now()
    WHERE id = v_uid;
  END IF;

  IF (p_private IS NOT NULL AND jsonb_typeof(p_private) = 'object') OR p_sync_accounts_currency IS NOT NULL THEN
    UPDATE public.user_private_config
    SET
      privacy = CASE
        WHEN p_private IS NOT NULL AND (p_private ? 'privacy') AND jsonb_typeof(p_private -> 'privacy') = 'object'
        THEN privacy || (p_private -> 'privacy')
        ELSE privacy
      END,
      preferences = CASE
        WHEN p_sync_accounts_currency IS NOT NULL THEN
          jsonb_set(
            CASE
              WHEN p_private IS NOT NULL AND (p_private ? 'preferences') AND jsonb_typeof(p_private -> 'preferences') = 'object'
              THEN preferences || (p_private -> 'preferences')
              ELSE preferences
            END,
            '{currency}',
            to_jsonb(p_sync_accounts_currency),
            true
          )
        WHEN p_private IS NOT NULL AND (p_private ? 'preferences') AND jsonb_typeof(p_private -> 'preferences') = 'object'
        THEN preferences || (p_private -> 'preferences')
        ELSE preferences
      END,
      updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  IF p_sync_accounts_currency IS NOT NULL THEN
    UPDATE public.bankroll_accounts
    SET currency = p_sync_accounts_currency,
        updated_at = now()
    WHERE user_id = v_uid;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.update_user_profile_atomic(JSONB, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_profile_atomic(JSONB, JSONB, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 5. BUG-15: Least-Privilege Table ACLs & Trigger Function Hardening
-- ------------------------------------------------------------
REVOKE ALL ON TABLE public.user_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_blocks TO authenticated;
GRANT ALL ON TABLE public.user_blocks TO service_role;

REVOKE ALL ON TABLE public.content_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.content_reports TO authenticated;
GRANT ALL ON TABLE public.content_reports TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.enforce_social_post_integrity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_social_post_integrity() TO service_role;

REVOKE EXECUTE ON FUNCTION public.enforce_social_comment_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_social_comment_guard() TO service_role;

REVOKE EXECUTE ON FUNCTION public.enforce_content_report_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enforce_content_report_guard() TO service_role;

INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
VALUES (
  '20261128200000',
  'forensic_360_final_remediation',
  ARRAY['-- Applied forensic 360 final remediation (BUG-01, BUG-05, BUG-06, BUG-07, BUG-15)']
)
ON CONFLICT (version) DO NOTHING;

COMMIT;
