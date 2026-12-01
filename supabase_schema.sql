-- ============================================================
-- GrindHub Production Schema (PostgreSQL 17 / Supabase)
-- Synchronized 1:1 with live project flreusotdfnybdsvtnop
-- Includes 20261120000000_preprod_hardening.sql + 20261123000000_final_110_hardening.sql + 20261126040000_audit_360_remediation.sql + 20261128200000_forensic_360_final_remediation.sql
-- ============================================================

-- 0. Extensions & Internal Private Schema
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- 1. Create Tables

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  username TEXT NOT NULL CHECK (char_length(username) BETWEEN 3 AND 30 AND username ~ '^[a-zA-Z0-9_]+$'),
  display_name TEXT NOT NULL CONSTRAINT chk_profiles_display_name_len CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
  avatar_url TEXT CONSTRAINT chk_profiles_avatar_url CHECK (
    avatar_url IS NULL
    OR avatar_url = ''
    OR (
      char_length(avatar_url) <= 500
      AND avatar_url ~ '^https://(lh3\.googleusercontent\.com|api\.dicebear\.com|flreusotdfnybdsvtnop\.supabase\.co)/'
    )
  ),
  bio TEXT CONSTRAINT chk_profiles_bio_len CHECK (bio IS NULL OR char_length(bio) <= 400),
  country TEXT CONSTRAINT chk_profiles_country_len CHECK (country IS NULL OR char_length(country) <= 60),
  years_playing INTEGER DEFAULT 0 CHECK (years_playing >= 0 AND years_playing <= 100),
  primary_game_type TEXT DEFAULT 'mtt' CONSTRAINT chk_profiles_primary_game_type CHECK (primary_game_type IN ('mtt', 'cash', 'sng', 'spin')),
  preferred_stakes TEXT CONSTRAINT chk_profiles_preferred_stakes_len CHECK (preferred_stakes IS NULL OR char_length(preferred_stakes) <= 60),
  platforms TEXT[] DEFAULT '{}' CONSTRAINT chk_profiles_platforms_len CHECK (COALESCE(array_length(platforms, 1), 0) <= 20),
  achievements TEXT[] DEFAULT '{}' CONSTRAINT chk_profiles_achievements_len CHECK (COALESCE(array_length(achievements, 1), 0) <= 50),
  display_currency TEXT NOT NULL DEFAULT 'EUR' CONSTRAINT chk_profiles_display_currency CHECK (display_currency IN ('EUR', 'USD', 'GBP')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_private_config (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  preferences JSONB NOT NULL DEFAULT '{"theme":"dark","locale":"en","currency":"EUR","defaultPlatform":"pokerstars","autoShareSessions":false}'::jsonb CONSTRAINT chk_private_config_preferences_size CHECK (octet_length(preferences::text) <= 4096),
  privacy JSONB NOT NULL DEFAULT '{"showProfit":false,"showROI":true,"showITM":true,"showVolume":true,"showAvgBuyIn":false,"showHourlyRate":false,"showBiggestWin":false,"showCurrentStreak":true,"autoShareGoals":false}'::jsonb CONSTRAINT chk_private_config_privacy_size CHECK (octet_length(privacy::text) <= 4096),
  demo_status TEXT NOT NULL DEFAULT 'uninitialized' CHECK (demo_status IN ('uninitialized', 'active', 'cleared')),
  achievement_dates JSONB NOT NULL DEFAULT '{}'::jsonb CONSTRAINT chk_private_config_achievement_dates_size CHECK (octet_length(achievement_dates::text) <= 4096),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  date TIMESTAMPTZ NOT NULL,
  platforms TEXT[] NOT NULL CONSTRAINT chk_sessions_platforms_len CHECK (COALESCE(array_length(platforms, 1), 0) <= 20),
  duration INTEGER NOT NULL CONSTRAINT chk_sessions_duration CHECK (duration >= 0 AND duration <= 10080),
  event_count INTEGER NOT NULL CONSTRAINT chk_sessions_event_count CHECK (event_count >= 1 AND event_count <= 5000),
  cashes_count INTEGER NOT NULL CONSTRAINT chk_sessions_cashes_count CHECK (cashes_count >= 0 AND cashes_count <= event_count),
  total_buy_ins NUMERIC NOT NULL CONSTRAINT chk_sessions_total_buy_ins CHECK (total_buy_ins >= 0 AND total_buy_ins <> 'NaN'::numeric AND total_buy_ins < 1e12),
  total_cashes NUMERIC NOT NULL CONSTRAINT chk_sessions_total_cashes CHECK (total_cashes >= 0 AND total_cashes <> 'NaN'::numeric AND total_cashes < 1e12),
  notes TEXT CONSTRAINT chk_sessions_notes_len CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bankroll_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  platform TEXT NOT NULL CONSTRAINT chk_bankroll_accounts_platform_len CHECK (char_length(btrim(platform)) BETWEEN 1 AND 40),
  name TEXT NOT NULL CONSTRAINT chk_bankroll_accounts_name_len CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  balance NUMERIC NOT NULL DEFAULT 0 CONSTRAINT chk_bankroll_accounts_balance_finite CHECK (balance <> 'NaN'::numeric AND abs(balance) < 1e12),
  currency TEXT NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'USD', 'GBP')),
  category TEXT NOT NULL DEFAULT 'poker_room' CHECK (category IN ('poker_room', 'e_wallet', 'crypto', 'bank_account', 'cash')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bankroll_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  account_id UUID REFERENCES public.bankroll_accounts(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'session_result', 'transfer', 'adjustment')),
  amount NUMERIC NOT NULL CONSTRAINT chk_bankroll_tx_amount_finite CHECK (amount <> 'NaN'::numeric AND abs(amount) < 1e12),
  date TIMESTAMPTZ NOT NULL,
  notes TEXT CONSTRAINT chk_bankroll_tx_notes_len CHECK (notes IS NULL OR char_length(notes) <= 500),
  session_id UUID REFERENCES public.sessions(id) ON DELETE CASCADE,
  transfer_group_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL CONSTRAINT chk_goals_title_len CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description TEXT CONSTRAINT chk_goals_description_len CHECK (description IS NULL OR char_length(description) <= 500),
  type TEXT NOT NULL CONSTRAINT chk_goals_type CHECK (type IN ('volume', 'time', 'profit', 'roi', 'custom', 'bankroll')),
  target_value NUMERIC NOT NULL CONSTRAINT chk_goals_target_value CHECK (target_value > 0 AND target_value <> 'NaN'::numeric AND target_value < 1e12),
  current_value NUMERIC NOT NULL DEFAULT 0 CONSTRAINT chk_goals_current_value CHECK (current_value <> 'NaN'::numeric AND abs(current_value) < 1e12),
  deadline TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'failed', 'paused')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.social_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('session_result', 'milestone', 'goal_completed', 'text')),
  content TEXT NOT NULL CHECK (char_length(content) <= 500),
  data JSONB CONSTRAINT chk_social_posts_data_size CHECK (data IS NULL OR octet_length(data::text) <= 4096),
  session_data JSONB CONSTRAINT chk_social_posts_session_data_size CHECK (session_data IS NULL OR octet_length(session_data::text) <= 4096),
  is_public BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT chk_social_posts_content_nonempty CHECK (
    char_length(btrim(content)) >= 1
    OR session_data IS NOT NULL
    OR data IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS public.social_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES public.social_posts(id) ON DELETE CASCADE NOT NULL,
  author_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  content TEXT NOT NULL CHECK (char_length(content) <= 500) CONSTRAINT chk_social_comments_content_nonempty CHECK (char_length(btrim(content)) >= 1),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.social_kudos (
  post_id UUID REFERENCES public.social_posts(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.social_follows (
  follower_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  following_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT chk_social_follows_no_self CHECK (follower_id <> following_id)
);

-- 1b. Performance & Integrity Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles (lower(username));
CREATE INDEX IF NOT EXISTS idx_profiles_created_at ON public.profiles (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm ON public.profiles USING gin (username extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_display_name_trgm ON public.profiles USING gin (display_name extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_sessions_user_date_created ON public.sessions (user_id, date DESC, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_bankroll_accounts_user_id ON public.bankroll_accounts (user_id);
CREATE INDEX IF NOT EXISTS idx_bankroll_tx_user_date_created ON public.bankroll_transactions (user_id, date DESC, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_bankroll_transactions_account_id ON public.bankroll_transactions (account_id);
CREATE INDEX IF NOT EXISTS idx_bankroll_tx_session_id ON public.bankroll_transactions (session_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bankroll_tx_transfer_group_id ON public.bankroll_transactions (transfer_group_id) WHERE transfer_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_goals_user_created ON public.goals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_public_created ON public.social_posts (created_at DESC, id DESC) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_social_posts_author_id ON public.social_posts (author_id);
CREATE INDEX IF NOT EXISTS idx_social_comments_post_created ON public.social_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_social_comments_author_id ON public.social_comments (author_id);
CREATE INDEX IF NOT EXISTS idx_social_kudos_user_id ON public.social_kudos (user_id);
CREATE INDEX IF NOT EXISTS idx_social_follows_following ON public.social_follows (following_id);

-- 2. Internal Security Helper Functions (Non-Exposed `private` Schema)
CREATE OR REPLACE FUNCTION private.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION private.is_active_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_active_user() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_demo_user(target_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT demo_status = 'active' FROM public.user_private_config WHERE user_id = target_id),
    false
  );
$$;

REVOKE ALL ON FUNCTION private.is_demo_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_demo_user(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_cleared_user(target_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT demo_status = 'cleared' FROM public.user_private_config WHERE user_id = target_id),
    false
  );
$$;

REVOKE ALL ON FUNCTION private.is_cleared_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_cleared_user(UUID) TO authenticated, service_role;

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_private_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bankroll_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bankroll_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_kudos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_follows ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies (Optimized with TO authenticated and (SELECT auth.uid()))

-- Profiles
DROP POLICY IF EXISTS "Profiles viewable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles viewable by authenticated users" ON public.profiles FOR SELECT TO authenticated USING (
  private.is_active_user()
  AND (id = (SELECT auth.uid()) OR NOT private.is_demo_user(id))
);
DROP POLICY IF EXISTS "Users can insert their own profile." ON public.profiles;
CREATE POLICY "Users can insert their own profile." ON public.profiles FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = id);
DROP POLICY IF EXISTS "Users can update their own profile." ON public.profiles;
CREATE POLICY "Users can update their own profile." ON public.profiles FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

-- User Private Config
DROP POLICY IF EXISTS "Users can view their own private config." ON public.user_private_config;
CREATE POLICY "Users can view their own private config." ON public.user_private_config FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert their own private config." ON public.user_private_config;
CREATE POLICY "Users can insert their own private config." ON public.user_private_config FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update their own private config." ON public.user_private_config;
CREATE POLICY "Users can update their own private config." ON public.user_private_config FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

-- Sessions
DROP POLICY IF EXISTS "Users can view their own sessions." ON public.sessions;
CREATE POLICY "Users can view their own sessions." ON public.sessions FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert their own sessions." ON public.sessions;
CREATE POLICY "Users can insert their own sessions." ON public.sessions FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update their own sessions." ON public.sessions;
CREATE POLICY "Users can update their own sessions." ON public.sessions FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can delete their own sessions." ON public.sessions;
CREATE POLICY "Users can delete their own sessions." ON public.sessions FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Bankroll Accounts
DROP POLICY IF EXISTS "Users can view their own accounts." ON public.bankroll_accounts;
CREATE POLICY "Users can view their own accounts." ON public.bankroll_accounts FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert their own accounts." ON public.bankroll_accounts;
CREATE POLICY "Users can insert their own accounts." ON public.bankroll_accounts FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update their own accounts." ON public.bankroll_accounts;
CREATE POLICY "Users can update their own accounts." ON public.bankroll_accounts FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can delete their own accounts." ON public.bankroll_accounts;
CREATE POLICY "Users can delete their own accounts." ON public.bankroll_accounts FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Bankroll Transactions (enforces ownership + ledger trigger restricts writes to atomic RPCs)
DROP POLICY IF EXISTS "Users can view their own transactions." ON public.bankroll_transactions;
CREATE POLICY "Users can view their own transactions." ON public.bankroll_transactions FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert their own transactions." ON public.bankroll_transactions;
CREATE POLICY "Users can insert their own transactions." ON public.bankroll_transactions FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid()) = user_id
  AND EXISTS (SELECT 1 FROM public.bankroll_accounts a WHERE a.id = account_id AND a.user_id = (SELECT auth.uid()))
);
DROP POLICY IF EXISTS "Users can update their own transactions." ON public.bankroll_transactions;
CREATE POLICY "Users can update their own transactions." ON public.bankroll_transactions FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK (
  (SELECT auth.uid()) = user_id
  AND EXISTS (SELECT 1 FROM public.bankroll_accounts a WHERE a.id = account_id AND a.user_id = (SELECT auth.uid()))
);
DROP POLICY IF EXISTS "Users can delete their own transactions." ON public.bankroll_transactions;
CREATE POLICY "Users can delete their own transactions." ON public.bankroll_transactions FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Goals
DROP POLICY IF EXISTS "Users can view their own goals." ON public.goals;
CREATE POLICY "Users can view their own goals." ON public.goals FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert their own goals." ON public.goals;
CREATE POLICY "Users can insert their own goals." ON public.goals FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update their own goals." ON public.goals;
CREATE POLICY "Users can update their own goals." ON public.goals FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can delete their own goals." ON public.goals;
CREATE POLICY "Users can delete their own goals." ON public.goals FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Social Posts
DROP POLICY IF EXISTS "Public posts viewable by authenticated" ON public.social_posts;
CREATE POLICY "Public posts viewable by authenticated" ON public.social_posts FOR SELECT TO authenticated USING (
  private.is_active_user()
  AND (author_id = (SELECT auth.uid()) OR (is_public = true AND NOT private.is_demo_user(author_id)))
);
DROP POLICY IF EXISTS "Users can insert their own posts." ON public.social_posts;
CREATE POLICY "Users can insert their own posts." ON public.social_posts FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid()) = author_id
  AND private.is_cleared_user((SELECT auth.uid()))
);
DROP POLICY IF EXISTS "Users can update their own posts." ON public.social_posts;
CREATE POLICY "Users can update their own posts." ON public.social_posts FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = author_id) WITH CHECK ((SELECT auth.uid()) = author_id);
DROP POLICY IF EXISTS "Users can delete their own posts." ON public.social_posts;
CREATE POLICY "Users can delete their own posts." ON public.social_posts FOR DELETE TO authenticated USING ((SELECT auth.uid()) = author_id);

-- Social Comments
DROP POLICY IF EXISTS "Comments viewable by authenticated" ON public.social_comments;
CREATE POLICY "Comments viewable by authenticated" ON public.social_comments FOR SELECT TO authenticated USING (
  private.is_active_user()
  AND EXISTS (
    SELECT 1 FROM public.social_posts sp
    WHERE sp.id = social_comments.post_id
      AND (sp.author_id = (SELECT auth.uid()) OR (sp.is_public = true AND NOT private.is_demo_user(sp.author_id)))
  )
);
DROP POLICY IF EXISTS "Users can insert their own comments." ON public.social_comments;
CREATE POLICY "Users can insert their own comments." ON public.social_comments FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid()) = author_id
  AND private.is_cleared_user((SELECT auth.uid()))
  AND EXISTS (
    SELECT 1 FROM public.social_posts sp
    WHERE sp.id = social_comments.post_id
      AND (sp.author_id = (SELECT auth.uid()) OR (sp.is_public = true AND NOT private.is_demo_user(sp.author_id)))
  )
);
DROP POLICY IF EXISTS "Users can update their own comments." ON public.social_comments;
CREATE POLICY "Users can update their own comments." ON public.social_comments FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = author_id) WITH CHECK (
  (SELECT auth.uid()) = author_id
  AND EXISTS (
    SELECT 1 FROM public.social_posts sp
    WHERE sp.id = social_comments.post_id
      AND (sp.author_id = (SELECT auth.uid()) OR (sp.is_public = true AND NOT private.is_demo_user(sp.author_id)))
  )
);
DROP POLICY IF EXISTS "Users can delete their own comments." ON public.social_comments;
CREATE POLICY "Users can delete their own comments." ON public.social_comments FOR DELETE TO authenticated USING (
  (SELECT auth.uid()) = author_id OR EXISTS (SELECT 1 FROM public.social_posts sp WHERE sp.id = post_id AND sp.author_id = (SELECT auth.uid()))
);

-- Social Kudos
DROP POLICY IF EXISTS "Kudos viewable by authenticated" ON public.social_kudos;
CREATE POLICY "Kudos viewable by authenticated" ON public.social_kudos FOR SELECT TO authenticated USING (
  private.is_active_user()
  AND EXISTS (
    SELECT 1 FROM public.social_posts sp
    WHERE sp.id = social_kudos.post_id
      AND (sp.author_id = (SELECT auth.uid()) OR (sp.is_public = true AND NOT private.is_demo_user(sp.author_id)))
  )
);
DROP POLICY IF EXISTS "Users can insert their own kudos." ON public.social_kudos;
CREATE POLICY "Users can insert their own kudos." ON public.social_kudos FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid()) = user_id
  AND private.is_cleared_user((SELECT auth.uid()))
  AND EXISTS (
    SELECT 1 FROM public.social_posts sp
    WHERE sp.id = social_kudos.post_id
      AND (sp.author_id = (SELECT auth.uid()) OR (sp.is_public = true AND NOT private.is_demo_user(sp.author_id)))
  )
);
DROP POLICY IF EXISTS "Users can delete their own kudos." ON public.social_kudos;
CREATE POLICY "Users can delete their own kudos." ON public.social_kudos FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Social Follows
DROP POLICY IF EXISTS "Follows viewable by authenticated" ON public.social_follows;
CREATE POLICY "Follows viewable by authenticated" ON public.social_follows FOR SELECT TO authenticated USING (private.is_active_user());
DROP POLICY IF EXISTS "Users can insert their own follows." ON public.social_follows;
CREATE POLICY "Users can insert their own follows." ON public.social_follows FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid()) = follower_id
  AND private.is_cleared_user((SELECT auth.uid()))
);
DROP POLICY IF EXISTS "Users can delete their own follows." ON public.social_follows;
CREATE POLICY "Users can delete their own follows." ON public.social_follows FOR DELETE TO authenticated USING ((SELECT auth.uid()) = follower_id);

-- 5. Triggers

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_username TEXT;
  final_username TEXT;
  v_display_name TEXT;
  v_avatar TEXT;
  v_attempt INT := 0;
BEGIN
  base_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    '[^a-zA-Z0-9_]', '', 'g'
  ));

  IF char_length(base_username) < 3 THEN
    base_username := 'grinder_' || substr(md5(new.id::text), 1, 6);
  ELSE
    base_username := substr(base_username, 1, 22);
  END IF;

  v_display_name := NULLIF(left(btrim(coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    ''
  )), 80), '');

  v_avatar := new.raw_user_meta_data->>'avatar_url';
  IF v_avatar IS NOT NULL AND (
    char_length(v_avatar) > 500
    OR v_avatar !~ '^https://(lh3\.googleusercontent\.com|api\.dicebear\.com|flreusotdfnybdsvtnop\.supabase\.co)/'
  ) THEN
    v_avatar := NULL;
  END IF;

  final_username := base_username;

  LOOP
    v_attempt := v_attempt + 1;
    BEGIN
      INSERT INTO public.profiles (id, username, display_name, avatar_url, display_currency)
      VALUES (
        new.id,
        final_username,
        coalesce(v_display_name, final_username),
        v_avatar,
        'EUR'
      )
      ON CONFLICT (id) DO NOTHING;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_attempt >= 10 THEN
        final_username := 'grinder_' || substr(md5(new.id::text || clock_timestamp()::text || v_attempt::text), 1, 12);
      ELSE
        final_username := substr(base_username, 1, 22) || '_' || substr(md5(random()::text || new.id::text || v_attempt::text), 1, 6);
      END IF;
    END;
  END LOOP;

  INSERT INTO public.user_private_config (user_id)
  VALUES (new.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

CREATE OR REPLACE FUNCTION public.protect_private_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.demo_status IS DISTINCT FROM 'uninitialized'
         AND current_setting('grindhub.allow_demo_transition', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct demo_status modification prohibited';
      END IF;
      IF NEW.achievement_dates IS DISTINCT FROM '{}'::jsonb
         AND current_setting('grindhub.allow_achievement_update', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct achievement_dates modification prohibited';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.demo_status IS DISTINCT FROM OLD.demo_status
         AND current_setting('grindhub.allow_demo_transition', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct demo_status modification prohibited';
      END IF;
      IF NEW.achievement_dates IS DISTINCT FROM OLD.achievement_dates
         AND current_setting('grindhub.allow_achievement_update', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct achievement_dates modification prohibited';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_private_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_private_config() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_protect_private_config ON public.user_private_config;
CREATE TRIGGER trg_protect_private_config
  BEFORE INSERT OR UPDATE ON public.user_private_config
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_private_config();

CREATE OR REPLACE FUNCTION public.protect_profile_achievements()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NEW.achievements IS DISTINCT FROM OLD.achievements
     AND current_setting('grindhub.allow_achievement_update', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Direct achievements modification prohibited';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_achievements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_profile_achievements() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_protect_profile_achievements ON public.profiles;
CREATE TRIGGER trg_protect_profile_achievements
  BEFORE UPDATE OF achievements ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_achievements();

CREATE OR REPLACE FUNCTION public.protect_bankroll_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND current_setting('grindhub.allow_ledger_write', true) IS DISTINCT FROM 'true' THEN
    IF TG_OP = 'INSERT' AND NEW.balance IS DISTINCT FROM 0 THEN
      RAISE EXCEPTION 'Direct non-zero initial balance prohibited; use create_bankroll_account';
    ELSIF TG_OP = 'UPDATE' AND NEW.balance IS DISTINCT FROM OLD.balance THEN
      RAISE EXCEPTION 'Direct balance modification prohibited';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_bankroll_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_bankroll_balance() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_protect_bankroll_balance ON public.bankroll_accounts;
CREATE TRIGGER trg_protect_bankroll_balance
  BEFORE INSERT OR UPDATE OF balance ON public.bankroll_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_bankroll_balance();

CREATE OR REPLACE FUNCTION public.protect_bankroll_transactions()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND current_setting('grindhub.allow_ledger_write', true) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Direct bankroll_transactions mutation prohibited; use ledger RPCs';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_bankroll_transactions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_bankroll_transactions() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_protect_bankroll_transactions ON public.bankroll_transactions;
CREATE TRIGGER trg_protect_bankroll_transactions
  BEFORE INSERT OR UPDATE OR DELETE ON public.bankroll_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_bankroll_transactions();

-- ============================================================
-- 6. Atomic Transactional RPCs (SECURITY INVOKER)
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_bankroll_account(
  p_platform TEXT,
  p_name TEXT,
  p_currency TEXT,
  p_category TEXT,
  p_initial_balance NUMERIC DEFAULT 0,
  p_date TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_clean_platform TEXT := btrim(COALESCE(p_platform, ''));
  v_clean_name TEXT := btrim(COALESCE(p_name, ''));
  v_init NUMERIC := COALESCE(p_initial_balance, 0);
  v_acc public.bankroll_accounts%ROWTYPE;
  v_tx public.bankroll_transactions%ROWTYPE;
  v_tx_json JSONB := NULL;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF char_length(v_clean_platform) < 1 OR char_length(v_clean_platform) > 40 THEN
    RAISE EXCEPTION 'Platform must be between 1 and 40 characters';
  END IF;
  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 100 THEN
    RAISE EXCEPTION 'Account name must be between 1 and 100 characters';
  END IF;
  IF p_currency NOT IN ('EUR', 'USD', 'GBP') THEN
    RAISE EXCEPTION 'Invalid currency: %', p_currency;
  END IF;
  IF p_category NOT IN ('poker_room', 'e_wallet', 'crypto', 'bank_account', 'cash') THEN
    RAISE EXCEPTION 'Invalid category: %', p_category;
  END IF;
  IF v_init = 'NaN'::numeric OR v_init < 0 OR v_init >= 1e12 THEN
    RAISE EXCEPTION 'Initial balance must be a finite non-negative number';
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, v_clean_platform, v_clean_name, v_init, p_currency, p_category)
  RETURNING * INTO v_acc;

  IF v_init > 0 THEN
    INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
    VALUES (v_uid, v_acc.id, 'deposit', v_init, COALESCE(p_date, now()), 'Initial Balance')
    RETURNING * INTO v_tx;
    v_tx_json := row_to_json(v_tx)::jsonb;
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'account', row_to_json(v_acc)::jsonb,
    'initialTransaction', v_tx_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_bankroll_account(TEXT, TEXT, TEXT, TEXT, NUMERIC, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_bankroll_account(TEXT, TEXT, TEXT, TEXT, NUMERIC, TIMESTAMPTZ) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_bankroll_account(p_account_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_tids UUID[] := '{}'::uuid[];
  v_deleted_tx_ids UUID[] := '{}'::uuid[];
  v_decoupled_tx_ids UUID[] := '{}'::uuid[];
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM 1
  FROM public.bankroll_accounts
  WHERE id = p_account_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account % not found or unauthorized', p_account_id;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT transfer_group_id), '{}'::uuid[])
  INTO v_tids
  FROM public.bankroll_transactions
  WHERE account_id = p_account_id
    AND user_id = v_uid
    AND transfer_group_id IS NOT NULL;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  -- Cleanly decouple any surviving partner transfer legs on other accounts (preserving their balances)
  IF array_length(v_tids, 1) > 0 THEN
    WITH decoupled AS (
      UPDATE public.bankroll_transactions
      SET transfer_group_id = NULL
      WHERE user_id = v_uid
        AND account_id <> p_account_id
        AND transfer_group_id = ANY(v_tids)
      RETURNING id
    )
    SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_decoupled_tx_ids FROM decoupled;
  END IF;

  WITH deleted_txs AS (
    DELETE FROM public.bankroll_transactions
    WHERE account_id = p_account_id AND user_id = v_uid
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_deleted_tx_ids FROM deleted_txs;

  DELETE FROM public.bankroll_accounts
  WHERE id = p_account_id AND user_id = v_uid;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'deletedAccountId', p_account_id,
    'deletedTransactionIds', to_jsonb(COALESCE(v_deleted_tx_ids, '{}'::uuid[])),
    'decoupledTransactionIds', to_jsonb(COALESCE(v_decoupled_tx_ids, '{}'::uuid[]))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_bankroll_account(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_bankroll_account(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_bankroll_transaction(
  p_account_id UUID,
  p_type TEXT,
  p_amount NUMERIC,
  p_date TIMESTAMPTZ,
  p_notes TEXT DEFAULT NULL,
  p_session_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_cur_bal NUMERIC;
  v_delta NUMERIC;
  v_stored_amount NUMERIC;
  v_new_balance NUMERIC;
  v_tx public.bankroll_transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_type NOT IN ('deposit', 'withdrawal', 'session_result', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid transaction type: %', p_type;
  END IF;
  IF p_amount IS NULL OR p_amount = 'NaN'::numeric OR abs(p_amount) >= 1e12 OR p_amount = 0 THEN
    RAISE EXCEPTION 'Transaction amount must be a finite non-zero number';
  END IF;
  IF p_notes IS NOT NULL AND char_length(p_notes) > 500 THEN
    RAISE EXCEPTION 'Transaction notes exceed 500 characters';
  END IF;
  IF p_session_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_session_id AND user_id = v_uid) THEN
      RAISE EXCEPTION 'Session % not found or unauthorized', p_session_id;
    END IF;
  END IF;

  SELECT balance INTO v_cur_bal
  FROM public.bankroll_accounts
  WHERE id = p_account_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account % not found or unauthorized', p_account_id;
  END IF;

  IF p_type = 'withdrawal' THEN
    v_delta := -abs(p_amount);
    v_stored_amount := abs(p_amount);
    IF v_cur_bal < abs(p_amount) THEN
      RAISE EXCEPTION 'Insufficient balance';
    END IF;
  ELSIF p_type = 'deposit' THEN
    v_delta := abs(p_amount);
    v_stored_amount := abs(p_amount);
  ELSE
    v_delta := p_amount;
    v_stored_amount := p_amount;
  END IF;

  IF abs(v_cur_bal + v_delta) >= 1e12 THEN
    RAISE EXCEPTION 'Resulting account balance out of range';
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  UPDATE public.bankroll_accounts
  SET balance = balance + v_delta,
      updated_at = now()
  WHERE id = p_account_id AND user_id = v_uid
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id)
  VALUES (v_uid, p_account_id, p_type, v_stored_amount, p_date, NULLIF(btrim(COALESCE(p_notes, '')), ''), p_session_id)
  RETURNING * INTO v_tx;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'transaction', row_to_json(v_tx)::jsonb,
    'newBalance', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_bankroll_transaction(UUID, TEXT, NUMERIC, TIMESTAMPTZ, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_bankroll_transaction(UUID, TEXT, NUMERIC, TIMESTAMPTZ, TEXT, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_bankroll_transfer(
  p_from_account_id UUID,
  p_to_account_id UUID,
  p_amount NUMERIC,
  p_date TIMESTAMPTZ,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_abs NUMERIC;
  v_tid UUID := gen_random_uuid();
  v_from_name TEXT;
  v_to_name TEXT;
  v_from_cur_bal NUMERIC;
  v_to_cur_bal NUMERIC;
  v_from_bal NUMERIC;
  v_to_bal NUMERIC;
  v_out_tx public.bankroll_transactions%ROWTYPE;
  v_in_tx public.bankroll_transactions%ROWTYPE;
  v_suffix TEXT;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_from_account_id = p_to_account_id THEN
    RAISE EXCEPTION 'Source and destination accounts must differ';
  END IF;
  IF p_amount IS NULL OR p_amount = 'NaN'::numeric OR abs(p_amount) >= 1e12 OR abs(p_amount) <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be a finite positive number';
  END IF;

  v_abs := abs(p_amount);

  PERFORM 1
  FROM public.bankroll_accounts
  WHERE id IN (p_from_account_id, p_to_account_id) AND user_id = v_uid
  ORDER BY id
  FOR UPDATE;

  SELECT name, balance INTO v_from_name, v_from_cur_bal
  FROM public.bankroll_accounts WHERE id = p_from_account_id AND user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source account not found or unauthorized'; END IF;

  SELECT name, balance INTO v_to_name, v_to_cur_bal
  FROM public.bankroll_accounts WHERE id = p_to_account_id AND user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Destination account not found or unauthorized'; END IF;

  IF v_from_cur_bal < v_abs THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;
  IF abs(v_to_cur_bal + v_abs) >= 1e12 THEN
    RAISE EXCEPTION 'Resulting destination balance out of range';
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  UPDATE public.bankroll_accounts SET balance = balance - v_abs, updated_at = now()
  WHERE id = p_from_account_id AND user_id = v_uid RETURNING balance INTO v_from_bal;

  UPDATE public.bankroll_accounts SET balance = balance + v_abs, updated_at = now()
  WHERE id = p_to_account_id AND user_id = v_uid RETURNING balance INTO v_to_bal;

  v_suffix := CASE WHEN COALESCE(btrim(p_notes), '') <> '' THEN ' — ' || btrim(p_notes) ELSE '' END;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, transfer_group_id)
  VALUES (v_uid, p_from_account_id, 'transfer', -v_abs, p_date, left('Transfer to ' || v_to_name || v_suffix, 500), v_tid)
  RETURNING * INTO v_out_tx;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, transfer_group_id)
  VALUES (v_uid, p_to_account_id, 'transfer', v_abs, p_date, left('Transfer from ' || v_from_name || v_suffix, 500), v_tid)
  RETURNING * INTO v_in_tx;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'outTx', row_to_json(v_out_tx)::jsonb,
    'inTx', row_to_json(v_in_tx)::jsonb,
    'fromBalance', v_from_bal,
    'toBalance', v_to_bal
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_bankroll_transfer(UUID, UUID, NUMERIC, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_bankroll_transfer(UUID, UUID, NUMERIC, TIMESTAMPTZ, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_bankroll_transaction(p_tx_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_tx public.bankroll_transactions%ROWTYPE;
  v_affected_accounts UUID[];
  v_deleted_ids UUID[];
  v_updated_accounts JSONB;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_tx
  FROM public.bankroll_transactions
  WHERE id = p_tx_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction % not found or unauthorized', p_tx_id;
  END IF;

  IF v_tx.type = 'session_result' OR v_tx.session_id IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot delete a session_result transaction directly; edit or delete the linked session instead';
  END IF;

  IF v_tx.transfer_group_id IS NOT NULL THEN
    SELECT array_agg(DISTINCT account_id ORDER BY account_id)
    INTO v_affected_accounts
    FROM public.bankroll_transactions
    WHERE transfer_group_id = v_tx.transfer_group_id AND user_id = v_uid;
  ELSE
    v_affected_accounts := ARRAY[v_tx.account_id];
  END IF;

  PERFORM 1
  FROM public.bankroll_accounts
  WHERE id = ANY(v_affected_accounts) AND user_id = v_uid
  ORDER BY id
  FOR UPDATE;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  IF v_tx.transfer_group_id IS NOT NULL THEN
    WITH deleted AS (
      DELETE FROM public.bankroll_transactions
      WHERE transfer_group_id = v_tx.transfer_group_id AND user_id = v_uid
      RETURNING id
    )
    SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_deleted_ids FROM deleted;
  ELSE
    WITH deleted AS (
      DELETE FROM public.bankroll_transactions
      WHERE id = p_tx_id AND user_id = v_uid
      RETURNING id
    )
    SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_deleted_ids FROM deleted;
  END IF;

  UPDATE public.bankroll_accounts a
  SET balance = COALESCE((
    SELECT SUM(
      CASE
        WHEN t.type = 'withdrawal' THEN -abs(t.amount)
        WHEN t.type = 'deposit' THEN abs(t.amount)
        ELSE t.amount
      END
    )
    FROM public.bankroll_transactions t
    WHERE t.account_id = a.id AND t.user_id = v_uid
  ), 0),
  updated_at = now()
  WHERE a.id = ANY(v_affected_accounts) AND a.user_id = v_uid;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance)), '[]'::jsonb)
  INTO v_updated_accounts
  FROM public.bankroll_accounts a
  WHERE a.id = ANY(v_affected_accounts) AND a.user_id = v_uid;

  RETURN jsonb_build_object(
    'deletedIds', to_jsonb(COALESCE(v_deleted_ids, '{}'::uuid[])),
    'updatedAccounts', v_updated_accounts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_bankroll_transaction(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_bankroll_transaction(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_session_with_ledger(
  p_session_id UUID DEFAULT NULL,
  p_date TIMESTAMPTZ DEFAULT now(),
  p_platforms TEXT[] DEFAULT '{}',
  p_duration INT DEFAULT 0,
  p_event_count INT DEFAULT 1,
  p_cashes_count INT DEFAULT 0,
  p_total_buy_ins NUMERIC DEFAULT 0,
  p_total_cashes NUMERIC DEFAULT 0,
  p_notes TEXT DEFAULT NULL,
  p_sync_entries JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_session public.sessions%ROWTYPE;
  v_existing_accounts UUID[] := '{}'::uuid[];
  v_new_accounts UUID[] := '{}'::uuid[];
  v_touched_accounts UUID[] := '{}'::uuid[];
  v_entry JSONB;
  v_acc_id UUID;
  v_amt NUMERIC;
  v_entry_date TIMESTAMPTZ;
  v_entry_notes TEXT;
  v_deleted_tx_ids UUID[] := '{}'::uuid[];
  v_txs_json JSONB := '[]'::jsonb;
  v_accounts_json JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF COALESCE(array_length(p_platforms, 1), 0) > 20 THEN
    RAISE EXCEPTION 'platforms array exceeds maximum length of 20';
  END IF;
  IF p_event_count IS NULL OR p_event_count < 1 OR p_event_count > 5000 THEN
    RAISE EXCEPTION 'event_count must be between 1 and 5000';
  END IF;
  IF p_cashes_count IS NULL OR p_cashes_count < 0 OR p_cashes_count > p_event_count THEN
    RAISE EXCEPTION 'cashes_count must be between 0 and event_count';
  END IF;
  IF p_duration IS NULL OR p_duration < 0 OR p_duration > 10080 THEN
    RAISE EXCEPTION 'duration must be between 0 and 10080 minutes';
  END IF;
  IF p_total_buy_ins IS NULL OR p_total_buy_ins = 'NaN'::numeric OR p_total_buy_ins < 0 OR p_total_buy_ins >= 1e12 THEN
    RAISE EXCEPTION 'total_buy_ins must be a finite non-negative number';
  END IF;
  IF p_total_cashes IS NULL OR p_total_cashes = 'NaN'::numeric OR p_total_cashes < 0 OR p_total_cashes >= 1e12 THEN
    RAISE EXCEPTION 'total_cashes must be a finite non-negative number';
  END IF;
  IF p_notes IS NOT NULL AND char_length(p_notes) > 2000 THEN
    RAISE EXCEPTION 'Session notes exceed 2000 characters';
  END IF;

  IF p_sync_entries IS NOT NULL THEN
    IF jsonb_typeof(p_sync_entries) <> 'array' THEN
      RAISE EXCEPTION 'p_sync_entries must be a JSON array or NULL';
    END IF;
    IF jsonb_array_length(p_sync_entries) > 50 THEN
      RAISE EXCEPTION 'p_sync_entries exceeds maximum of 50 entries';
    END IF;
  END IF;

  IF p_session_id IS NULL THEN
    INSERT INTO public.sessions (
      user_id, date, platforms, duration, event_count, cashes_count,
      total_buy_ins, total_cashes, notes
    )
    VALUES (
      v_uid, COALESCE(p_date, now()), COALESCE(p_platforms, '{}'::text[]),
      p_duration, p_event_count, p_cashes_count,
      p_total_buy_ins, p_total_cashes, NULLIF(p_notes, '')
    )
    RETURNING * INTO v_session;
  ELSE
    UPDATE public.sessions
    SET date = COALESCE(p_date, date),
        platforms = COALESCE(p_platforms, platforms),
        duration = p_duration,
        event_count = p_event_count,
        cashes_count = p_cashes_count,
        total_buy_ins = p_total_buy_ins,
        total_cashes = p_total_cashes,
        notes = NULLIF(p_notes, ''),
        updated_at = now()
    WHERE id = p_session_id AND user_id = v_uid
    RETURNING * INTO v_session;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Session % not found or unauthorized', p_session_id;
    END IF;
  END IF;

  IF p_sync_entries IS NOT NULL THEN
    SELECT COALESCE(array_agg(DISTINCT account_id), '{}'::uuid[])
    INTO v_existing_accounts
    FROM public.bankroll_transactions
    WHERE session_id = v_session.id AND user_id = v_uid;

    FOR v_entry IN SELECT value FROM jsonb_array_elements(p_sync_entries)
    LOOP
      v_acc_id := COALESCE(NULLIF(v_entry->>'accountId', ''), NULLIF(v_entry->>'account_id', ''))::uuid;
      v_amt := (v_entry->>'amount')::numeric;

      IF v_acc_id IS NULL THEN
        RAISE EXCEPTION 'Each sync entry requires an accountId';
      END IF;
      IF v_amt IS NULL OR v_amt = 'NaN'::numeric OR abs(v_amt) >= 1e12 THEN
        RAISE EXCEPTION 'Each sync entry amount must be a finite number';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.bankroll_accounts WHERE id = v_acc_id AND user_id = v_uid) THEN
        RAISE EXCEPTION 'Account % not found or unauthorized', v_acc_id;
      END IF;

      v_new_accounts := array_append(v_new_accounts, v_acc_id);
    END LOOP;

    SELECT COALESCE(array_agg(DISTINCT aid ORDER BY aid), '{}'::uuid[])
    INTO v_touched_accounts
    FROM unnest(v_existing_accounts || v_new_accounts) AS aid;

    IF array_length(v_touched_accounts, 1) > 0 THEN
      PERFORM 1
      FROM public.bankroll_accounts
      WHERE id = ANY(v_touched_accounts) AND user_id = v_uid
      ORDER BY id
      FOR UPDATE;
    END IF;

    PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

    WITH deleted_txs AS (
      DELETE FROM public.bankroll_transactions
      WHERE session_id = v_session.id AND user_id = v_uid
      RETURNING id
    )
    SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_deleted_tx_ids FROM deleted_txs;

    FOR v_entry IN SELECT value FROM jsonb_array_elements(p_sync_entries)
    LOOP
      v_acc_id := COALESCE(NULLIF(v_entry->>'accountId', ''), NULLIF(v_entry->>'account_id', ''))::uuid;
      v_amt := (v_entry->>'amount')::numeric;
      v_entry_date := COALESCE(NULLIF(v_entry->>'date', '')::timestamptz, v_session.date);
      v_entry_notes := NULLIF(left(btrim(COALESCE(v_entry->>'notes', '')), 500), '');

      INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id)
      VALUES (v_uid, v_acc_id, 'session_result', v_amt, v_entry_date, v_entry_notes, v_session.id);
    END LOOP;

    IF array_length(v_touched_accounts, 1) > 0 THEN
      UPDATE public.bankroll_accounts a
      SET balance = COALESCE((
        SELECT SUM(
          CASE
            WHEN t.type = 'withdrawal' THEN -abs(t.amount)
            WHEN t.type = 'deposit' THEN abs(t.amount)
            ELSE t.amount
          END
        )
        FROM public.bankroll_transactions t
        WHERE t.account_id = a.id AND t.user_id = v_uid
      ), 0),
      updated_at = now()
      WHERE a.id = ANY(v_touched_accounts) AND a.user_id = v_uid;
    END IF;

    PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

    SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.date DESC, t.created_at DESC, t.id DESC), '[]'::jsonb)
    INTO v_txs_json
    FROM public.bankroll_transactions t
    WHERE t.session_id = v_session.id AND t.user_id = v_uid;

    IF array_length(v_touched_accounts, 1) > 0 THEN
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance)), '[]'::jsonb)
      INTO v_accounts_json
      FROM public.bankroll_accounts a
      WHERE a.id = ANY(v_touched_accounts) AND a.user_id = v_uid;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'session', row_to_json(v_session)::jsonb,
    'transactions', v_txs_json,
    'deletedTransactionIds', to_jsonb(COALESCE(v_deleted_tx_ids, '{}'::uuid[])),
    'updatedAccounts', v_accounts_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_session_with_ledger(UUID, TIMESTAMPTZ, TEXT[], INT, INT, INT, NUMERIC, NUMERIC, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_session_with_ledger(UUID, TIMESTAMPTZ, TEXT[], INT, INT, INT, NUMERIC, NUMERIC, TEXT, JSONB) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delete_session_with_ledger(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_affected_accounts UUID[] := '{}'::uuid[];
  v_deleted_tx_ids UUID[] := '{}'::uuid[];
  v_updated_accounts JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_session_id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'Session % not found or unauthorized', p_session_id;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT account_id ORDER BY account_id), '{}'::uuid[])
  INTO v_affected_accounts
  FROM public.bankroll_transactions
  WHERE session_id = p_session_id AND user_id = v_uid;

  IF array_length(v_affected_accounts, 1) > 0 THEN
    PERFORM 1
    FROM public.bankroll_accounts
    WHERE id = ANY(v_affected_accounts) AND user_id = v_uid
    ORDER BY id
    FOR UPDATE;
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  WITH deleted_txs AS (
    DELETE FROM public.bankroll_transactions
    WHERE session_id = p_session_id AND user_id = v_uid
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_deleted_tx_ids FROM deleted_txs;

  DELETE FROM public.sessions WHERE id = p_session_id AND user_id = v_uid;

  IF array_length(v_affected_accounts, 1) > 0 THEN
    UPDATE public.bankroll_accounts a
    SET balance = COALESCE((
      SELECT SUM(
        CASE
          WHEN t.type = 'withdrawal' THEN -abs(t.amount)
          WHEN t.type = 'deposit' THEN abs(t.amount)
          ELSE t.amount
        END
      )
      FROM public.bankroll_transactions t
      WHERE t.account_id = a.id AND t.user_id = v_uid
    ), 0),
    updated_at = now()
    WHERE a.id = ANY(v_affected_accounts) AND a.user_id = v_uid;
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  IF array_length(v_affected_accounts, 1) > 0 THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance)), '[]'::jsonb)
    INTO v_updated_accounts
    FROM public.bankroll_accounts a
    WHERE a.id = ANY(v_affected_accounts) AND a.user_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'deletedSessionId', p_session_id,
    'deletedTransactionIds', to_jsonb(COALESCE(v_deleted_tx_ids, '{}'::uuid[])),
    'updatedAccounts', v_updated_accounts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_session_with_ledger(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_session_with_ledger(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reconcile_user_account_balances()
RETURNS JSONB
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

  PERFORM 1 FROM public.bankroll_accounts WHERE user_id = v_uid ORDER BY id FOR UPDATE;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);
  UPDATE public.bankroll_accounts a
  SET balance = COALESCE((
    SELECT SUM(
      CASE
        WHEN t.type = 'withdrawal' THEN -abs(t.amount)
        WHEN t.type = 'deposit' THEN abs(t.amount)
        ELSE t.amount
      END
    )
    FROM public.bankroll_transactions t
    WHERE t.account_id = a.id AND t.user_id = v_uid
  ), 0),
  updated_at = now()
  WHERE a.user_id = v_uid;
  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance))
    FROM public.bankroll_accounts a
    WHERE a.user_id = v_uid
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_user_account_balances() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_user_account_balances() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_all_accounts_currency(p_currency TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_updated INT := 0;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_currency NOT IN ('EUR', 'USD', 'GBP') THEN
    RAISE EXCEPTION 'Invalid currency: %', p_currency;
  END IF;

  UPDATE public.bankroll_accounts SET currency = p_currency, updated_at = now() WHERE user_id = v_uid;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  UPDATE public.profiles SET display_currency = p_currency, updated_at = now() WHERE id = v_uid;

  UPDATE public.user_private_config
  SET preferences = jsonb_set(preferences, '{currency}', to_jsonb(p_currency), true),
      updated_at = now()
  WHERE user_id = v_uid;

  RETURN jsonb_build_object('currency', p_currency, 'updatedCount', v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.update_all_accounts_currency(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_all_accounts_currency(TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.unlock_user_achievements(p_ids TEXT[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_valid CONSTANT TEXT[] := ARRAY[
    'first_win', 'mtt_100', 'mtt_500', 'mtt_1000',
    'profit_1k', 'profit_5k', 'profit_10k',
    'hours_25', 'grinder', 'streak_3', 'streak_5', 'roi_king'
  ];
  v_existing TEXT[];
  v_dates JSONB;
  v_id TEXT;
  v_now_iso TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COALESCE(achievements, '{}'::text[]) INTO v_existing
  FROM public.profiles WHERE id = v_uid FOR UPDATE;

  SELECT COALESCE(achievement_dates, '{}'::jsonb) INTO v_dates
  FROM public.user_private_config WHERE user_id = v_uid FOR UPDATE;

  IF p_ids IS NOT NULL THEN
    FOREACH v_id IN ARRAY p_ids
    LOOP
      IF v_id = ANY(v_valid) AND NOT (v_id = ANY(v_existing)) THEN
        v_existing := array_append(v_existing, v_id);
        IF NOT (v_dates ? v_id) THEN
          v_dates := jsonb_set(v_dates, ARRAY[v_id], to_jsonb(v_now_iso), true);
        END IF;
      END IF;
    END LOOP;
  END IF;

  PERFORM set_config('grindhub.allow_achievement_update', 'true', true);
  UPDATE public.profiles SET achievements = v_existing, updated_at = now() WHERE id = v_uid;
  UPDATE public.user_private_config SET achievement_dates = v_dates, updated_at = now() WHERE user_id = v_uid;
  PERFORM set_config('grindhub.allow_achievement_update', 'false', true);

  RETURN jsonb_build_object('achievements', to_jsonb(v_existing), 'achievementDates', v_dates);
END;
$$;

REVOKE ALL ON FUNCTION public.unlock_user_achievements(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unlock_user_achievements(TEXT[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.seed_demo_data(p_locale TEXT DEFAULT 'en')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_locale TEXT := CASE WHEN p_locale = 'it' THEN 'it' ELSE 'en' END;
  v_is_it BOOLEAN := (p_locale = 'it');
  v_locked UUID;
  v_ps_id UUID;
  v_gg_id UUID;
  v_wina_id UUID;
  v_skrill_id UUID;
  v_bank_id UUID;
  v_s_id UUID;
  v_today_noon TIMESTAMPTZ := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '12 hours';
  v_now_iso TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ach_ids TEXT[] := ARRAY['first_win', 'mtt_100', 'profit_1k', 'hours_25', 'roi_king'];
  v_ach_dates JSONB;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM set_config('grindhub.allow_demo_transition', 'true', true);
  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);
  PERFORM set_config('grindhub.allow_achievement_update', 'true', true);

  UPDATE public.user_private_config
  SET demo_status = 'active',
      preferences = jsonb_set(preferences, '{locale}', to_jsonb(v_locale), true),
      updated_at = now()
  WHERE user_id = v_uid
    AND demo_status = 'uninitialized'
    AND NOT EXISTS (SELECT 1 FROM public.sessions WHERE user_id = v_uid)
    AND NOT EXISTS (SELECT 1 FROM public.bankroll_accounts WHERE user_id = v_uid)
  RETURNING user_id INTO v_locked;

  IF v_locked IS NULL THEN
    PERFORM set_config('grindhub.allow_demo_transition', 'false', true);
    PERFORM set_config('grindhub.allow_ledger_write', 'false', true);
    PERFORM set_config('grindhub.allow_achievement_update', 'false', true);
    RETURN jsonb_build_object('seeded', false);
  END IF;

  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'pokerstars', 'PokerStars', 0, 'EUR', 'poker_room') RETURNING id INTO v_ps_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'ggpoker', 'GGPoker', 0, 'EUR', 'poker_room') RETURNING id INTO v_gg_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'winamax', 'Winamax', 0, 'EUR', 'poker_room') RETURNING id INTO v_wina_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'other', 'Skrill Grind Wallet', 0, 'EUR', 'e_wallet') RETURNING id INTO v_skrill_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'other', CASE WHEN v_is_it THEN 'Fineco Conto Personale' ELSE 'Personal Bank Account' END, 0, 'EUR', 'bank_account')
  RETURNING id INTO v_bank_id;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes) VALUES
    (v_uid, v_ps_id, 'deposit', 1200, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_gg_id, 'deposit', 1000, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_wina_id, 'deposit', 600, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_skrill_id, 'deposit', 1500, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_bank_id, 'deposit', 4800, v_today_noon - interval '29 days', 'Initial Balance');

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '26 days', ARRAY['pokerstars','ggpoker'], 280, 28, 6, 560, 880,
    CASE WHEN v_is_it THEN '[DEMO] Sessione serale MTT: 4° posto al Bounty Builder €20' ELSE '[DEMO] Evening MTT session: 4th place in €20 Bounty Builder' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 220, v_today_noon - interval '26 days', 'MTT Session (28 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', 100, v_today_noon - interval '26 days', 'MTT Session (28 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '22 days', ARRAY['pokerstars','winamax'], 240, 24, 3, 480, 290,
    CASE WHEN v_is_it THEN '[DEMO] Pochi spot favorevoli in late stage, persi 2 flip a 15 left' ELSE '[DEMO] Few favorable late-stage spots, lost 2 flips with 15 left' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', -110, v_today_noon - interval '22 days', 'MTT Session (24 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', -80, v_today_noon - interval '22 days', 'MTT Session (24 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '18 days', ARRAY['pokerstars','ggpoker','winamax'], 360, 36, 8, 780, 1420,
    CASE WHEN v_is_it THEN '[DEMO] Domenicale solido: Final Table al Mini Million e 2° nel €15 PKO!' ELSE '[DEMO] Solid Sunday grind: Mini Million Final Table and 2nd in €15 PKO!' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 260, v_today_noon - interval '18 days', 'MTT Session (36 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', 280, v_today_noon - interval '18 days', 'MTT Session (36 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 100, v_today_noon - interval '18 days', 'MTT Session (36 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '14 days', ARRAY['ggpoker','winamax'], 250, 26, 5, 520, 700,
    CASE WHEN v_is_it THEN '[DEMO] Grind infrasettimanale costante, ottime taglie sui PKO' ELSE '[DEMO] Steady mid-week grind, strong PKO bounty pickups' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_gg_id, 'session_result', 110, v_today_noon - interval '14 days', 'MTT Session (26 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 70, v_today_noon - interval '14 days', 'MTT Session (26 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '11 days', ARRAY['pokerstars','ggpoker'], 270, 30, 4, 620, 380,
    CASE WHEN v_is_it THEN '[DEMO] Cooler KK vs AA in bolla FT sul €30 Daily' ELSE '[DEMO] Cooler KK vs AA on the FT bubble in €30 Daily' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', -140, v_today_noon - interval '11 days', 'MTT Session (30 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', -100, v_today_noon - interval '11 days', 'MTT Session (30 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '8 days', ARRAY['pokerstars','winamax'], 310, 32, 7, 640, 1050,
    CASE WHEN v_is_it THEN '[DEMO] 2° posto al Colosseum €20 e buoni piazzamenti su Winamax' ELSE '[DEMO] 2nd place in €20 Colosseum and solid runs on Winamax' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 280, v_today_noon - interval '8 days', 'MTT Session (32 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 130, v_today_noon - interval '8 days', 'MTT Session (32 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '6 days', ARRAY['pokerstars','ggpoker'], 340, 35, 8, 740, 1260,
    CASE WHEN v_is_it THEN '[DEMO] Grande domenica! 3° posto al €25 Sunday Special PKO' ELSE '[DEMO] Big Sunday! 3rd place in €25 Sunday Special PKO' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 340, v_today_noon - interval '6 days', 'MTT Session (35 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', 180, v_today_noon - interval '6 days', 'MTT Session (35 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '4 days', ARRAY['ggpoker','winamax'], 220, 22, 3, 440, 290,
    CASE WHEN v_is_it THEN '[DEMO] Sessione infrasettimanale corta, card dead nel finale' ELSE '[DEMO] Short mid-week session, card dead late' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_gg_id, 'session_result', -90, v_today_noon - interval '4 days', 'MTT Session (22 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', -60, v_today_noon - interval '4 days', 'MTT Session (22 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '2 days', ARRAY['pokerstars','winamax'], 260, 28, 6, 560, 750,
    CASE WHEN v_is_it THEN '[DEMO] Deep run sul €20 Battle Royale e ottimo ITM %' ELSE '[DEMO] Deep run in €20 Battle Royale and strong ITM %' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 90, v_today_noon - interval '2 days', 'MTT Session (28 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 100, v_today_noon - interval '2 days', 'MTT Session (28 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '1 day', ARRAY['pokerstars','ggpoker','winamax'], 320, 34, 7, 700, 1000,
    CASE WHEN v_is_it THEN '[DEMO] Chiusa la settimana in spinta con FT sul €30 Bounty Hunter!' ELSE '[DEMO] Closed the week strong with €30 Bounty Hunter FT!' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_gg_id, 'session_result', 200, v_today_noon - interval '1 day', 'MTT Session (34 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 100, v_today_noon - interval '1 day', 'MTT Session (34 events)', v_s_id);

  UPDATE public.bankroll_accounts a
  SET balance = COALESCE((
    SELECT SUM(
      CASE
        WHEN t.type = 'withdrawal' THEN -abs(t.amount)
        WHEN t.type = 'deposit' THEN abs(t.amount)
        ELSE t.amount
      END
    )
    FROM public.bankroll_transactions t
    WHERE t.account_id = a.id AND t.user_id = v_uid
  ), 0),
  updated_at = now()
  WHERE a.user_id = v_uid;

  INSERT INTO public.goals (user_id, title, description, type, target_value, current_value, deadline, status, created_at) VALUES
    (
      v_uid,
      CASE WHEN v_is_it THEN '[DEMO] Volume Mensile: 400 MTT' ELSE '[DEMO] Monthly Volume: 400 MTT' END,
      CASE WHEN v_is_it THEN 'Mantenere costanza di volume sulle 3 room principali' ELSE 'Maintain consistent volume across the 3 main rooms' END,
      'volume', 400, 295, v_today_noon + interval '14 days', 'active', v_today_noon - interval '26 days'
    ),
    (
      v_uid,
      CASE WHEN v_is_it THEN '[DEMO] Target Profitto: €2.500' ELSE '[DEMO] Profit Target: €2,500' END,
      CASE WHEN v_is_it THEN 'Obiettivo profitto netto MTT per il mese corrente' ELSE 'Net MTT profit goal for the current month' END,
      'profit', 2500, 1980, v_today_noon + interval '14 days', 'active', v_today_noon - interval '26 days'
    ),
    (
      v_uid,
      CASE WHEN v_is_it THEN '[DEMO] Bankroll Level-Up: €6.000' ELSE '[DEMO] Bankroll Level-Up: €6,000' END,
      CASE WHEN v_is_it THEN 'Raggiungere €6.000 di Playable Bankroll per shot ABI €35' ELSE 'Reach €6,000 Playable Bankroll to take a shot at €35 ABI' END,
      'bankroll', 6000, 4780, v_today_noon + interval '30 days', 'active', v_today_noon - interval '26 days'
    );

  SELECT jsonb_object_agg(aid, to_jsonb(v_now_iso)) INTO v_ach_dates
  FROM unnest(v_ach_ids) AS aid;

  UPDATE public.profiles
  SET platforms = ARRAY['pokerstars', 'ggpoker', 'winamax'],
      achievements = v_ach_ids,
      updated_at = now()
  WHERE id = v_uid;

  UPDATE public.user_private_config
  SET achievement_dates = v_ach_dates,
      updated_at = now()
  WHERE user_id = v_uid;

  PERFORM set_config('grindhub.allow_demo_transition', 'false', true);
  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);
  PERFORM set_config('grindhub.allow_achievement_update', 'false', true);

  RETURN jsonb_build_object('seeded', true);
END;
$$;

REVOKE ALL ON FUNCTION public.seed_demo_data(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_demo_data(TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.clear_demo_data()
RETURNS JSONB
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

  PERFORM set_config('grindhub.allow_demo_transition', 'true', true);
  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);
  PERFORM set_config('grindhub.allow_achievement_update', 'true', true);

  DELETE FROM public.bankroll_transactions WHERE user_id = v_uid;
  DELETE FROM public.sessions WHERE user_id = v_uid;
  DELETE FROM public.goals WHERE user_id = v_uid;
  DELETE FROM public.social_comments WHERE author_id = v_uid;
  DELETE FROM public.social_kudos WHERE user_id = v_uid;
  DELETE FROM public.social_follows WHERE follower_id = v_uid;
  DELETE FROM public.social_posts WHERE author_id = v_uid;
  DELETE FROM public.bankroll_accounts WHERE user_id = v_uid;

  UPDATE public.profiles
  SET platforms = '{}',
      achievements = '{}',
      updated_at = now()
  WHERE id = v_uid;

  UPDATE public.user_private_config
  SET demo_status = 'cleared',
      achievement_dates = '{}'::jsonb,
      updated_at = now()
  WHERE user_id = v_uid;

  PERFORM set_config('grindhub.allow_demo_transition', 'false', true);
  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);
  PERFORM set_config('grindhub.allow_achievement_update', 'false', true);

  RETURN jsonb_build_object('cleared', true);
END;
$$;

REVOKE ALL ON FUNCTION public.clear_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_demo_data() TO authenticated, service_role;

-- ============================================================
-- 7. Privacy-Aware Public Read RPCs (SECURITY DEFINER)
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_player_public_stats(target_user_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_privacy JSONB;
  v_demo_status TEXT;
  v_total_profit NUMERIC := 0;
  v_total_buy_ins NUMERIC := 0;
  v_total_cashes NUMERIC := 0;
  v_total_sessions BIGINT := 0;
  v_total_tournaments BIGINT := 0;
  v_cashes_count BIGINT := 0;
  v_total_minutes BIGINT := 0;
  v_biggest_win NUMERIC := 0;
  v_roi NUMERIC := 0;
  v_itm NUMERIC := 0;
  v_avg_buy_in NUMERIC := 0;
  v_hourly_rate NUMERIC := 0;
  v_current_streak INT := 0;
  v_streak_dir INT := 0;
  v_first BOOLEAN := true;
  v_rec RECORD;
BEGIN
  IF NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT c.privacy, c.demo_status
  INTO v_privacy, v_demo_status
  FROM public.profiles p
  LEFT JOIN public.user_private_config c ON c.user_id = p.id
  WHERE p.id = target_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF COALESCE(v_demo_status, 'uninitialized') <> 'cleared' THEN
    RETURN json_build_object(
      'totalProfit', NULL, 'roi', NULL, 'itm', NULL,
      'totalSessions', NULL, 'totalTournaments', NULL,
      'avgBuyIn', NULL, 'hourlyRate', NULL, 'biggestWin', NULL, 'currentStreak', NULL
    );
  END IF;

  SELECT
    COUNT(*)::bigint,
    COALESCE(SUM(event_count), 0)::bigint,
    COALESCE(SUM(cashes_count), 0)::bigint,
    COALESCE(SUM(total_buy_ins), 0),
    COALESCE(SUM(total_cashes), 0),
    COALESCE(SUM(total_cashes - total_buy_ins), 0),
    COALESCE(SUM(duration), 0)::bigint,
    GREATEST(COALESCE(MAX(total_cashes - total_buy_ins), 0), 0)
  INTO
    v_total_sessions, v_total_tournaments, v_cashes_count,
    v_total_buy_ins, v_total_cashes, v_total_profit, v_total_minutes, v_biggest_win
  FROM public.sessions
  WHERE user_id = target_user_id;

  FOR v_rec IN
    SELECT (total_cashes - total_buy_ins) AS profit
    FROM public.sessions
    WHERE user_id = target_user_id
    ORDER BY date DESC, created_at DESC, id DESC
  LOOP
    IF v_first THEN
      v_first := false;
      IF v_rec.profit > 0 THEN v_streak_dir := 1; v_current_streak := 1;
      ELSIF v_rec.profit < 0 THEN v_streak_dir := -1; v_current_streak := -1;
      ELSE EXIT; END IF;
    ELSE
      IF v_streak_dir = 1 AND v_rec.profit > 0 THEN v_current_streak := v_current_streak + 1;
      ELSIF v_streak_dir = -1 AND v_rec.profit < 0 THEN v_current_streak := v_current_streak - 1;
      ELSE EXIT; END IF;
    END IF;
  END LOOP;

  IF v_total_buy_ins > 0 THEN
    v_roi := ROUND(((v_total_profit / v_total_buy_ins) * 100)::NUMERIC, 2);
  END IF;
  IF v_total_tournaments > 0 THEN
    v_itm := ROUND(((v_cashes_count::NUMERIC / v_total_tournaments::NUMERIC) * 100)::NUMERIC, 2);
    v_avg_buy_in := ROUND((v_total_buy_ins / v_total_tournaments::NUMERIC)::NUMERIC, 2);
  END IF;
  IF v_total_minutes > 0 THEN
    v_hourly_rate := ROUND((v_total_profit / (v_total_minutes::NUMERIC / 60.0))::NUMERIC, 2);
  END IF;

  RETURN json_build_object(
    'totalProfit', CASE WHEN COALESCE((v_privacy->>'showProfit')::BOOLEAN, false) THEN v_total_profit ELSE NULL END,
    'roi', CASE WHEN COALESCE((v_privacy->>'showROI')::BOOLEAN, true) THEN v_roi ELSE NULL END,
    'itm', CASE WHEN COALESCE((v_privacy->>'showITM')::BOOLEAN, true) THEN v_itm ELSE NULL END,
    'totalSessions', CASE WHEN COALESCE((v_privacy->>'showVolume')::BOOLEAN, true) THEN v_total_sessions ELSE NULL END,
    'totalTournaments', CASE WHEN COALESCE((v_privacy->>'showVolume')::BOOLEAN, true) THEN v_total_tournaments ELSE NULL END,
    'avgBuyIn', CASE WHEN COALESCE((v_privacy->>'showAvgBuyIn')::BOOLEAN, false) THEN v_avg_buy_in ELSE NULL END,
    'hourlyRate', CASE WHEN COALESCE((v_privacy->>'showHourlyRate')::BOOLEAN, false) THEN v_hourly_rate ELSE NULL END,
    'biggestWin', CASE WHEN COALESCE((v_privacy->>'showBiggestWin')::BOOLEAN, false) THEN v_biggest_win ELSE NULL END,
    'currentStreak', CASE WHEN COALESCE((v_privacy->>'showCurrentStreak')::BOOLEAN, true) THEN v_current_streak ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_player_public_stats(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_public_stats(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_community_leaderboard()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN COALESCE((
    WITH eligible_profiles AS (
      SELECT
        pr.id,
        pr.display_name,
        pr.username,
        pr.avatar_url,
        pr.display_currency,
        c.privacy
      FROM public.profiles pr
      JOIN public.user_private_config c ON c.user_id = pr.id
      WHERE c.demo_status = 'cleared'
        AND COALESCE((c.privacy->>'showVolume')::boolean, true) = true
    ),
    session_agg AS (
      SELECT
        s.user_id,
        COUNT(s.id)::bigint AS sessions_logged,
        COALESCE(SUM(s.event_count), 0)::bigint AS mtts_logged,
        COALESCE(SUM(s.total_buy_ins), 0) AS total_buy_ins,
        COALESCE(SUM(s.total_cashes - s.total_buy_ins), 0) AS total_profit
      FROM public.sessions s
      JOIN eligible_profiles ep ON ep.id = s.user_id
      GROUP BY s.user_id
      HAVING COUNT(s.id) > 0
    ),
    kudos_agg AS (
      SELECT
        sp.author_id,
        COUNT(k.user_id)::bigint AS kudos_received
      FROM public.social_posts sp
      JOIN public.social_kudos k ON k.post_id = sp.id
      WHERE sp.is_public = true
      GROUP BY sp.author_id
    )
    SELECT jsonb_agg(row_to_json(t)::jsonb ORDER BY t."mttsLogged" DESC, t."kudosReceived" DESC, t.id ASC)
    FROM (
      SELECT
        ep.id,
        ep.display_name AS name,
        ep.username,
        ep.avatar_url AS avatar,
        ep.display_currency AS currency,
        sa.sessions_logged AS "sessionsLogged",
        sa.mtts_logged AS "mttsLogged",
        CASE
          WHEN COALESCE((ep.privacy->>'showProfit')::boolean, false)
          THEN sa.total_profit
          ELSE NULL
        END AS "netProfit",
        CASE
          WHEN COALESCE((ep.privacy->>'showROI')::boolean, true) AND sa.total_buy_ins > 0
          THEN ROUND(((sa.total_profit / sa.total_buy_ins) * 100)::numeric, 1)
          ELSE NULL
        END AS roi,
        COALESCE(ka.kudos_received, 0)::bigint AS "kudosReceived"
      FROM eligible_profiles ep
      JOIN session_agg sa ON sa.user_id = ep.id
      LEFT JOIN kudos_agg ka ON ka.author_id = ep.id
      ORDER BY sa.mtts_logged DESC, COALESCE(ka.kudos_received, 0) DESC, ep.id ASC
      LIMIT 10
    ) t
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_community_leaderboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_community_leaderboard() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fetch_social_feed(
  p_mode TEXT DEFAULT 'global',
  p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
  p_cursor_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
      sp.data,
      sp.session_data,
      sp.is_public,
      sp.created_at,
      pr.username AS author_username,
      pr.display_name AS author_display_name,
      pr.avatar_url AS author_avatar_url,
      pr.display_currency AS author_display_currency
    FROM public.social_posts sp
    JOIN public.profiles pr ON pr.id = sp.author_id
    LEFT JOIN public.user_private_config cfg ON cfg.user_id = sp.author_id
    WHERE (sp.author_id = v_caller OR (sp.is_public = true AND COALESCE(cfg.demo_status, 'uninitialized') <> 'active'))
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
    GROUP BY k.post_id
  ),
  comment_counts AS (
    SELECT
      c.post_id,
      COUNT(*)::int AS comments_count
    FROM public.social_comments c
    JOIN page p ON p.id = c.post_id
    GROUP BY c.post_id
  ),
  recent_comments AS (
    SELECT
      ranked.post_id,
      jsonb_agg(
        jsonb_build_object(
          'id', ranked.id,
          'author_id', ranked.author_id,
          'content', ranked.content,
          'created_at', ranked.created_at,
          'author', jsonb_build_object(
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
    ) ranked
    WHERE ranked.rn <= 20
    GROUP BY ranked.post_id
  )
  SELECT jsonb_build_object(
    'posts', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'author_id', p.author_id,
          'type', p.type,
          'content', p.content,
          'data', p.data,
          'session_data', p.session_data,
          'is_public', p.is_public,
          'created_at', p.created_at,
          'author', jsonb_build_object(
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

-- ============================================================
-- 8. Least-Privilege Table Grants
-- ============================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE DELETE ON public.profiles FROM authenticated;
REVOKE DELETE ON public.user_private_config FROM authenticated;

-- ============================================================
-- 9. 360 Audit Pre-Production Remediation (20261126040000)
-- ============================================================
-- ------------------------------------------------------------
-- 1. Safe JSONB Boolean Extractor (Eliminates Leaderboard/Stats 22P02 DoS)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.safe_jsonb_bool(
  p_obj JSONB,
  p_key TEXT,
  p_default BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_obj IS NOT NULL
      AND pg_catalog.jsonb_typeof(p_obj) = 'object'
      AND (p_obj ? p_key)
      AND pg_catalog.jsonb_typeof(p_obj -> p_key) = 'boolean'
    THEN (p_obj ->> p_key)::boolean
    ELSE p_default
  END;
$$;

REVOKE ALL ON FUNCTION private.safe_jsonb_bool(JSONB, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.safe_jsonb_bool(JSONB, TEXT, BOOLEAN) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 2. Harden `user_private_config` (JSONB Shape + Trigger Normalization)
--    & Add `terms_accepted_at` Timestamp
-- ------------------------------------------------------------
ALTER TABLE public.user_private_config
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

UPDATE public.user_private_config
SET privacy = '{"showProfit":false,"showROI":true,"showITM":true,"showVolume":true,"showAvgBuyIn":false,"showHourlyRate":false,"showBiggestWin":false,"showCurrentStreak":true,"autoShareGoals":false}'::jsonb
WHERE jsonb_typeof(privacy) <> 'object';

UPDATE public.user_private_config
SET preferences = '{"theme":"dark","locale":"en","currency":"EUR","defaultPlatform":"pokerstars","autoShareSessions":false}'::jsonb
WHERE jsonb_typeof(preferences) <> 'object';

UPDATE public.user_private_config
SET achievement_dates = '{}'::jsonb
WHERE jsonb_typeof(achievement_dates) <> 'object';

ALTER TABLE public.user_private_config
  DROP CONSTRAINT IF EXISTS chk_private_config_privacy_obj,
  DROP CONSTRAINT IF EXISTS chk_private_config_preferences_obj,
  DROP CONSTRAINT IF EXISTS chk_private_config_ach_dates_obj;

ALTER TABLE public.user_private_config
  ADD CONSTRAINT chk_private_config_privacy_obj CHECK (jsonb_typeof(privacy) = 'object'),
  ADD CONSTRAINT chk_private_config_preferences_obj CHECK (jsonb_typeof(preferences) = 'object'),
  ADD CONSTRAINT chk_private_config_ach_dates_obj CHECK (jsonb_typeof(achievement_dates) = 'object');

CREATE OR REPLACE FUNCTION public.protect_private_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_priv JSONB;
  v_pref JSONB;
  v_currency TEXT;
  v_locale TEXT;
  v_platform TEXT;
BEGIN
  IF current_user = 'authenticated' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.demo_status IS DISTINCT FROM 'uninitialized'
         AND pg_catalog.current_setting('grindhub.allow_demo_transition', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct demo_status modification prohibited';
      END IF;
      IF NEW.achievement_dates IS DISTINCT FROM '{}'::jsonb
         AND pg_catalog.current_setting('grindhub.allow_achievement_update', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct achievement_dates modification prohibited';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.demo_status IS DISTINCT FROM OLD.demo_status
         AND pg_catalog.current_setting('grindhub.allow_demo_transition', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct demo_status modification prohibited';
      END IF;
      IF NEW.achievement_dates IS DISTINCT FROM OLD.achievement_dates
         AND pg_catalog.current_setting('grindhub.allow_achievement_update', true) IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Direct achievement_dates modification prohibited';
      END IF;
      IF OLD.terms_accepted_at IS NOT NULL AND NEW.terms_accepted_at IS DISTINCT FROM OLD.terms_accepted_at THEN
        NEW.terms_accepted_at := OLD.terms_accepted_at;
      END IF;
    END IF;
  END IF;

  -- Strictly normalize `privacy` JSONB to whitelisted boolean keys (prevents 22P02 DoS)
  v_priv := COALESCE(NEW.privacy, '{}'::jsonb);
  IF pg_catalog.jsonb_typeof(v_priv) <> 'object' THEN
    v_priv := '{}'::jsonb;
  END IF;
  NEW.privacy := pg_catalog.jsonb_build_object(
    'showProfit', private.safe_jsonb_bool(v_priv, 'showProfit', false),
    'showROI', private.safe_jsonb_bool(v_priv, 'showROI', true),
    'showITM', private.safe_jsonb_bool(v_priv, 'showITM', true),
    'showVolume', private.safe_jsonb_bool(v_priv, 'showVolume', true),
    'showAvgBuyIn', private.safe_jsonb_bool(v_priv, 'showAvgBuyIn', false),
    'showHourlyRate', private.safe_jsonb_bool(v_priv, 'showHourlyRate', false),
    'showBiggestWin', private.safe_jsonb_bool(v_priv, 'showBiggestWin', false),
    'showCurrentStreak', private.safe_jsonb_bool(v_priv, 'showCurrentStreak', true),
    'autoShareGoals', private.safe_jsonb_bool(v_priv, 'autoShareGoals', false)
  );

  -- Strictly normalize `preferences` JSONB
  v_pref := COALESCE(NEW.preferences, '{}'::jsonb);
  IF pg_catalog.jsonb_typeof(v_pref) <> 'object' THEN
    v_pref := '{}'::jsonb;
  END IF;
  v_currency := CASE
    WHEN v_pref ->> 'currency' IN ('EUR', 'USD', 'GBP') THEN v_pref ->> 'currency'
    ELSE 'EUR'
  END;
  v_locale := CASE
    WHEN v_pref ->> 'locale' IN ('en', 'it') THEN v_pref ->> 'locale'
    ELSE 'en'
  END;
  v_platform := CASE
    WHEN v_pref ->> 'defaultPlatform' IN ('pokerstars', 'ggpoker', '888poker', 'winamax', 'partypoker', 'natural8', 'wpn', 'chico', 'ipoker', 'other')
      THEN v_pref ->> 'defaultPlatform'
    ELSE 'pokerstars'
  END;
  NEW.preferences := pg_catalog.jsonb_build_object(
    'theme', 'dark',
    'locale', v_locale,
    'currency', v_currency,
    'defaultPlatform', v_platform,
    'autoShareSessions', private.safe_jsonb_bool(v_pref, 'autoShareSessions', false)
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_private_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_private_config() TO authenticated, service_role;

-- ------------------------------------------------------------
-- 3. Profiles: Opt-Out Directory (`is_discoverable`), Self-Hosted Avatars,
--    Reserved Usernames, Non-PII OAuth Defaults & Cleared-User Visibility
-- ------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_discoverable BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS chk_profiles_avatar_url,
  DROP CONSTRAINT IF EXISTS chk_profiles_reserved_username;

ALTER TABLE public.profiles
  ADD CONSTRAINT chk_profiles_avatar_url CHECK (
    avatar_url IS NULL
    OR avatar_url = ''
    OR avatar_url ~ '^/avatars/[a-z0-9-]+\.(svg|png|webp)$'
    OR (
      char_length(avatar_url) <= 500
      AND avatar_url ~ '^https://(lh3\.googleusercontent\.com|api\.dicebear\.com|[a-z0-9-]+\.supabase\.co)/'
    )
  ),
  ADD CONSTRAINT chk_profiles_reserved_username CHECK (
    lower(username) NOT IN (
      'admin', 'administrator', 'root', 'support', 'moderator',
      'mod', 'grindhub', 'official', 'system', 'privacy', 'security', 'help'
    )
  );

DROP POLICY IF EXISTS "Profiles viewable by authenticated users" ON public.profiles;
CREATE POLICY "Profiles viewable by authenticated users" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    private.is_active_user()
    AND (
      id = (SELECT auth.uid())
      OR (private.is_cleared_user(id) AND is_discoverable = true)
    )
  );

-- Also protect `profiles.achievements` on INSERT
CREATE OR REPLACE FUNCTION public.protect_profile_achievements()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND pg_catalog.current_setting('grindhub.allow_achievement_update', true) IS DISTINCT FROM 'true' THEN
    IF TG_OP = 'INSERT' AND COALESCE(pg_catalog.array_length(NEW.achievements, 1), 0) > 0 THEN
      RAISE EXCEPTION 'Direct achievements modification prohibited';
    ELSIF TG_OP = 'UPDATE' AND NEW.achievements IS DISTINCT FROM OLD.achievements THEN
      RAISE EXCEPTION 'Direct achievements modification prohibited';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_achievements() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_profile_achievements() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_protect_profile_achievements ON public.profiles;
CREATE TRIGGER trg_protect_profile_achievements
  BEFORE INSERT OR UPDATE OF achievements ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_achievements();

-- GDPR Art. 25 Privacy-by-Default on Google OAuth signup:
-- Do NOT auto-expose real Google full name / photo in public profiles until user edits profile.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_suffix TEXT;
  final_username TEXT;
  v_display_name TEXT;
  v_attempt INT := 0;
BEGIN
  v_suffix := substr(md5(new.id::text), 1, 6);
  final_username := 'grinder_' || v_suffix;
  v_display_name := 'Grinder ' || upper(substr(v_suffix, 1, 4));

  LOOP
    v_attempt := v_attempt + 1;
    BEGIN
      INSERT INTO public.profiles (id, username, display_name, avatar_url, display_currency, is_discoverable)
      VALUES (
        new.id,
        final_username,
        v_display_name,
        NULL,
        'EUR',
        true
      )
      ON CONFLICT (id) DO NOTHING;

      EXIT;
    EXCEPTION WHEN unique_violation THEN
      final_username := 'grinder_' || substr(md5(new.id::text || clock_timestamp()::text || v_attempt::text), 1, 10);
    END;
  END LOOP;

  INSERT INTO public.user_private_config (user_id)
  VALUES (new.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- 4. Goals: Calendar `start_date` & Organic Bankroll Tracking
-- ------------------------------------------------------------
ALTER TABLE public.goals
  ADD COLUMN IF NOT EXISTS start_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS exclude_deposits BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS baseline_value NUMERIC NOT NULL DEFAULT 0;

UPDATE public.goals
SET start_date = created_at
WHERE start_date IS NULL;

ALTER TABLE public.goals
  ALTER COLUMN start_date SET DEFAULT now();

ALTER TABLE public.goals
  DROP CONSTRAINT IF EXISTS chk_goals_baseline_finite;

ALTER TABLE public.goals
  ADD CONSTRAINT chk_goals_baseline_finite CHECK (
    baseline_value <> 'NaN'::numeric AND abs(baseline_value) < 1e12
  );

-- ------------------------------------------------------------
-- 5. Social Moderation & Privacy: `user_blocks`, `content_reports`,
--    Follows Privacy, Server Post Verification & Rate Limits
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  blocked_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_user_blocks_no_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked_id ON public.user_blocks (blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own blocks." ON public.user_blocks;
CREATE POLICY "Users can view their own blocks." ON public.user_blocks
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = blocker_id);

DROP POLICY IF EXISTS "Users can insert their own blocks." ON public.user_blocks;
CREATE POLICY "Users can insert their own blocks." ON public.user_blocks
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = blocker_id
    AND private.is_active_user()
  );

DROP POLICY IF EXISTS "Users can delete their own blocks." ON public.user_blocks;
CREATE POLICY "Users can delete their own blocks." ON public.user_blocks
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = blocker_id);

REVOKE ALL ON TABLE public.user_blocks FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_blocks TO authenticated;

CREATE TABLE IF NOT EXISTS public.content_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('post', 'comment', 'user')),
  target_post_id UUID REFERENCES public.social_posts(id) ON DELETE CASCADE,
  target_comment_id UUID REFERENCES public.social_comments(id) ON DELETE CASCADE,
  target_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'scam_phishing', 'impersonation', 'illegal_content', 'other')),
  details TEXT CONSTRAINT chk_content_reports_details_len CHECK (details IS NULL OR char_length(details) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_content_reports_target_ref CHECK (
    (target_type = 'post' AND target_post_id IS NOT NULL)
    OR (target_type = 'comment' AND target_comment_id IS NOT NULL)
    OR (target_type = 'user' AND target_user_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_content_reports_reporter ON public.content_reports (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_reports_post ON public.content_reports (target_post_id) WHERE target_post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_content_reports_comment ON public.content_reports (target_comment_id) WHERE target_comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_content_reports_user ON public.content_reports (target_user_id) WHERE target_user_id IS NOT NULL;

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own reports." ON public.content_reports;
CREATE POLICY "Users can view their own reports." ON public.content_reports
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = reporter_id);

DROP POLICY IF EXISTS "Users can insert their own reports." ON public.content_reports;
CREATE POLICY "Users can insert their own reports." ON public.content_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = reporter_id
    AND private.is_active_user()
  );

REVOKE ALL ON TABLE public.content_reports FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.content_reports TO authenticated;

-- Restrict `social_follows` SELECT to participants only (protects community social graph)
DROP POLICY IF EXISTS "Follows viewable by authenticated" ON public.social_follows;
CREATE POLICY "Follows viewable by authenticated" ON public.social_follows
  FOR SELECT TO authenticated
  USING (
    private.is_active_user()
    AND (follower_id = (SELECT auth.uid()) OR following_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Users can insert their own follows." ON public.social_follows;
CREATE POLICY "Users can insert their own follows." ON public.social_follows
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = follower_id
    AND private.is_cleared_user((SELECT auth.uid()))
    AND private.is_cleared_user(following_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = follower_id AND ub.blocked_id = following_id)
         OR (ub.blocker_id = following_id AND ub.blocked_id = follower_id)
    )
  );

-- RPC for safe follow counts (public cleared profiles) and follower/following lists (own profile only)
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

  IF target_user_id <> v_caller AND NOT private.is_cleared_user(target_user_id) THEN
    RETURN jsonb_build_object(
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
    AND private.is_cleared_user(sf.follower_id);

  SELECT COUNT(*)::bigint INTO v_following_count
  FROM public.social_follows sf
  JOIN public.profiles pr ON pr.id = sf.following_id
  WHERE sf.follower_id = target_user_id
    AND private.is_cleared_user(sf.following_id);

  IF target_user_id = v_caller THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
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
      AND private.is_cleared_user(sf.follower_id);

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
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
      AND private.is_cleared_user(sf.following_id);
  END IF;

  RETURN jsonb_build_object(
    'followersCount', v_followers_count,
    'followingCount', v_following_count,
    'followers', v_followers,
    'following', v_following
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_follow_summary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_follow_summary(UUID) TO authenticated, service_role;

-- Enforce server-side post integrity & rate limit (blocks forged session_data / milestones)
CREATE OR REPLACE FUNCTION public.enforce_social_post_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_count INT;
  v_sid UUID;
  v_sess RECORD;
  v_currency TEXT;
  v_achievements TEXT[];
  v_goal RECORD;
  v_ach_id TEXT;
BEGIN
  IF current_user = 'authenticated' THEN
    SELECT COUNT(*)::int INTO v_recent_count
    FROM public.social_posts
    WHERE author_id = NEW.author_id
      AND created_at > now() - interval '10 minutes';

    IF v_recent_count >= 15 THEN
      RAISE EXCEPTION 'Rate limit exceeded: please wait before posting again';
    END IF;
  END IF;

  SELECT COALESCE(display_currency, 'EUR'), COALESCE(achievements, '{}'::text[])
  INTO v_currency, v_achievements
  FROM public.profiles
  WHERE id = NEW.author_id;

  IF NEW.type = 'session_result' THEN
    IF NEW.session_data IS NULL OR pg_catalog.jsonb_typeof(NEW.session_data) <> 'object' OR NULLIF(NEW.session_data ->> 'id', '') IS NULL THEN
      RAISE EXCEPTION 'session_result posts require a valid linked session id';
    END IF;

    BEGIN
      v_sid := (NEW.session_data ->> 'id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid session_data.id UUID';
    END;

    SELECT id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes
    INTO v_sess
    FROM public.sessions
    WHERE id = v_sid AND user_id = NEW.author_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked session % not found or unauthorized', v_sid;
    END IF;

    -- Replace client-supplied metrics with canonical server record (never includes private notes)
    NEW.session_data := pg_catalog.jsonb_build_object(
      'id', v_sess.id,
      'date', v_sess.date,
      'platforms', pg_catalog.to_jsonb(v_sess.platforms),
      'duration', v_sess.duration,
      'eventCount', v_sess.event_count,
      'cashesCount', v_sess.cashes_count,
      'totalBuyIns', v_sess.total_buy_ins,
      'totalCashes', v_sess.total_cashes,
      'currency', v_currency
    );
  ELSIF NEW.type = 'milestone' THEN
    IF NEW.data IS NULL OR pg_catalog.jsonb_typeof(NEW.data) <> 'object' OR NULLIF(NEW.data ->> 'achievementId', '') IS NULL THEN
      RAISE EXCEPTION 'milestone posts require a valid unlocked achievementId';
    END IF;
    v_ach_id := NEW.data ->> 'achievementId';
    IF NOT (v_ach_id = ANY(v_achievements)) THEN
      RAISE EXCEPTION 'Achievement % not unlocked for this user', v_ach_id;
    END IF;
  ELSIF NEW.type = 'goal_completed' THEN
    IF NEW.data IS NULL OR pg_catalog.jsonb_typeof(NEW.data) <> 'object' OR NULLIF(NEW.data ->> 'goalId', '') IS NULL THEN
      RAISE EXCEPTION 'goal_completed posts require a valid linked goalId';
    END IF;

    BEGIN
      v_sid := (NEW.data ->> 'goalId')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid data.goalId UUID';
    END;

    SELECT id, title, type, target_value, status
    INTO v_goal
    FROM public.goals
    WHERE id = v_sid AND user_id = NEW.author_id;

    IF NOT FOUND OR v_goal.status <> 'completed' THEN
      RAISE EXCEPTION 'Goal is not completed or unauthorized';
    END IF;

    NEW.data := pg_catalog.jsonb_build_object(
      'goalId', v_goal.id,
      'goalTitle', v_goal.title,
      'goalType', v_goal.type,
      'currency', v_currency,
      'target', v_goal.target_value
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_social_post_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_social_post_integrity() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_enforce_social_post_integrity ON public.social_posts;
CREATE TRIGGER trg_enforce_social_post_integrity
  BEFORE INSERT ON public.social_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_social_post_integrity();

-- Comment rate-limit & block enforcement
CREATE OR REPLACE FUNCTION public.enforce_social_comment_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_count INT;
  v_post_author UUID;
BEGIN
  IF current_user = 'authenticated' THEN
    SELECT COUNT(*)::int INTO v_recent_count
    FROM public.social_comments
    WHERE author_id = NEW.author_id
      AND created_at > now() - interval '10 minutes';

    IF v_recent_count >= 30 THEN
      RAISE EXCEPTION 'Comment rate limit exceeded: please slow down';
    END IF;

    SELECT author_id INTO v_post_author FROM public.social_posts WHERE id = NEW.post_id;
    IF v_post_author IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.user_blocks ub
      WHERE (ub.blocker_id = v_post_author AND ub.blocked_id = NEW.author_id)
         OR (ub.blocker_id = NEW.author_id AND ub.blocked_id = v_post_author)
    ) THEN
      RAISE EXCEPTION 'Interaction blocked between users';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_social_comment_guard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_social_comment_guard() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_enforce_social_comment_guard ON public.social_comments;
CREATE TRIGGER trg_enforce_social_comment_guard
  BEFORE INSERT ON public.social_comments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_social_comment_guard();

-- Report rate-limit guard
CREATE OR REPLACE FUNCTION public.enforce_content_report_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_recent_count INT;
BEGIN
  IF current_user = 'authenticated' THEN
    SELECT COUNT(*)::int INTO v_recent_count
    FROM public.content_reports
    WHERE reporter_id = NEW.reporter_id
      AND created_at > now() - interval '1 hour';

    IF v_recent_count >= 20 THEN
      RAISE EXCEPTION 'Report rate limit exceeded';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_content_report_guard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enforce_content_report_guard() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_enforce_content_report_guard ON public.content_reports;
CREATE TRIGGER trg_enforce_content_report_guard
  BEFORE INSERT ON public.content_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_content_report_guard();

-- ------------------------------------------------------------
-- 6. Hardened Public Read RPCs (`SET search_path = ''` + Live Privacy Redaction)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_player_public_stats(target_user_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := (SELECT auth.uid());
  v_privacy JSONB;
  v_demo_status TEXT;
  v_total_profit NUMERIC := 0;
  v_total_buy_ins NUMERIC := 0;
  v_total_cashes NUMERIC := 0;
  v_total_sessions BIGINT := 0;
  v_total_tournaments BIGINT := 0;
  v_cashes_count BIGINT := 0;
  v_total_minutes BIGINT := 0;
  v_biggest_win NUMERIC := 0;
  v_roi NUMERIC := 0;
  v_itm NUMERIC := 0;
  v_avg_buy_in NUMERIC := 0;
  v_hourly_rate NUMERIC := 0;
  v_current_streak INT := 0;
  v_streak_dir INT := 0;
  v_first BOOLEAN := true;
  v_rec RECORD;
BEGIN
  IF v_caller IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_blocks ub
    WHERE (ub.blocker_id = v_caller AND ub.blocked_id = target_user_id)
       OR (ub.blocker_id = target_user_id AND ub.blocked_id = v_caller)
  ) THEN
    RETURN NULL;
  END IF;

  SELECT c.privacy, c.demo_status
  INTO v_privacy, v_demo_status
  FROM public.profiles p
  LEFT JOIN public.user_private_config c ON c.user_id = p.id
  WHERE p.id = target_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF COALESCE(v_demo_status, 'uninitialized') <> 'cleared' THEN
    RETURN pg_catalog.json_build_object(
      'totalProfit', NULL, 'roi', NULL, 'itm', NULL,
      'totalSessions', NULL, 'totalTournaments', NULL,
      'avgBuyIn', NULL, 'hourlyRate', NULL, 'biggestWin', NULL, 'currentStreak', NULL
    );
  END IF;

  SELECT
    COUNT(*)::bigint,
    COALESCE(SUM(event_count), 0)::bigint,
    COALESCE(SUM(cashes_count), 0)::bigint,
    COALESCE(SUM(total_buy_ins), 0),
    COALESCE(SUM(total_cashes), 0),
    COALESCE(SUM(total_cashes - total_buy_ins), 0),
    COALESCE(SUM(duration), 0)::bigint,
    GREATEST(COALESCE(MAX(total_cashes - total_buy_ins), 0), 0)
  INTO
    v_total_sessions, v_total_tournaments, v_cashes_count,
    v_total_buy_ins, v_total_cashes, v_total_profit, v_total_minutes, v_biggest_win
  FROM public.sessions
  WHERE user_id = target_user_id;

  FOR v_rec IN
    SELECT (total_cashes - total_buy_ins) AS profit
    FROM public.sessions
    WHERE user_id = target_user_id
    ORDER BY date DESC, created_at DESC, id DESC
  LOOP
    IF v_first THEN
      v_first := false;
      IF v_rec.profit > 0 THEN v_streak_dir := 1; v_current_streak := 1;
      ELSIF v_rec.profit < 0 THEN v_streak_dir := -1; v_current_streak := -1;
      ELSE EXIT; END IF;
    ELSE
      IF v_streak_dir = 1 AND v_rec.profit > 0 THEN v_current_streak := v_current_streak + 1;
      ELSIF v_streak_dir = -1 AND v_rec.profit < 0 THEN v_current_streak := v_current_streak - 1;
      ELSE EXIT; END IF;
    END IF;
  END LOOP;

  IF v_total_buy_ins > 0 THEN
    v_roi := ROUND(((v_total_profit / v_total_buy_ins) * 100)::NUMERIC, 2);
  END IF;
  IF v_total_tournaments > 0 THEN
    v_itm := ROUND(((v_cashes_count::NUMERIC / v_total_tournaments::NUMERIC) * 100)::NUMERIC, 2);
    v_avg_buy_in := ROUND((v_total_buy_ins / v_total_tournaments::NUMERIC)::NUMERIC, 2);
  END IF;
  IF v_total_minutes > 0 THEN
    v_hourly_rate := ROUND((v_total_profit / (v_total_minutes::NUMERIC / 60.0))::NUMERIC, 2);
  END IF;

  RETURN pg_catalog.json_build_object(
    'totalProfit', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showProfit', false) THEN v_total_profit ELSE NULL END,
    'roi', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showROI', true) THEN v_roi ELSE NULL END,
    'itm', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showITM', true) THEN v_itm ELSE NULL END,
    'totalSessions', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showVolume', true) THEN v_total_sessions ELSE NULL END,
    'totalTournaments', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showVolume', true) THEN v_total_tournaments ELSE NULL END,
    'avgBuyIn', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showAvgBuyIn', false) THEN v_avg_buy_in ELSE NULL END,
    'hourlyRate', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showHourlyRate', false) THEN v_hourly_rate ELSE NULL END,
    'biggestWin', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showBiggestWin', false) THEN v_biggest_win ELSE NULL END,
    'currentStreak', CASE WHEN private.safe_jsonb_bool(v_privacy, 'showCurrentStreak', true) THEN v_current_streak ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_player_public_stats(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_public_stats(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_community_leaderboard()
RETURNS JSONB
LANGUAGE plpgsql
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
    WITH eligible_profiles AS (
      SELECT
        pr.id,
        pr.display_name,
        pr.username,
        pr.avatar_url,
        pr.display_currency,
        c.privacy
      FROM public.profiles pr
      JOIN public.user_private_config c ON c.user_id = pr.id
      WHERE c.demo_status = 'cleared'
        AND pr.is_discoverable = true
        AND private.safe_jsonb_bool(c.privacy, 'showVolume', true) = true
        AND NOT EXISTS (
          SELECT 1 FROM public.user_blocks ub
          WHERE (ub.blocker_id = v_caller AND ub.blocked_id = pr.id)
             OR (ub.blocker_id = pr.id AND ub.blocked_id = v_caller)
        )
    ),
    session_agg AS (
      SELECT
        s.user_id,
        COUNT(s.id)::bigint AS sessions_logged,
        COALESCE(SUM(s.event_count), 0)::bigint AS mtts_logged,
        COALESCE(SUM(s.total_buy_ins), 0) AS total_buy_ins,
        COALESCE(SUM(s.total_cashes - s.total_buy_ins), 0) AS total_profit
      FROM public.sessions s
      JOIN eligible_profiles ep ON ep.id = s.user_id
      GROUP BY s.user_id
      HAVING COUNT(s.id) > 0
    ),
    kudos_agg AS (
      SELECT
        sp.author_id,
        COUNT(k.user_id)::bigint AS kudos_received
      FROM public.social_posts sp
      JOIN public.social_kudos k ON k.post_id = sp.id
      WHERE sp.is_public = true
      GROUP BY sp.author_id
    )
    SELECT pg_catalog.jsonb_agg(pg_catalog.row_to_json(t)::jsonb ORDER BY t."mttsLogged" DESC, t."kudosReceived" DESC, t.id ASC)
    FROM (
      SELECT
        ep.id,
        ep.display_name AS name,
        ep.username,
        ep.avatar_url AS avatar,
        ep.display_currency AS currency,
        sa.sessions_logged AS "sessionsLogged",
        sa.mtts_logged AS "mttsLogged",
        CASE
          WHEN private.safe_jsonb_bool(ep.privacy, 'showProfit', false)
          THEN sa.total_profit
          ELSE NULL
        END AS "netProfit",
        CASE
          WHEN private.safe_jsonb_bool(ep.privacy, 'showROI', true) AND sa.total_buy_ins > 0
          THEN ROUND(((sa.total_profit / sa.total_buy_ins) * 100)::numeric, 1)
          ELSE NULL
        END AS roi,
        COALESCE(ka.kudos_received, 0)::bigint AS "kudosReceived"
      FROM eligible_profiles ep
      JOIN session_agg sa ON sa.user_id = ep.id
      LEFT JOIN kudos_agg ka ON ka.author_id = ep.id
      ORDER BY sa.mtts_logged DESC, COALESCE(ka.kudos_received, 0) DESC, ep.id ASC
      LIMIT 10
    ) t
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_community_leaderboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_community_leaderboard() TO authenticated, service_role;

-- Dynamic Live Privacy Redaction + Live Session Sync + Block Filtering inside `fetch_social_feed`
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
-- 7. Ledger, Quick Sync Batch & Achievements Hardening
-- ------------------------------------------------------------

-- Prevent unbounded account spam (max 50 per user)
CREATE OR REPLACE FUNCTION public.create_bankroll_account(
  p_platform TEXT,
  p_name TEXT,
  p_currency TEXT,
  p_category TEXT,
  p_initial_balance NUMERIC DEFAULT 0,
  p_date TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_clean_platform TEXT := btrim(COALESCE(p_platform, ''));
  v_clean_name TEXT := btrim(COALESCE(p_name, ''));
  v_init NUMERIC := COALESCE(p_initial_balance, 0);
  v_count INT;
  v_acc public.bankroll_accounts%ROWTYPE;
  v_tx public.bankroll_transactions%ROWTYPE;
  v_tx_json JSONB := NULL;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  SELECT COUNT(*)::int INTO v_count FROM public.bankroll_accounts WHERE user_id = v_uid;
  IF v_count >= 50 THEN
    RAISE EXCEPTION 'Maximum limit of 50 bankroll accounts reached';
  END IF;
  IF char_length(v_clean_platform) < 1 OR char_length(v_clean_platform) > 40 THEN
    RAISE EXCEPTION 'Platform must be between 1 and 40 characters';
  END IF;
  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 100 THEN
    RAISE EXCEPTION 'Account name must be between 1 and 100 characters';
  END IF;
  IF p_currency NOT IN ('EUR', 'USD', 'GBP') THEN
    RAISE EXCEPTION 'Invalid currency: %', p_currency;
  END IF;
  IF p_category NOT IN ('poker_room', 'e_wallet', 'crypto', 'bank_account', 'cash') THEN
    RAISE EXCEPTION 'Invalid category: %', p_category;
  END IF;
  IF v_init = 'NaN'::numeric OR v_init < 0 OR v_init >= 1e12 THEN
    RAISE EXCEPTION 'Initial balance must be a finite non-negative number';
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, v_clean_platform, v_clean_name, v_init, p_currency, p_category)
  RETURNING * INTO v_acc;

  IF v_init > 0 THEN
    INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
    VALUES (v_uid, v_acc.id, 'deposit', v_init, COALESCE(p_date, now()), 'Initial Balance')
    RETURNING * INTO v_tx;
    v_tx_json := row_to_json(v_tx)::jsonb;
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'account', row_to_json(v_acc)::jsonb,
    'initialTransaction', v_tx_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_bankroll_account(TEXT, TEXT, TEXT, TEXT, NUMERIC, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_bankroll_account(TEXT, TEXT, TEXT, TEXT, NUMERIC, TIMESTAMPTZ) TO authenticated, service_role;

-- Atomic Quick Sync Batch RPC (computes deltas against live DB balances under FOR UPDATE lock)
CREATE OR REPLACE FUNCTION public.batch_sync_account_balances(
  p_entries JSONB,
  p_date TIMESTAMPTZ DEFAULT now(),
  p_notes TEXT DEFAULT 'Quick sync'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_entry JSONB;
  v_acc_id UUID;
  v_target_bal NUMERIC;
  v_cur_bal NUMERIC;
  v_delta NUMERIC;
  v_account_ids UUID[] := '{}'::uuid[];
  v_inserted_ids UUID[] := '{}'::uuid[];
  v_tx public.bankroll_transactions%ROWTYPE;
  v_clean_notes TEXT := COALESCE(NULLIF(left(btrim(COALESCE(p_notes, '')), 500), ''), 'Quick sync');
  v_effective_date TIMESTAMPTZ := COALESCE(p_date, now());
  v_txs_json JSONB := '[]'::jsonb;
  v_accounts_json JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_entries IS NULL OR jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'p_entries must be a JSON array';
  END IF;
  IF jsonb_array_length(p_entries) = 0 OR jsonb_array_length(p_entries) > 50 THEN
    RAISE EXCEPTION 'p_entries must contain between 1 and 50 items';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    v_acc_id := COALESCE(NULLIF(v_entry ->> 'accountId', ''), NULLIF(v_entry ->> 'account_id', ''))::uuid;
    v_target_bal := COALESCE(NULLIF(v_entry ->> 'newBalance', ''), NULLIF(v_entry ->> 'new_balance', ''))::numeric;

    IF v_acc_id IS NULL THEN
      RAISE EXCEPTION 'Each sync entry requires accountId';
    END IF;
    IF v_target_bal IS NULL OR v_target_bal = 'NaN'::numeric OR abs(v_target_bal) >= 1e12 THEN
      RAISE EXCEPTION 'Invalid target balance';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.bankroll_accounts WHERE id = v_acc_id AND user_id = v_uid) THEN
      RAISE EXCEPTION 'Account % not found or unauthorized', v_acc_id;
    END IF;

    v_account_ids := array_append(v_account_ids, v_acc_id);
  END LOOP;

  SELECT COALESCE(array_agg(DISTINCT aid ORDER BY aid), '{}'::uuid[])
  INTO v_account_ids
  FROM unnest(v_account_ids) AS aid;

  PERFORM 1
  FROM public.bankroll_accounts
  WHERE id = ANY(v_account_ids) AND user_id = v_uid
  ORDER BY id
  FOR UPDATE;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    v_acc_id := COALESCE(NULLIF(v_entry ->> 'accountId', ''), NULLIF(v_entry ->> 'account_id', ''))::uuid;
    v_target_bal := round((COALESCE(NULLIF(v_entry ->> 'newBalance', ''), NULLIF(v_entry ->> 'new_balance', ''))::numeric), 2);

    SELECT balance INTO v_cur_bal
    FROM public.bankroll_accounts
    WHERE id = v_acc_id AND user_id = v_uid;

    v_delta := round((v_target_bal - v_cur_bal)::numeric, 2);

    IF abs(v_delta) >= 0.01 THEN
      UPDATE public.bankroll_accounts
      SET balance = balance + v_delta,
          updated_at = now()
      WHERE id = v_acc_id AND user_id = v_uid;

      INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
      VALUES (v_uid, v_acc_id, 'adjustment', v_delta, v_effective_date, v_clean_notes)
      RETURNING * INTO v_tx;

      v_inserted_ids := array_append(v_inserted_ids, v_tx.id);
    END IF;
  END LOOP;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  IF array_length(v_inserted_ids, 1) > 0 THEN
    SELECT COALESCE(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.date DESC, t.created_at DESC, t.id DESC), '[]'::jsonb)
    INTO v_txs_json
    FROM public.bankroll_transactions t
    WHERE t.id = ANY(v_inserted_ids) AND t.user_id = v_uid;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance)), '[]'::jsonb)
  INTO v_accounts_json
  FROM public.bankroll_accounts a
  WHERE a.id = ANY(v_account_ids) AND a.user_id = v_uid;

  RETURN jsonb_build_object(
    'transactions', v_txs_json,
    'updatedAccounts', v_accounts_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.batch_sync_account_balances(JSONB, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batch_sync_account_balances(JSONB, TIMESTAMPTZ, TEXT) TO authenticated, service_role;

-- Harden `record_bankroll_transaction`: block orphan `session_result` without `p_session_id`
CREATE OR REPLACE FUNCTION public.record_bankroll_transaction(
  p_account_id UUID,
  p_type TEXT,
  p_amount NUMERIC,
  p_date TIMESTAMPTZ,
  p_notes TEXT DEFAULT NULL,
  p_session_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_cur_bal NUMERIC;
  v_delta NUMERIC;
  v_stored_amount NUMERIC;
  v_new_balance NUMERIC;
  v_tx public.bankroll_transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_type NOT IN ('deposit', 'withdrawal', 'session_result', 'adjustment') THEN
    RAISE EXCEPTION 'Invalid transaction type: %', p_type;
  END IF;
  IF p_type = 'session_result' AND p_session_id IS NULL THEN
    RAISE EXCEPTION 'session_result transactions require a valid session_id; use save_session_with_ledger';
  END IF;
  IF p_amount IS NULL OR p_amount = 'NaN'::numeric OR abs(p_amount) >= 1e12 OR p_amount = 0 THEN
    RAISE EXCEPTION 'Transaction amount must be a finite non-zero number';
  END IF;
  IF p_notes IS NOT NULL AND char_length(p_notes) > 500 THEN
    RAISE EXCEPTION 'Transaction notes exceed 500 characters';
  END IF;
  IF p_session_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_session_id AND user_id = v_uid) THEN
      RAISE EXCEPTION 'Session % not found or unauthorized', p_session_id;
    END IF;
  END IF;

  SELECT balance INTO v_cur_bal
  FROM public.bankroll_accounts
  WHERE id = p_account_id AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account % not found or unauthorized', p_account_id;
  END IF;

  IF p_type = 'withdrawal' THEN
    v_delta := -abs(p_amount);
    v_stored_amount := abs(p_amount);
    IF v_cur_bal < abs(p_amount) THEN
      RAISE EXCEPTION 'Insufficient balance';
    END IF;
  ELSIF p_type = 'deposit' THEN
    v_delta := abs(p_amount);
    v_stored_amount := abs(p_amount);
  ELSE
    v_delta := p_amount;
    v_stored_amount := p_amount;
  END IF;

  IF abs(v_cur_bal + v_delta) >= 1e12 THEN
    RAISE EXCEPTION 'Resulting account balance out of range';
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  UPDATE public.bankroll_accounts
  SET balance = balance + v_delta,
      updated_at = now()
  WHERE id = p_account_id AND user_id = v_uid
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id)
  VALUES (v_uid, p_account_id, p_type, v_stored_amount, COALESCE(p_date, now()), NULLIF(btrim(COALESCE(p_notes, '')), ''), p_session_id)
  RETURNING * INTO v_tx;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'transaction', row_to_json(v_tx)::jsonb,
    'newBalance', v_new_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_bankroll_transaction(UUID, TEXT, NUMERIC, TIMESTAMPTZ, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_bankroll_transaction(UUID, TEXT, NUMERIC, TIMESTAMPTZ, TEXT, UUID) TO authenticated, service_role;

-- Harden `record_bankroll_transfer`: verify matching currency & COALESCE(p_date, now())
CREATE OR REPLACE FUNCTION public.record_bankroll_transfer(
  p_from_account_id UUID,
  p_to_account_id UUID,
  p_amount NUMERIC,
  p_date TIMESTAMPTZ,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_abs NUMERIC;
  v_tid UUID := gen_random_uuid();
  v_from_name TEXT;
  v_to_name TEXT;
  v_from_cur TEXT;
  v_to_cur TEXT;
  v_from_cur_bal NUMERIC;
  v_to_cur_bal NUMERIC;
  v_from_bal NUMERIC;
  v_to_bal NUMERIC;
  v_out_tx public.bankroll_transactions%ROWTYPE;
  v_in_tx public.bankroll_transactions%ROWTYPE;
  v_suffix TEXT;
  v_effective_date TIMESTAMPTZ := COALESCE(p_date, now());
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_from_account_id = p_to_account_id THEN
    RAISE EXCEPTION 'Source and destination accounts must differ';
  END IF;
  IF p_amount IS NULL OR p_amount = 'NaN'::numeric OR abs(p_amount) >= 1e12 OR abs(p_amount) <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be a finite positive number';
  END IF;

  v_abs := abs(p_amount);

  PERFORM 1
  FROM public.bankroll_accounts
  WHERE id IN (p_from_account_id, p_to_account_id) AND user_id = v_uid
  ORDER BY id
  FOR UPDATE;

  SELECT name, balance, currency INTO v_from_name, v_from_cur_bal, v_from_cur
  FROM public.bankroll_accounts WHERE id = p_from_account_id AND user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source account not found or unauthorized'; END IF;

  SELECT name, balance, currency INTO v_to_name, v_to_cur_bal, v_to_cur
  FROM public.bankroll_accounts WHERE id = p_to_account_id AND user_id = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Destination account not found or unauthorized'; END IF;

  IF v_from_cur IS DISTINCT FROM v_to_cur THEN
    RAISE EXCEPTION 'Cross-currency transfer not supported (% vs %)', v_from_cur, v_to_cur;
  END IF;
  IF v_from_cur_bal < v_abs THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;
  IF abs(v_to_cur_bal + v_abs) >= 1e12 THEN
    RAISE EXCEPTION 'Resulting destination balance out of range';
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  UPDATE public.bankroll_accounts SET balance = balance - v_abs, updated_at = now()
  WHERE id = p_from_account_id AND user_id = v_uid RETURNING balance INTO v_from_bal;

  UPDATE public.bankroll_accounts SET balance = balance + v_abs, updated_at = now()
  WHERE id = p_to_account_id AND user_id = v_uid RETURNING balance INTO v_to_bal;

  v_suffix := CASE WHEN COALESCE(btrim(p_notes), '') <> '' THEN ' — ' || btrim(p_notes) ELSE '' END;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, transfer_group_id)
  VALUES (v_uid, p_from_account_id, 'transfer', -v_abs, v_effective_date, left('Transfer to ' || v_to_name || v_suffix, 500), v_tid)
  RETURNING * INTO v_out_tx;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, transfer_group_id)
  VALUES (v_uid, p_to_account_id, 'transfer', v_abs, v_effective_date, left('Transfer from ' || v_from_name || v_suffix, 500), v_tid)
  RETURNING * INTO v_in_tx;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  RETURN jsonb_build_object(
    'outTx', row_to_json(v_out_tx)::jsonb,
    'inTx', row_to_json(v_in_tx)::jsonb,
    'fromBalance', v_from_bal,
    'toBalance', v_to_bal
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_bankroll_transfer(UUID, UUID, NUMERIC, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_bankroll_transfer(UUID, UUID, NUMERIC, TIMESTAMPTZ, TEXT) TO authenticated, service_role;

-- Update `delete_session_with_ledger` to also clean up social posts tied to the deleted session
CREATE OR REPLACE FUNCTION public.delete_session_with_ledger(p_session_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_affected_accounts UUID[] := '{}'::uuid[];
  v_deleted_tx_ids UUID[] := '{}'::uuid[];
  v_updated_accounts JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_session_id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'Session % not found or unauthorized', p_session_id;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT account_id ORDER BY account_id), '{}'::uuid[])
  INTO v_affected_accounts
  FROM public.bankroll_transactions
  WHERE session_id = p_session_id AND user_id = v_uid;

  IF array_length(v_affected_accounts, 1) > 0 THEN
    PERFORM 1
    FROM public.bankroll_accounts
    WHERE id = ANY(v_affected_accounts) AND user_id = v_uid
    ORDER BY id
    FOR UPDATE;
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);

  WITH deleted_txs AS (
    DELETE FROM public.bankroll_transactions
    WHERE session_id = p_session_id AND user_id = v_uid
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO v_deleted_tx_ids FROM deleted_txs;

  DELETE FROM public.social_posts
  WHERE author_id = v_uid
    AND type = 'session_result'
    AND session_data ->> 'id' = p_session_id::text;

  DELETE FROM public.sessions WHERE id = p_session_id AND user_id = v_uid;

  IF array_length(v_affected_accounts, 1) > 0 THEN
    UPDATE public.bankroll_accounts a
    SET balance = COALESCE((
      SELECT SUM(
        CASE
          WHEN t.type = 'withdrawal' THEN -abs(t.amount)
          WHEN t.type = 'deposit' THEN abs(t.amount)
          ELSE t.amount
        END
      )
      FROM public.bankroll_transactions t
      WHERE t.account_id = a.id AND t.user_id = v_uid
    ), 0),
    updated_at = now()
    WHERE a.id = ANY(v_affected_accounts) AND a.user_id = v_uid;
  END IF;

  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);

  IF array_length(v_affected_accounts, 1) > 0 THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance)), '[]'::jsonb)
    INTO v_updated_accounts
    FROM public.bankroll_accounts a
    WHERE a.id = ANY(v_affected_accounts) AND a.user_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'deletedSessionId', p_session_id,
    'deletedTransactionIds', to_jsonb(COALESCE(v_deleted_tx_ids, '{}'::uuid[])),
    'updatedAccounts', v_updated_accounts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_session_with_ledger(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_session_with_ledger(UUID) TO authenticated, service_role;

-- Harden `unlock_user_achievements`: verify eligibility against `public.sessions` server-side!
CREATE OR REPLACE FUNCTION public.unlock_user_achievements(p_ids TEXT[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_valid CONSTANT TEXT[] := ARRAY[
    'first_win', 'mtt_100', 'mtt_500', 'mtt_1000',
    'profit_1k', 'profit_5k', 'profit_10k',
    'hours_25', 'grinder', 'streak_3', 'streak_5', 'roi_king'
  ];
  v_existing TEXT[];
  v_dates JSONB;
  v_id TEXT;
  v_now_iso TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_total_tournaments BIGINT := 0;
  v_total_buy_ins NUMERIC := 0;
  v_total_profit NUMERIC := 0;
  v_total_minutes BIGINT := 0;
  v_biggest_win NUMERIC := 0;
  v_best_streak INT := 0;
  v_running_streak INT := 0;
  v_rec RECORD;
  v_eligible BOOLEAN;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT COALESCE(achievements, '{}'::text[]) INTO v_existing
  FROM public.profiles WHERE id = v_uid FOR UPDATE;

  SELECT COALESCE(achievement_dates, '{}'::jsonb) INTO v_dates
  FROM public.user_private_config WHERE user_id = v_uid FOR UPDATE;

  -- Only cleared accounts earn verifiable permanent trophies via RPC (demo trophies come from seed_demo_data)
  IF NOT private.is_cleared_user(v_uid) THEN
    RETURN jsonb_build_object('achievements', to_jsonb(v_existing), 'achievementDates', v_dates);
  END IF;

  SELECT
    COALESCE(SUM(event_count), 0)::bigint,
    COALESCE(SUM(total_buy_ins), 0),
    COALESCE(SUM(total_cashes - total_buy_ins), 0),
    COALESCE(SUM(duration), 0)::bigint,
    GREATEST(COALESCE(MAX(total_cashes - total_buy_ins), 0), 0)
  INTO v_total_tournaments, v_total_buy_ins, v_total_profit, v_total_minutes, v_biggest_win
  FROM public.sessions
  WHERE user_id = v_uid;

  FOR v_rec IN
    SELECT (total_cashes - total_buy_ins) AS profit
    FROM public.sessions
    WHERE user_id = v_uid
    ORDER BY date ASC, created_at ASC, id ASC
  LOOP
    IF v_rec.profit > 0 THEN
      v_running_streak := v_running_streak + 1;
      IF v_running_streak > v_best_streak THEN
        v_best_streak := v_running_streak;
      END IF;
    ELSE
      v_running_streak := 0;
    END IF;
  END LOOP;

  IF p_ids IS NOT NULL THEN
    FOREACH v_id IN ARRAY p_ids
    LOOP
      IF v_id = ANY(v_valid) AND NOT (v_id = ANY(v_existing)) THEN
        v_eligible := CASE v_id
          WHEN 'first_win' THEN v_biggest_win > 0
          WHEN 'mtt_100' THEN v_total_tournaments >= 100
          WHEN 'mtt_500' THEN v_total_tournaments >= 500
          WHEN 'mtt_1000' THEN v_total_tournaments >= 1000
          WHEN 'profit_1k' THEN ROUND(v_total_profit) >= 1000
          WHEN 'profit_5k' THEN ROUND(v_total_profit) >= 5000
          WHEN 'profit_10k' THEN ROUND(v_total_profit) >= 10000
          WHEN 'hours_25' THEN (ROUND((v_total_minutes::numeric / 60.0) * 10) / 10.0) >= 25
          WHEN 'grinder' THEN (ROUND((v_total_minutes::numeric / 60.0) * 10) / 10.0) >= 100
          WHEN 'streak_3' THEN v_best_streak >= 3
          WHEN 'streak_5' THEN v_best_streak >= 5
          WHEN 'roi_king' THEN v_total_tournaments >= 50 AND v_total_buy_ins > 0 AND ((v_total_profit / v_total_buy_ins) * 100.0) >= 25.0
          ELSE false
        END;

        IF v_eligible THEN
          v_existing := array_append(v_existing, v_id);
          IF NOT (v_dates ? v_id) THEN
            v_dates := jsonb_set(v_dates, ARRAY[v_id], to_jsonb(v_now_iso), true);
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  PERFORM set_config('grindhub.allow_achievement_update', 'true', true);
  UPDATE public.profiles SET achievements = v_existing, updated_at = now() WHERE id = v_uid;
  UPDATE public.user_private_config SET achievement_dates = v_dates, updated_at = now() WHERE user_id = v_uid;
  PERFORM set_config('grindhub.allow_achievement_update', 'false', true);

  RETURN jsonb_build_object('achievements', to_jsonb(v_existing), 'achievementDates', v_dates);
END;
$$;

REVOKE ALL ON FUNCTION public.unlock_user_achievements(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unlock_user_achievements(TEXT[]) TO authenticated, service_role;

-- Update `seed_demo_data` so seeded goals set `start_date` and `exclude_deposits` explicitly
CREATE OR REPLACE FUNCTION public.seed_demo_data(p_locale TEXT DEFAULT 'en')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_locale TEXT := CASE WHEN p_locale = 'it' THEN 'it' ELSE 'en' END;
  v_is_it BOOLEAN := (p_locale = 'it');
  v_locked UUID;
  v_ps_id UUID;
  v_gg_id UUID;
  v_wina_id UUID;
  v_skrill_id UUID;
  v_bank_id UUID;
  v_s_id UUID;
  v_today_noon TIMESTAMPTZ := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '12 hours';
  v_now_iso TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ach_ids TEXT[] := ARRAY['first_win', 'mtt_100', 'profit_1k', 'hours_25', 'roi_king'];
  v_ach_dates JSONB;
BEGIN
  IF v_uid IS NULL OR NOT private.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM set_config('grindhub.allow_demo_transition', 'true', true);
  PERFORM set_config('grindhub.allow_ledger_write', 'true', true);
  PERFORM set_config('grindhub.allow_achievement_update', 'true', true);

  UPDATE public.user_private_config
  SET demo_status = 'active',
      preferences = jsonb_set(preferences, '{locale}', to_jsonb(v_locale), true),
      updated_at = now()
  WHERE user_id = v_uid
    AND demo_status = 'uninitialized'
    AND NOT EXISTS (SELECT 1 FROM public.sessions WHERE user_id = v_uid)
    AND NOT EXISTS (SELECT 1 FROM public.bankroll_accounts WHERE user_id = v_uid)
  RETURNING user_id INTO v_locked;

  IF v_locked IS NULL THEN
    PERFORM set_config('grindhub.allow_demo_transition', 'false', true);
    PERFORM set_config('grindhub.allow_ledger_write', 'false', true);
    PERFORM set_config('grindhub.allow_achievement_update', 'false', true);
    RETURN jsonb_build_object('seeded', false);
  END IF;

  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'pokerstars', 'PokerStars', 0, 'EUR', 'poker_room') RETURNING id INTO v_ps_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'ggpoker', 'GGPoker', 0, 'EUR', 'poker_room') RETURNING id INTO v_gg_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'winamax', 'Winamax', 0, 'EUR', 'poker_room') RETURNING id INTO v_wina_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'other', 'Skrill Grind Wallet', 0, 'EUR', 'e_wallet') RETURNING id INTO v_skrill_id;
  INSERT INTO public.bankroll_accounts (user_id, platform, name, balance, currency, category)
  VALUES (v_uid, 'other', CASE WHEN v_is_it THEN 'Fineco Conto Personale' ELSE 'Personal Bank Account' END, 0, 'EUR', 'bank_account')
  RETURNING id INTO v_bank_id;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes) VALUES
    (v_uid, v_ps_id, 'deposit', 1200, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_gg_id, 'deposit', 1000, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_wina_id, 'deposit', 600, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_skrill_id, 'deposit', 1500, v_today_noon - interval '29 days', 'Initial Balance'),
    (v_uid, v_bank_id, 'deposit', 4800, v_today_noon - interval '29 days', 'Initial Balance');

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '26 days', ARRAY['pokerstars','ggpoker'], 280, 28, 6, 560, 880,
    CASE WHEN v_is_it THEN '[DEMO] Sessione serale MTT: 4° posto al Bounty Builder €20' ELSE '[DEMO] Evening MTT session: 4th place in €20 Bounty Builder' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 220, v_today_noon - interval '26 days', 'MTT Session (28 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', 100, v_today_noon - interval '26 days', 'MTT Session (28 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '22 days', ARRAY['pokerstars','winamax'], 240, 24, 3, 480, 290,
    CASE WHEN v_is_it THEN '[DEMO] Pochi spot favorevoli in late stage, persi 2 flip a 15 left' ELSE '[DEMO] Few favorable late-stage spots, lost 2 flips with 15 left' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', -110, v_today_noon - interval '22 days', 'MTT Session (24 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', -80, v_today_noon - interval '22 days', 'MTT Session (24 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '18 days', ARRAY['pokerstars','ggpoker','winamax'], 360, 36, 8, 780, 1420,
    CASE WHEN v_is_it THEN '[DEMO] Domenicale solido: Final Table al Mini Million e 2° nel €15 PKO!' ELSE '[DEMO] Solid Sunday grind: Mini Million Final Table and 2nd in €15 PKO!' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 260, v_today_noon - interval '18 days', 'MTT Session (36 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', 280, v_today_noon - interval '18 days', 'MTT Session (36 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 100, v_today_noon - interval '18 days', 'MTT Session (36 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '14 days', ARRAY['ggpoker','winamax'], 250, 26, 5, 520, 700,
    CASE WHEN v_is_it THEN '[DEMO] Grind infrasettimanale costante, ottime taglie sui PKO' ELSE '[DEMO] Steady mid-week grind, strong PKO bounty pickups' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_gg_id, 'session_result', 110, v_today_noon - interval '14 days', 'MTT Session (26 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 70, v_today_noon - interval '14 days', 'MTT Session (26 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '11 days', ARRAY['pokerstars','ggpoker'], 270, 30, 4, 620, 380,
    CASE WHEN v_is_it THEN '[DEMO] Cooler KK vs AA in bolla FT sul €30 Daily' ELSE '[DEMO] Cooler KK vs AA on the FT bubble in €30 Daily' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', -140, v_today_noon - interval '11 days', 'MTT Session (30 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', -100, v_today_noon - interval '11 days', 'MTT Session (30 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '8 days', ARRAY['pokerstars','winamax'], 310, 32, 7, 640, 1050,
    CASE WHEN v_is_it THEN '[DEMO] 2° posto al Colosseum €20 e buoni piazzamenti su Winamax' ELSE '[DEMO] 2nd place in €20 Colosseum and solid runs on Winamax' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 280, v_today_noon - interval '8 days', 'MTT Session (32 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 130, v_today_noon - interval '8 days', 'MTT Session (32 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '6 days', ARRAY['pokerstars','ggpoker'], 340, 35, 8, 740, 1260,
    CASE WHEN v_is_it THEN '[DEMO] Grande domenica! 3° posto al €25 Sunday Special PKO' ELSE '[DEMO] Big Sunday! 3rd place in €25 Sunday Special PKO' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 340, v_today_noon - interval '6 days', 'MTT Session (35 events)', v_s_id),
    (v_uid, v_gg_id, 'session_result', 180, v_today_noon - interval '6 days', 'MTT Session (35 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '4 days', ARRAY['ggpoker','winamax'], 220, 22, 3, 440, 290,
    CASE WHEN v_is_it THEN '[DEMO] Sessione infrasettimanale corta, card dead nel finale' ELSE '[DEMO] Short mid-week session, card dead late' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_gg_id, 'session_result', -90, v_today_noon - interval '4 days', 'MTT Session (22 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', -60, v_today_noon - interval '4 days', 'MTT Session (22 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '2 days', ARRAY['pokerstars','winamax'], 260, 28, 6, 560, 750,
    CASE WHEN v_is_it THEN '[DEMO] Deep run sul €20 Battle Royale e ottimo ITM %' ELSE '[DEMO] Deep run in €20 Battle Royale and strong ITM %' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_ps_id, 'session_result', 90, v_today_noon - interval '2 days', 'MTT Session (28 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 100, v_today_noon - interval '2 days', 'MTT Session (28 events)', v_s_id);

  INSERT INTO public.sessions (user_id, date, platforms, duration, event_count, cashes_count, total_buy_ins, total_cashes, notes)
  VALUES (v_uid, v_today_noon - interval '1 day', ARRAY['pokerstars','ggpoker','winamax'], 320, 34, 7, 700, 1000,
    CASE WHEN v_is_it THEN '[DEMO] Chiusa la settimana in spinta con FT sul €30 Bounty Hunter!' ELSE '[DEMO] Closed the week strong with €30 Bounty Hunter FT!' END)
  RETURNING id INTO v_s_id;
  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes, session_id) VALUES
    (v_uid, v_gg_id, 'session_result', 200, v_today_noon - interval '1 day', 'MTT Session (34 events)', v_s_id),
    (v_uid, v_wina_id, 'session_result', 100, v_today_noon - interval '1 day', 'MTT Session (34 events)', v_s_id);

  UPDATE public.bankroll_accounts a
  SET balance = COALESCE((
    SELECT SUM(
      CASE
        WHEN t.type = 'withdrawal' THEN -abs(t.amount)
        WHEN t.type = 'deposit' THEN abs(t.amount)
        ELSE t.amount
      END
    )
    FROM public.bankroll_transactions t
    WHERE t.account_id = a.id AND t.user_id = v_uid
  ), 0),
  updated_at = now()
  WHERE a.user_id = v_uid;

  INSERT INTO public.goals (user_id, title, description, type, target_value, current_value, deadline, status, start_date, exclude_deposits, baseline_value, created_at) VALUES
    (
      v_uid,
      CASE WHEN v_is_it THEN '[DEMO] Volume Mensile: 400 MTT' ELSE '[DEMO] Monthly Volume: 400 MTT' END,
      CASE WHEN v_is_it THEN 'Mantenere costanza di volume sulle 3 room principali' ELSE 'Maintain consistent volume across the 3 main rooms' END,
      'volume', 400, 295, v_today_noon + interval '14 days', 'active', v_today_noon - interval '26 days', true, 0, v_today_noon - interval '26 days'
    ),
    (
      v_uid,
      CASE WHEN v_is_it THEN '[DEMO] Target Profitto: €2.500' ELSE '[DEMO] Profit Target: €2,500' END,
      CASE WHEN v_is_it THEN 'Obiettivo profitto netto MTT per il mese corrente' ELSE 'Net MTT profit goal for the current month' END,
      'profit', 2500, 1980, v_today_noon + interval '14 days', 'active', v_today_noon - interval '26 days', true, 0, v_today_noon - interval '26 days'
    ),
    (
      v_uid,
      CASE WHEN v_is_it THEN '[DEMO] Bankroll Level-Up: €6.000' ELSE '[DEMO] Bankroll Level-Up: €6,000' END,
      CASE WHEN v_is_it THEN 'Raggiungere €6.000 di Playable Bankroll per shot ABI €35' ELSE 'Reach €6,000 Playable Bankroll to take a shot at €35 ABI' END,
      'bankroll', 6000, 4780, v_today_noon + interval '30 days', 'active', v_today_noon - interval '26 days', false, 2800, v_today_noon - interval '26 days'
    );

  SELECT jsonb_object_agg(aid, to_jsonb(v_now_iso)) INTO v_ach_dates
  FROM unnest(v_ach_ids) AS aid;

  UPDATE public.profiles
  SET platforms = ARRAY['pokerstars', 'ggpoker', 'winamax'],
      achievements = v_ach_ids,
      updated_at = now()
  WHERE id = v_uid;

  UPDATE public.user_private_config
  SET achievement_dates = v_ach_dates,
      updated_at = now()
  WHERE user_id = v_uid;

  PERFORM set_config('grindhub.allow_demo_transition', 'false', true);
  PERFORM set_config('grindhub.allow_ledger_write', 'false', true);
  PERFORM set_config('grindhub.allow_achievement_update', 'false', true);

  RETURN jsonb_build_object('seeded', true);
END;
$$;

REVOKE ALL ON FUNCTION public.seed_demo_data(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_demo_data(TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 8. Least-Privilege Cleanup, Default ACLs & Duplicate CHECK Removal
-- ------------------------------------------------------------
REVOKE INSERT ON public.profiles, public.user_private_config FROM authenticated;
REVOKE UPDATE ON public.social_posts, public.social_comments FROM authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;

ALTER TABLE public.sessions
  DROP CONSTRAINT IF EXISTS chk_sessions_buyins,
  DROP CONSTRAINT IF EXISTS chk_sessions_cashes,
  DROP CONSTRAINT IF EXISTS chk_sessions_cashes_amt,
  DROP CONSTRAINT IF EXISTS chk_sessions_events;

ALTER TABLE public.goals
  DROP CONSTRAINT IF EXISTS chk_goals_target;


-- ============================================================
-- 10. Forensic 360 Final Remediation (2026-11-28)
--     Covers: BUG-01, BUG-05, BUG-06, BUG-07, BUG-15
-- ============================================================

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

DROP POLICY IF EXISTS "Public posts viewable by authenticated" ON public.social_posts;
DROP POLICY IF EXISTS "Users can view their own posts." ON public.social_posts;
CREATE POLICY "Users can view their own posts." ON public.social_posts
  FOR SELECT TO authenticated
  USING (
    private.is_active_user()
    AND author_id = (SELECT auth.uid())
  );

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
