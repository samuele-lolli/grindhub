import { supabase } from '../supabase';
import { profileService } from './profile-service';
import { socialService } from './social-service';
import { useSessionStore } from '@/stores/session-store';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useGoalsStore } from '@/stores/goals-store';
import { useProfileStore } from '@/stores/profile-store';
import { useSocialStore } from '@/stores/social-store';
import { emitCrossTabSync } from '@/lib/cross-tab-sync';
import type { Locale } from '@/types';

/**
 * Service for atomic onboarding Demo Mode seeding and full wipe via PostgreSQL RPCs.
 */
export const demoService = {
  /**
   * Atomically & idempotently seeds realistic MTT Grinder demo data for a brand-new user.
   * Uses conditional lock inside PostgreSQL `seed_demo_data(p_locale)` so multi-tab /
   * StrictMode double-mounts never create duplicate accounts, sessions, or goals.
   */
  async seedDemoData(locale: Locale = 'en'): Promise<{ seeded: boolean }> {
    const { data, error } = await supabase.rpc('seed_demo_data', {
      p_locale: locale,
    });

    if (error) throw error;

    const payload = (data || {}) as { seeded?: boolean };
    return { seeded: Boolean(payload.seeded) };
  },

  /**
   * Atomically wipes all demo sessions, bankroll accounts, transactions, goals,
   * social posts/comments/kudos/follows, platforms, and achievements via `clear_demo_data()` RPC,
   * then resets all Zustand stores and refreshes public social discovery/leaderboard.
   */
  async clearDemoData(): Promise<void> {
    const currentProfile = useProfileStore.getState().profile;
    const userId = currentProfile?.id;

    const { error } = await supabase.rpc('clear_demo_data');
    if (error) throw error;

    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('goals-storage');
      if (userId) {
        window.sessionStorage.removeItem(`grindhub_demo_welcome_seen_${userId}`);
        window.localStorage.removeItem(`grindhub_demo_welcome_seen_${userId}`);
      }
    }

    useSessionStore.getState().setSessions([]);
    useBankrollStore.getState().setAccounts([]);
    useBankrollStore.getState().setTransactions([]);
    useGoalsStore.getState().resetGoalsRuntimeState();

    useSocialStore.setState((state) => ({
      feed: userId ? state.feed.filter((post) => post.authorId !== userId) : state.feed,
      feedMode: 'global',
      following: [],
      followersCount: 0,
    }));

    if (currentProfile) {
      useProfileStore.getState().setupProfile({
        ...currentProfile,
        demoStatus: 'cleared',
        platforms: [],
        achievements: [],
        achievementDates: {},
      });
    }

    emitCrossTabSync(userId, ['demo_cleared', 'sessions', 'bankroll', 'goals', 'social', 'profile']);

    // Refresh public community feed, leaderboard & discovery directory in background
    void Promise.allSettled([
      useSocialStore.getState().loadFeed(),
      socialService.fetchCommunityLeaderboard().then((entries) => {
        useSocialStore.getState().setLeaderboard(entries);
      }),
      profileService.searchPlayers('', userId).then((players) => {
        useProfileStore.getState().setPlayers(players);
      }),
    ]);
  },
};
