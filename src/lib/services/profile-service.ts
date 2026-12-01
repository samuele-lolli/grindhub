import { supabase } from '../supabase';
import type {
  PlayerProfile,
  PlayerPrivacySettings,
  PlayerStats,
  AppSettings,
  Currency,
} from '@/types';

/**
 * Default privacy posture (GDPR Art. 25 Privacy-by-Default):
 * The 4 sensitive monetary metrics default to `false` (opt-in);
 * non-monetary performance/volume toggles default to `true`.
 */
export const DEFAULT_PRIVACY: PlayerPrivacySettings = {
  showProfit: false,
  showROI: true,
  showITM: true,
  showVolume: true,
  showAvgBuyIn: false,
  showHourlyRate: false,
  showBiggestWin: false,
  showCurrentStreak: true,
  autoShareGoals: false,
};

const PUBLIC_PROFILE_COLUMNS =
  'id, username, display_name, avatar_url, bio, country, years_playing, primary_game_type, preferred_stakes, platforms, achievements, display_currency, is_discoverable, created_at';

function normalizePrivacy(raw?: Record<string, unknown> | null): PlayerPrivacySettings {
  const p = raw || {};
  return {
    showProfit: Boolean(p.showProfit ?? DEFAULT_PRIVACY.showProfit),
    showROI: Boolean(p.showROI ?? DEFAULT_PRIVACY.showROI),
    showITM: Boolean(p.showITM ?? DEFAULT_PRIVACY.showITM),
    showVolume: Boolean(p.showVolume ?? DEFAULT_PRIVACY.showVolume),
    showAvgBuyIn: Boolean(p.showAvgBuyIn ?? DEFAULT_PRIVACY.showAvgBuyIn),
    showHourlyRate: Boolean(p.showHourlyRate ?? DEFAULT_PRIVACY.showHourlyRate),
    showBiggestWin: Boolean(p.showBiggestWin ?? DEFAULT_PRIVACY.showBiggestWin),
    showCurrentStreak: Boolean(p.showCurrentStreak ?? DEFAULT_PRIVACY.showCurrentStreak),
    autoShareGoals: Boolean(p.autoShareGoals ?? DEFAULT_PRIVACY.autoShareGoals),
  };
}

function normalizeCurrency(raw: unknown): Currency {
  return raw === 'USD' || raw === 'GBP' || raw === 'EUR' ? raw : 'EUR';
}

function mapProfileRow(
  publicRow: Record<string, unknown>,
  isCurrentUser: boolean,
  privateRow?: Record<string, unknown> | null,
): PlayerProfile {
  const rawPrefs = (privateRow?.preferences as Partial<AppSettings> | undefined) ?? undefined;
  const rawDates = (privateRow?.achievement_dates as Record<string, string> | undefined) ?? undefined;

  return {
    id: String(publicRow.id),
    username: String(publicRow.username || ''),
    displayName: String(publicRow.display_name || ''),
    avatar: String(publicRow.avatar_url || ''),
    bio: String(publicRow.bio || ''),
    country: String(publicRow.country || ''),
    yearsPlaying: Number(publicRow.years_playing || 0),
    primaryGameType: (publicRow.primary_game_type as PlayerProfile['primaryGameType']) || 'mtt',
    preferredStakes: String(publicRow.preferred_stakes || ''),
    platforms: (publicRow.platforms as PlayerProfile['platforms']) || [],
    joinedAt: String(publicRow.created_at || new Date().toISOString()),
    displayCurrency: normalizeCurrency(publicRow.display_currency ?? rawPrefs?.currency),
    privacy: normalizePrivacy((privateRow?.privacy as Record<string, unknown> | null) ?? null),
    preferences: isCurrentUser ? rawPrefs : undefined,
    achievements: (publicRow.achievements as string[]) || [],
    achievementDates: isCurrentUser ? rawDates || {} : undefined,
    isDiscoverable:
      typeof publicRow.is_discoverable === 'boolean' ? publicRow.is_discoverable : true,
    demoStatus: isCurrentUser
      ? ((privateRow?.demo_status as PlayerProfile['demoStatus']) || 'uninitialized')
      : undefined,
    isCurrentUser,
  };
}

/**
 * Service for managing user profiles, private config (`user_private_config`),
 * achievements, and public player discovery via Supabase.
 */
export const profileService = {
  /**
   * Fetches the authenticated user's public profile and `user_private_config` in parallel.
   */
  async getOwnProfile(id: string): Promise<PlayerProfile | null> {
    const [pubRes, privRes] = await Promise.all([
      supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', id).maybeSingle(),
      supabase
        .from('user_private_config')
        .select('preferences, privacy, demo_status, achievement_dates')
        .eq('user_id', id)
        .maybeSingle(),
    ]);

    if (pubRes.error) throw pubRes.error;
    if (!pubRes.data) return null;
    if (privRes.error) throw privRes.error;

    return mapProfileRow(
      pubRes.data as unknown as Record<string, unknown>,
      true,
      (privRes.data as unknown as Record<string, unknown> | null) ?? null,
    );
  },

  /**
   * Atomically updates public profile fields (`profiles`), private settings (`user_private_config`),
   * and optional bankroll account currency labels inside one `SECURITY INVOKER` PostgreSQL RPC.
   */
  async updateProfile(
    id: string,
    updates: Partial<PlayerProfile>,
    options?: { syncAccountsCurrency?: Currency },
  ): Promise<void> {
    void id;
    const publicUpdates: Record<string, unknown> = {};
    if (updates.username !== undefined) publicUpdates.username = updates.username;
    if (updates.displayName !== undefined) publicUpdates.display_name = updates.displayName;
    if (updates.avatar !== undefined) publicUpdates.avatar_url = updates.avatar;
    if (updates.bio !== undefined) publicUpdates.bio = updates.bio;
    if (updates.country !== undefined) publicUpdates.country = updates.country;
    if (updates.yearsPlaying !== undefined) publicUpdates.years_playing = updates.yearsPlaying;
    if (updates.primaryGameType !== undefined) {
      publicUpdates.primary_game_type = updates.primaryGameType;
    }
    if (updates.preferredStakes !== undefined) {
      publicUpdates.preferred_stakes = updates.preferredStakes;
    }
    if (updates.platforms !== undefined) publicUpdates.platforms = updates.platforms;
    if (updates.isDiscoverable !== undefined) {
      publicUpdates.is_discoverable = updates.isDiscoverable;
    }
    if (updates.displayCurrency !== undefined) {
      publicUpdates.display_currency = updates.displayCurrency;
    } else if (updates.preferences?.currency !== undefined) {
      publicUpdates.display_currency = updates.preferences.currency;
    }

    const privateUpdates: Record<string, unknown> = {};
    if (updates.privacy !== undefined) privateUpdates.privacy = updates.privacy;
    if (updates.preferences !== undefined) privateUpdates.preferences = updates.preferences;

    const hasPublic = Object.keys(publicUpdates).length > 0;
    const hasPrivate = Object.keys(privateUpdates).length > 0;
    const syncCurrency = options?.syncAccountsCurrency ?? null;

    if (!hasPublic && !hasPrivate && !syncCurrency) return;

    const { error } = await supabase.rpc('update_user_profile_atomic', {
      p_public: hasPublic ? publicUpdates : null,
      p_private: hasPrivate ? privateUpdates : null,
      p_sync_accounts_currency: syncCurrency,
    });
    if (!error) return;
    if (error.code !== 'PGRST202') throw error;

    const nowIso = new Date().toISOString();
    if (hasPublic) {
      publicUpdates.updated_at = nowIso;
      const pubErr = (await supabase.from('profiles').update(publicUpdates).eq('id', id)).error;
      if (pubErr) throw pubErr;
    }
    if (hasPrivate) {
      privateUpdates.updated_at = nowIso;
      const privErr = (
        await supabase.from('user_private_config').update(privateUpdates).eq('user_id', id)
      ).error;
      if (privErr) throw privErr;
    }
    if (syncCurrency) {
      const currErr = (
        await supabase.rpc('update_all_accounts_currency', { p_currency: syncCurrency })
      ).error;
      if (currErr) throw currErr;
    }
  },

  /**
   * Records client 18+ / Terms / Privacy acceptance timestamp into `user_private_config.terms_accepted_at`
   * once per account (non-blocking best-effort on first authenticated hydration).
   */
  async recordLegalAcceptance(userId: string, acceptedAtIso: string): Promise<void> {
    const parsed = new Date(acceptedAtIso);
    if (Number.isNaN(parsed.getTime())) return;

    const { error } = await supabase
      .from('user_private_config')
      .update({
        terms_accepted_at: parsed.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .is('terms_accepted_at', null);

    if (error) {
      console.warn('Could not sync terms_accepted_at:', error.message);
    }
  },

  /**
   * Monotonically unlocks achievements via the server-validated `unlock_user_achievements` RPC
   * and returns the authoritative unlocked list + per-achievement ISO timestamps.
   */
  async unlockAchievements(
    ids: string[],
  ): Promise<{ achievements: string[]; achievementDates: Record<string, string> }> {
    if (ids.length === 0) {
      return { achievements: [], achievementDates: {} };
    }

    const { data, error } = await supabase.rpc('unlock_user_achievements', {
      p_ids: ids,
    });

    if (error) throw error;

    const payload = (data || {}) as {
      achievements?: string[];
      achievementDates?: Record<string, string>;
      achievement_dates?: Record<string, string>;
    };

    return {
      achievements: Array.isArray(payload.achievements) ? payload.achievements : [],
      achievementDates: payload.achievementDates ?? payload.achievement_dates ?? {},
    };
  },

  /**
   * Searches public profiles safely (only explicit public columns, escapes `_` LIKE wildcards,
   * strips PostgREST `.or()` metacharacters; active demo users are excluded by RLS).
   */
  async searchPlayers(query: string, excludeUserId?: string): Promise<PlayerProfile[]> {
    const safeQuery = query
      .trim()
      .replace(/[,()%*\\]/g, '')
      .replace(/_/g, '\\_');

    let req = supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('is_discoverable', true);
    if (excludeUserId) {
      req = req.neq('id', excludeUserId);
    }
    if (safeQuery) {
      req = req.or(`username.ilike.%${safeQuery}%,display_name.ilike.%${safeQuery}%`);
    }
    const { data, error } = await req.order('created_at', { ascending: false }).limit(30);

    if (error) throw error;
    if (!data) return [];

    return data.map((d) => mapProfileRow(d as unknown as Record<string, unknown>, false));
  },

  /**
   * Fetches another player's public profile and privacy-masked stats in parallel.
   */
  async fetchPublicProfile(
    id: string,
  ): Promise<{ profile: PlayerProfile; stats: Partial<PlayerStats> | null } | null> {
    const [pubRes, statsRes] = await Promise.all([
      supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', id).maybeSingle(),
      supabase.rpc('get_player_public_stats', { target_user_id: id }),
    ]);

    if (pubRes.error || !pubRes.data) return null;

    const profile = mapProfileRow(pubRes.data as unknown as Record<string, unknown>, false);

    if (statsRes.error) {
      console.error('Error fetching public stats:', statsRes.error);
      return { profile, stats: null };
    }

    const raw = statsRes.data as Record<string, unknown> | null;
    const toOptionalNumber = (v: unknown): number | undefined =>
      v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : undefined;

    const stats: Partial<PlayerStats> | null = raw
      ? {
          totalProfit: toOptionalNumber(raw.totalProfit),
          totalSessions: toOptionalNumber(raw.totalSessions),
          totalTournaments: toOptionalNumber(raw.totalTournaments),
          roi: toOptionalNumber(raw.roi),
          itm: toOptionalNumber(raw.itm),
          avgBuyIn: toOptionalNumber(raw.avgBuyIn),
          hourlyRate: toOptionalNumber(raw.hourlyRate),
          biggestWin: toOptionalNumber(raw.biggestWin),
          currentStreak: toOptionalNumber(raw.currentStreak),
        }
      : null;

    return {
      profile: { ...profile, achievements: profile.achievements || [], isCurrentUser: false },
      stats,
    };
  },
};
