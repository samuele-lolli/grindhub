-- 1. Add preferences JSONB column to profiles for cross-device settings sync
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL
  DEFAULT '{"currency":"EUR","locale":"it","theme":"dark","defaultPlatform":"pokerstars","autoShareSessions":false}'::jsonb;

-- 2. Normalize privacy JSONB on community mock profiles
UPDATE public.profiles
SET privacy = jsonb_build_object(
  'showProfit', true,
  'showROI', true,
  'showITM', true,
  'showVolume', true,
  'showAvgBuyIn', true,
  'showHourlyRate', CASE WHEN username = 'elena_shark' THEN false ELSE true END,
  'showBiggestWin', true,
  'showCurrentStreak', true,
  'autoShareGoals', true
)
WHERE id IN (
  '11111111-2222-4333-8444-555555555501',
  '11111111-2222-4333-8444-555555555502',
  '11111111-2222-4333-8444-555555555503'
);

-- 3. Add missing CHECK constraints
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_social_follows_no_self') THEN
    ALTER TABLE public.social_follows
      ADD CONSTRAINT chk_social_follows_no_self CHECK (follower_id <> following_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_social_posts_type') THEN
    ALTER TABLE public.social_posts
      ADD CONSTRAINT chk_social_posts_type CHECK (type = ANY (ARRAY['session_result'::text, 'milestone'::text, 'goal_completed'::text, 'text'::text]));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_social_posts_len') THEN
    ALTER TABLE public.social_posts
      ADD CONSTRAINT chk_social_posts_len CHECK (char_length(content) <= 500);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_goals_status') THEN
    ALTER TABLE public.goals
      ADD CONSTRAINT chk_goals_status CHECK (status = ANY (ARRAY['active'::text, 'completed'::text, 'failed'::text, 'paused'::text]));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_username') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_username CHECK (char_length(username) BETWEEN 3 AND 30 AND username ~ '^[a-zA-Z0-9_]+$');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bankroll_currency') THEN
    ALTER TABLE public.bankroll_accounts
      ADD CONSTRAINT chk_bankroll_currency CHECK (currency = ANY (ARRAY['EUR'::text, 'USD'::text, 'GBP'::text]));
  END IF;
END $$;

-- 4. Tighten RLS policies via non-destructive ALTER POLICY
ALTER POLICY "Users can insert their own transactions."
  ON public.bankroll_transactions
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.bankroll_accounts a
      WHERE a.id = account_id AND a.user_id = (SELECT auth.uid())
    )
  );

ALTER POLICY "Users can update their own transactions."
  ON public.bankroll_transactions
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.bankroll_accounts a
      WHERE a.id = account_id AND a.user_id = (SELECT auth.uid())
    )
  );

ALTER POLICY "Comments viewable by authenticated"
  ON public.social_comments
  USING (
    EXISTS (
      SELECT 1 FROM public.social_posts sp
      WHERE sp.id = social_comments.post_id
        AND (sp.is_public = true OR sp.author_id = (SELECT auth.uid()))
    )
  );

ALTER POLICY "Users can insert their own comments."
  ON public.social_comments
  WITH CHECK (
    (SELECT auth.uid()) = author_id
    AND EXISTS (
      SELECT 1 FROM public.social_posts sp
      WHERE sp.id = social_comments.post_id
        AND (sp.is_public = true OR sp.author_id = (SELECT auth.uid()))
    )
  );

ALTER POLICY "Kudos viewable by authenticated"
  ON public.social_kudos
  USING (
    EXISTS (
      SELECT 1 FROM public.social_posts sp
      WHERE sp.id = social_kudos.post_id
        AND (sp.is_public = true OR sp.author_id = (SELECT auth.uid()))
    )
  );

ALTER POLICY "Users can insert their own kudos."
  ON public.social_kudos
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.social_posts sp
      WHERE sp.id = social_kudos.post_id
        AND (sp.is_public = true OR sp.author_id = (SELECT auth.uid()))
    )
  );

-- 5. Atomic Bankroll Transaction RPC (SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.record_bankroll_transaction(
  p_account_id uuid,
  p_type text,
  p_amount numeric,
  p_date timestamptz,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_tx public.bankroll_transactions%ROWTYPE;
  v_new_balance numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.bankroll_accounts
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE id = p_account_id AND user_id = v_uid
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account % not found or unauthorized', p_account_id;
  END IF;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
  VALUES (v_uid, p_account_id, p_type, p_amount, p_date, p_notes)
  RETURNING * INTO v_tx;

  RETURN jsonb_build_object(
    'transaction', row_to_json(v_tx)::jsonb,
    'newBalance', v_new_balance
  );
END;
$function$;

-- 6. Atomic Bankroll Transfer RPC (SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.record_bankroll_transfer(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_date timestamptz,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_abs numeric := abs(p_amount);
  v_tid uuid := gen_random_uuid();
  v_from_name text;
  v_to_name text;
  v_from_bal numeric;
  v_to_bal numeric;
  v_out_tx public.bankroll_transactions%ROWTYPE;
  v_in_tx public.bankroll_transactions%ROWTYPE;
  v_suffix text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_from_account_id = p_to_account_id THEN
    RAISE EXCEPTION 'Source and destination accounts must differ';
  END IF;
  IF v_abs <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be positive';
  END IF;

  SELECT name INTO v_from_name FROM public.bankroll_accounts WHERE id = p_from_account_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source account not found or unauthorized';
  END IF;

  SELECT name INTO v_to_name FROM public.bankroll_accounts WHERE id = p_to_account_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Destination account not found or unauthorized';
  END IF;

  UPDATE public.bankroll_accounts
  SET balance = balance - v_abs, updated_at = now()
  WHERE id = p_from_account_id AND user_id = v_uid
  RETURNING balance INTO v_from_bal;

  UPDATE public.bankroll_accounts
  SET balance = balance + v_abs, updated_at = now()
  WHERE id = p_to_account_id AND user_id = v_uid
  RETURNING balance INTO v_to_bal;

  v_suffix := CASE WHEN COALESCE(btrim(p_notes), '') <> '' THEN ' — ' || btrim(p_notes) ELSE '' END;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
  VALUES (v_uid, p_from_account_id, 'transfer', -v_abs, p_date, '[tid:' || v_tid::text || '] Transfer to ' || v_to_name || v_suffix)
  RETURNING * INTO v_out_tx;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
  VALUES (v_uid, p_to_account_id, 'transfer', v_abs, p_date, '[tid:' || v_tid::text || '] Transfer from ' || v_from_name || v_suffix)
  RETURNING * INTO v_in_tx;

  RETURN jsonb_build_object(
    'outTx', row_to_json(v_out_tx)::jsonb,
    'inTx', row_to_json(v_in_tx)::jsonb,
    'fromBalance', v_from_bal,
    'toBalance', v_to_bal
  );
END;
$function$;

-- 7. Hardened Public Player Stats RPC (includes signed currentStreak, hides active demo stats from others)
CREATE OR REPLACE FUNCTION public.get_player_public_stats(target_user_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := (SELECT auth.uid());
  v_privacy JSONB;
  v_demo_status TEXT;
  v_total_profit NUMERIC := 0;
  v_total_buy_ins NUMERIC := 0;
  v_total_cashes NUMERIC := 0;
  v_total_sessions INT := 0;
  v_total_tournaments INT := 0;
  v_cashes_count INT := 0;
  v_total_minutes INT := 0;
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
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT privacy, demo_status INTO v_privacy, v_demo_status
  FROM public.profiles
  WHERE id = target_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Do not expose synthetic demo sessions as real public stats to other users
  IF v_demo_status = 'active' AND target_user_id <> v_caller THEN
    RETURN json_build_object(
      'totalProfit', NULL,
      'roi', NULL,
      'itm', NULL,
      'totalSessions', 0,
      'totalTournaments', 0,
      'avgBuyIn', NULL,
      'hourlyRate', NULL,
      'biggestWin', NULL,
      'currentStreak', NULL
    );
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(event_count), 0),
    COALESCE(SUM(cashes_count), 0),
    COALESCE(SUM(total_buy_ins), 0),
    COALESCE(SUM(total_cashes), 0),
    COALESCE(SUM(total_cashes - total_buy_ins), 0),
    COALESCE(SUM(duration), 0),
    COALESCE(MAX(total_cashes - total_buy_ins), 0)
  INTO
    v_total_sessions,
    v_total_tournaments,
    v_cashes_count,
    v_total_buy_ins,
    v_total_cashes,
    v_total_profit,
    v_total_minutes,
    v_biggest_win
  FROM public.sessions
  WHERE user_id = target_user_id;

  FOR v_rec IN
    SELECT (total_cashes - total_buy_ins) AS profit
    FROM public.sessions
    WHERE user_id = target_user_id
    ORDER BY date DESC, created_at DESC
  LOOP
    IF v_first THEN
      v_first := false;
      IF v_rec.profit > 0 THEN
        v_streak_dir := 1;
        v_current_streak := 1;
      ELSIF v_rec.profit < 0 THEN
        v_streak_dir := -1;
        v_current_streak := -1;
      ELSE
        EXIT;
      END IF;
    ELSE
      IF v_streak_dir = 1 AND v_rec.profit > 0 THEN
        v_current_streak := v_current_streak + 1;
      ELSIF v_streak_dir = -1 AND v_rec.profit < 0 THEN
        v_current_streak := v_current_streak - 1;
      ELSE
        EXIT;
      END IF;
    END IF;
  END LOOP;

  IF v_total_buy_ins > 0 THEN
    v_roi := ROUND(((v_total_profit / v_total_buy_ins) * 100)::NUMERIC, 2);
  END IF;

  IF v_total_tournaments > 0 THEN
    v_itm := ROUND(((v_cashes_count::NUMERIC / v_total_tournaments::NUMERIC) * 100)::NUMERIC, 2);
    v_avg_buy_in := ROUND((v_total_buy_ins / v_total_tournaments)::NUMERIC, 2);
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
$function$;

REVOKE ALL ON FUNCTION public.get_player_public_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_public_stats(uuid) TO authenticated;

-- 8. Real Community Volume & Performance Leaderboard RPC (respects privacy & excludes active demo accounts)
CREATE OR REPLACE FUNCTION public.get_community_leaderboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_caller uuid := (SELECT auth.uid());
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(t)::jsonb)
    FROM (
      SELECT
        pr.id,
        pr.display_name AS name,
        pr.username,
        pr.avatar_url AS avatar,
        COUNT(s.id)::int AS "sessionsLogged",
        COALESCE(SUM(s.event_count), 0)::int AS "mttsLogged",
        CASE
          WHEN COALESCE((pr.privacy->>'showProfit')::boolean, false)
          THEN COALESCE(SUM(s.total_cashes - s.total_buy_ins), 0)
          ELSE NULL
        END AS "netProfit",
        CASE
          WHEN COALESCE((pr.privacy->>'showROI')::boolean, true) AND COALESCE(SUM(s.total_buy_ins), 0) > 0
          THEN ROUND(((SUM(s.total_cashes - s.total_buy_ins) / SUM(s.total_buy_ins)) * 100)::numeric, 1)
          ELSE NULL
        END AS roi,
        (
          SELECT COUNT(*)::int
          FROM public.social_kudos k
          JOIN public.social_posts sp ON sp.id = k.post_id
          WHERE sp.author_id = pr.id
        ) AS "kudosReceived"
      FROM public.profiles pr
      LEFT JOIN public.sessions s ON s.user_id = pr.id
      WHERE pr.demo_status <> 'active'
        AND COALESCE((pr.privacy->>'showVolume')::boolean, true) = true
      GROUP BY pr.id, pr.display_name, pr.username, pr.avatar_url, pr.privacy
      HAVING COUNT(s.id) > 0
      ORDER BY COALESCE(SUM(s.event_count), 0) DESC, "kudosReceived" DESC
      LIMIT 10
    ) t
  ), '[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_community_leaderboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_community_leaderboard() TO authenticated;
