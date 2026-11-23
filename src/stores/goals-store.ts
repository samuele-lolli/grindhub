import { create } from 'zustand';
import type { Goal, GoalStatus, PlayerStats, Session } from '@/types';
import { getCalendarDaysRemaining, isoToDateInput } from '@/lib/utils';
import { goalsService } from '@/lib/services/goals-service';
import { profileService } from '@/lib/services/profile-service';
import { getTranslations } from '@/i18n';
import { useProfileStore } from './profile-store';
import { useSettingsStore } from './settings-store';
import { useSocialStore } from './social-store';

/**
 * Achievement unlocked by a user.
 * Stored monotonically in `public.profiles.achievements` + `public.user_private_config.achievement_dates`.
 */
export interface Achievement {
  id: string;
  unlockedAt: string;
}

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  category: 'volume' | 'profit' | 'hours' | 'consistency';
  icon: 'Target' | 'Flame' | 'Trophy' | 'Zap' | 'Award' | 'Crown' | 'Gem' | 'Shield';
  target: number;
  unit: string;
  getValue: (stats: PlayerStats) => number;
}

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  // Profit & Volume
  {
    id: 'first_win',
    name: 'First Blood',
    description: 'Close your first profitable MTT session',
    category: 'profit',
    icon: 'Target',
    target: 1,
    unit: 'win',
    getValue: (stats) => (stats.biggestWin > 0 ? 1 : 0),
  },
  {
    id: 'mtt_100',
    name: 'Warming Up',
    description: 'Play 100 multi-table tournaments',
    category: 'volume',
    icon: 'Zap',
    target: 100,
    unit: 'MTTs',
    getValue: (stats) => stats.totalTournaments,
  },
  {
    id: 'mtt_500',
    name: 'Volume Grinder',
    description: 'Put in 500 multi-table tournaments',
    category: 'volume',
    icon: 'Flame',
    target: 500,
    unit: 'MTTs',
    getValue: (stats) => stats.totalTournaments,
  },
  {
    id: 'mtt_1000',
    name: 'Iron Multi-Tabler',
    description: 'Reach 1,000 lifetime MTTs tracked',
    category: 'volume',
    icon: 'Shield',
    target: 1000,
    unit: 'MTTs',
    getValue: (stats) => stats.totalTournaments,
  },
  {
    id: 'profit_1k',
    name: '1K Club',
    description: 'Reach 1,000 in net tournament profit',
    category: 'profit',
    icon: 'Trophy',
    target: 1000,
    unit: 'profit',
    getValue: (stats) => Math.max(0, Math.round(stats.totalProfit)),
  },
  {
    id: 'profit_5k',
    name: '5K Crusher',
    description: 'Reach 5,000 in net tournament profit',
    category: 'profit',
    icon: 'Gem',
    target: 5000,
    unit: 'profit',
    getValue: (stats) => Math.max(0, Math.round(stats.totalProfit)),
  },
  {
    id: 'profit_10k',
    name: 'High Roller',
    description: 'Cross 10,000 in net tournament profit',
    category: 'profit',
    icon: 'Crown',
    target: 10000,
    unit: 'profit',
    getValue: (stats) => Math.max(0, Math.round(stats.totalProfit)),
  },
  // Hours
  {
    id: 'hours_25',
    name: 'Dedicated',
    description: 'Log 25 hours of table time',
    category: 'hours',
    icon: 'Zap',
    target: 25,
    unit: 'hrs',
    getValue: (stats) => Math.round((stats.totalHoursPlayed || 0) * 10) / 10,
  },
  {
    id: 'grinder',
    name: 'The Grinder',
    description: 'Log 100 hours of table time',
    category: 'hours',
    icon: 'Award',
    target: 100,
    unit: 'hrs',
    getValue: (stats) => Math.round((stats.totalHoursPlayed || 0) * 10) / 10,
  },
  // Consistency & Heater
  {
    id: 'streak_3',
    name: 'Hot Streak',
    description: 'Finish 3 consecutive sessions in profit',
    category: 'consistency',
    icon: 'Flame',
    target: 3,
    unit: 'streak',
    getValue: (stats) => stats.bestStreak,
  },
  {
    id: 'streak_5',
    name: 'Unstoppable Heater',
    description: 'Finish 5 consecutive sessions in profit',
    category: 'consistency',
    icon: 'Crown',
    target: 5,
    unit: 'streak',
    getValue: (stats) => stats.bestStreak,
  },
  {
    id: 'roi_king',
    name: 'ROI King',
    description: 'Maintain ≥25% ROI over at least 50 MTTs',
    category: 'consistency',
    icon: 'Award',
    target: 50,
    unit: 'MTTs @ 25%+ ROI',
    getValue: (stats) => {
      if (stats.roi <= 0 || stats.totalTournaments <= 0) return 0;
      if (stats.roi >= 25) return stats.totalTournaments;
      return Math.min(stats.totalTournaments, Math.floor((stats.roi / 25) * 49));
    },
  },
];

// Concurrency locks to prevent duplicate goal/achievement DB writes & auto-share spam
const pendingGoalUpdates = new Set<string>();
const pendingAchievementUnlocks = new Set<string>();
let activeEvalPromise: Promise<void> | null = null;
let evalQueued = false;

interface GoalsState {
  goals: Goal[];
  achievements: Achievement[];
}

interface GoalsActions {
  addGoal: (goal: Omit<Goal, 'id' | 'createdAt' | 'completedAt'>) => Promise<void>;
  updateGoal: (id: string, updates: Partial<Goal>) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  setGoals: (goals: Goal[]) => void;
  setAchievements: (achievements: Achievement[]) => void;
  updateProgress: (id: string, value: number, options?: { sampleMet?: boolean }) => Promise<void>;
  checkAchievements: (stats: PlayerStats) => Promise<void>;
  evaluateActiveGoals: (sessionsOverride?: Session[]) => Promise<void>;
}

type GoalsStore = GoalsState & GoalsActions;

export const useGoalsStore = create<GoalsStore>()((set, get) => ({
  goals: [],
  achievements: [],

  addGoal: async (goal) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const newGoal = await goalsService.createGoal(userId, goal);
      if (useProfileStore.getState().profile?.id !== userId) return;

      set((state) => ({
        goals: [newGoal, ...state.goals].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ),
      }));
      await get().evaluateActiveGoals();
    } catch (error) {
      console.error('Failed to add goal:', error);
      throw error;
    }
  },

  updateGoal: async (id, updates) => {
    const existing = get().goals.find((g) => g.id === id);
    const nextUpdates: Partial<Goal> = { ...updates };

    if (existing) {
      // Reset progress when changing goal type so stale metric values never trigger false completion
      if (nextUpdates.type !== undefined && nextUpdates.type !== existing.type) {
        nextUpdates.currentValue = 0;
      }

      // Re-open a completed goal ONLY if user explicitly raises its targetValue
      if (
        existing.status === 'completed' &&
        nextUpdates.targetValue !== undefined &&
        nextUpdates.targetValue > existing.targetValue
      ) {
        nextUpdates.status = 'active';
        nextUpdates.completedAt = null;
      }

      // Re-open an expired/failed goal if user extends its deadline to today or future
      if (
        existing.status === 'failed' &&
        nextUpdates.deadline !== undefined &&
        nextUpdates.status === undefined
      ) {
        const daysRem = nextUpdates.deadline ? getCalendarDaysRemaining(nextUpdates.deadline) : 1;
        if (daysRem >= 0) {
          nextUpdates.status = 'active';
          nextUpdates.completedAt = null;
        }
      }
    }

    try {
      await goalsService.updateGoal(id, nextUpdates);
      set((state) => ({
        goals: state.goals.map((g) => (g.id === id ? ({ ...g, ...nextUpdates } as Goal) : g)),
      }));
      await get().evaluateActiveGoals();
    } catch (error) {
      console.error('Failed to update goal:', error);
      throw error;
    }
  },

  deleteGoal: async (id) => {
    try {
      await goalsService.deleteGoal(id);
      set((state) => ({
        goals: state.goals.filter((g) => g.id !== id),
      }));
    } catch (error) {
      console.error('Failed to delete goal:', error);
      throw error;
    }
  },

  setGoals: (goals) => set({ goals }),
  setAchievements: (achievements) => set({ achievements }),

  updateProgress: async (id, value, options) => {
    if (pendingGoalUpdates.has(id)) return;

    const goal = get().goals.find((g) => g.id === id);
    if (!goal || goal.status === 'paused' || goal.status === 'completed' || goal.status === 'failed') {
      return;
    }

    const sampleMet = options?.sampleMet ?? true;
    const isPastDeadline = Boolean(goal.deadline && getCalendarDaysRemaining(goal.deadline) < 0);
    const targetReached = sampleMet && value >= goal.targetValue;

    let newStatus: GoalStatus = goal.status;
    let completedAt: string | null | undefined = goal.completedAt ?? null;

    // Never resurrect or complete a live-balance bankroll goal after its deadline has passed
    if (goal.type === 'bankroll' && isPastDeadline) {
      newStatus = 'failed';
      completedAt = null;
    } else if (targetReached) {
      newStatus = 'completed';
      completedAt = new Date().toISOString();
    } else if (isPastDeadline) {
      newStatus = 'failed';
      completedAt = null;
    } else {
      newStatus = 'active';
      completedAt = null;
    }

    if (
      newStatus === goal.status &&
      value === goal.currentValue &&
      (completedAt ?? null) === (goal.completedAt ?? null)
    ) {
      return;
    }

    const updates: Partial<Goal> = {
      currentValue: value,
      status: newStatus,
      completedAt,
    };

    const targetUserId = useProfileStore.getState().profile?.id;
    pendingGoalUpdates.add(id);

    try {
      await goalsService.updateGoal(id, updates);

      if (targetUserId && useProfileStore.getState().profile?.id !== targetUserId) {
        return;
      }

      // Commit Zustand state BEFORE auto-sharing so concurrent callers cannot double-share
      set((state) => ({
        goals: state.goals.map((g) => (g.id === id ? ({ ...g, ...updates } as Goal) : g)),
      }));

      // Auto-share ONLY when transitioning to completed AND user has cleared Demo Mode
      if (newStatus === 'completed') {
        const profile = useProfileStore.getState().profile;
        if (profile && profile.privacy?.autoShareGoals && profile.demoStatus === 'cleared') {
          const settings = useSettingsStore.getState().settings;
          const locale = settings?.locale || 'en';
          const currency = settings?.currency || profile.displayCurrency || 'EUR';
          const isItalian = locale === 'it';
          const canShareMonetary =
            (goal.type !== 'profit' && goal.type !== 'bankroll') ||
            Boolean(profile.privacy?.showProfit);
          await useSocialStore
            .getState()
            .addPost({
              authorId: profile.id,
              type: 'goal_completed',
              content: isItalian
                ? `🎯 Ho appena completato il mio obiettivo: "${goal.title}"! Il lavoro paga sempre.`
                : `🎯 I just crushed my goal: "${goal.title}"! Hard work pays off.`,
              data: {
                goalId: goal.id,
                goalTitle: goal.title,
                goalType: goal.type,
                currency,
                ...(canShareMonetary ? { target: goal.targetValue } : {}),
              },
              isPublic: true,
            })
            .catch(console.error);
        }
      }
    } catch (error) {
      console.error('Failed to update progress:', error);
      throw error;
    } finally {
      pendingGoalUpdates.delete(id);
    }
  },

  evaluateActiveGoals: async (sessionsOverride?: Session[]) => {
    if (activeEvalPromise) {
      evalQueued = true;
      return activeEvalPromise;
    }

    const run = async () => {
      try {
        const { goals, updateProgress } = get();
        // Only evaluate active goals (paused, completed, and expired failed goals are never auto-mutated)
        const evaluableGoals = goals.filter((g) => g.status === 'active');
        if (evaluableGoals.length === 0) return;

        const { useSessionStore } = await import('./session-store');
        const { useBankrollStore } = await import('./bankroll-store');

        const allSessions = sessionsOverride ?? useSessionStore.getState().sessions;
        const getStatsFn = useSessionStore.getState().getStats;
        const playableBankroll = useBankrollStore.getState().getTotalBankroll(true);

        for (const goal of evaluableGoals) {
          const startDay = goal.createdAt ? isoToDateInput(goal.createdAt) : '2020-01-01';
          const endDay = goal.deadline ? isoToDateInput(goal.deadline) : '';

          const relevantSessions = allSessions.filter((s) => {
            const sDay = isoToDateInput(s.date);
            if (sDay < startDay) return false;
            if (endDay && sDay > endDay) return false;
            return true;
          });
          const goalStats = getStatsFn(relevantSessions);

          let newValue = goal.currentValue;
          let sampleMet = true;

          switch (goal.type) {
            case 'profit':
              newValue = Math.round(goalStats.totalProfit * 100) / 100;
              break;
            case 'volume':
              newValue = goalStats.totalTournaments;
              break;
            case 'roi':
              newValue = Math.round(goalStats.roi * 10) / 10;
              sampleMet = goalStats.totalTournaments >= 10;
              break;
            case 'time':
              newValue = Math.round((goalStats.totalHoursPlayed || 0) * 10) / 10;
              break;
            case 'bankroll':
              newValue = Math.round(playableBankroll * 100) / 100;
              break;
            case 'custom':
              newValue = goal.currentValue;
              break;
          }

          if (typeof newValue !== 'number' || !Number.isFinite(newValue)) {
            newValue = 0;
          }

          await updateProgress(goal.id, newValue, { sampleMet });
        }
      } catch (error) {
        console.error('Failed to evaluate active goals:', error);
      }
    };

    activeEvalPromise = run().finally(() => {
      activeEvalPromise = null;
      if (evalQueued) {
        evalQueued = false;
        void get().evaluateActiveGoals();
      }
    });

    return activeEvalPromise;
  },

  /**
   * Monotonically unlocks newly earned trophies via `unlock_user_achievements` RPC.
   * Never revokes already-earned trophies during downswings.
   */
  checkAchievements: async (stats: PlayerStats) => {
    const profile = useProfileStore.getState().profile;
    if (!profile?.id) return;

    const { achievements } = get();
    const existingIds = new Set<string>([
      ...achievements.map((a) => a.id),
      ...(profile.achievements || []),
    ]);

    const newlyUnlockedDefs: AchievementDefinition[] = [];

    for (const def of ACHIEVEMENT_DEFINITIONS) {
      if (existingIds.has(def.id) || pendingAchievementUnlocks.has(def.id)) continue;

      const currentVal = def.getValue(stats);
      const isUnlocked =
        def.id === 'roi_king'
          ? stats.totalTournaments >= 50 && stats.roi >= 25
          : currentVal >= def.target;

      if (isUnlocked) {
        newlyUnlockedDefs.push(def);
      }
    }

    if (newlyUnlockedDefs.length === 0) return;

    const targetUserId = profile.id;
    const newIds = newlyUnlockedDefs.map((d) => d.id);
    newIds.forEach((id) => pendingAchievementUnlocks.add(id));

    try {
      const { achievements: serverIds, achievementDates } =
        await profileService.unlockAchievements(newIds);

      if (useProfileStore.getState().profile?.id !== targetUserId) return;

      const nowIso = new Date().toISOString();
      const mergedIds = Array.from(new Set([...existingIds, ...serverIds, ...newIds]));
      const existingDateMap = new Map(achievements.map((a) => [a.id, a.unlockedAt]));

      const nextAchievements: Achievement[] = mergedIds.map((id) => ({
        id,
        unlockedAt: achievementDates[id] || existingDateMap.get(id) || nowIso,
      }));

      set({ achievements: nextAchievements });

      const latestProfile = useProfileStore.getState().profile;
      if (latestProfile && latestProfile.id === targetUserId) {
        useProfileStore.getState().setupProfile({
          ...latestProfile,
          achievements: mergedIds,
          achievementDates: {
            ...(latestProfile.achievementDates || {}),
            ...achievementDates,
          },
        });
      }

      if (latestProfile?.privacy?.autoShareGoals && latestProfile.demoStatus === 'cleared') {
        const locale = useSettingsStore.getState().settings?.locale || 'en';
        const isItalian = locale === 'it';
        const localizedList = getTranslations(locale).goals.achievementList;

        for (const def of newlyUnlockedDefs) {
          const loc = localizedList[def.id as keyof typeof localizedList];
          const title = loc?.name || def.name;
          const desc = loc?.description || def.description;
          await useSocialStore
            .getState()
            .addPost({
              authorId: targetUserId,
              type: 'milestone',
              content: isItalian
                ? `🏆 Ho appena sbloccato il trofeo "${title}"! ${desc}.`
                : `🏆 I just unlocked the "${title}" achievement! ${desc}.`,
              isPublic: true,
            })
            .catch(console.error);
        }
      }
    } catch (error) {
      console.error('Failed to persist unlocked achievements:', error);
    } finally {
      newIds.forEach((id) => pendingAchievementUnlocks.delete(id));
    }
  },
}));
