// ============================================================
// GrindHub — Session Store (Zustand)
// All session + bankroll sync mutations execute atomically via RPC.
// ============================================================

import { create } from 'zustand';
import type { Session, PlayerStats, SocialSessionSnapshot } from '@/types';
import {
  getSessionProfit,
  calculateROI,
  calculateITM,
  calculateHourlyRate,
  calculateWinRate,
  sortSessionsDesc,
} from '@/lib/utils';
import { sessionService, type SessionLedgerSyncEntry } from '@/lib/services/session-service';
import { emitCrossTabSync } from '@/lib/cross-tab-sync';
import { useProfileStore } from './profile-store';
import { useGoalsStore } from './goals-store';
import { useSettingsStore } from './settings-store';
import { useSocialStore } from './social-store';
import { useBankrollStore } from './bankroll-store';

export interface SessionBankrollSyncItem {
  accountId: string;
  amount: number;
}

interface SessionState {
  sessions: Session[];
}

interface SessionActions {
  addSession: (
    session: Omit<Session, 'id' | 'createdAt' | 'updatedAt'>,
    bankrollSync?: SessionBankrollSyncItem[],
  ) => Promise<Session>;
  updateSession: (
    id: string,
    updates: Partial<Session>,
    bankrollSync?: SessionBankrollSyncItem[],
  ) => Promise<Session>;
  deleteSession: (id: string) => Promise<void>;
  setSessions: (sessions: Session[]) => void;
  getStats: (sessions?: Session[]) => PlayerStats;
}

type SessionStore = SessionState & SessionActions;

function isSortedDesc(sessions: Session[]): boolean {
  for (let i = 1; i < sessions.length; i++) {
    const prevDate = new Date(sessions[i - 1].date).getTime();
    const currDate = new Date(sessions[i].date).getTime();
    if (prevDate < currDate) return false;
    if (prevDate === currDate) {
      const prevCreated = new Date(sessions[i - 1].createdAt || 0).getTime();
      const currCreated = new Date(sessions[i].createdAt || 0).getTime();
      if (prevCreated < currCreated) return false;
    }
  }
  return true;
}

function buildSyncEntries(
  bankrollSync: SessionBankrollSyncItem[] | undefined,
  eventCount: number,
  locale: 'en' | 'it',
): SessionLedgerSyncEntry[] | null {
  if (bankrollSync === undefined) return null;
  const noteLabel =
    locale === 'it'
      ? `Sessione MTT (${eventCount} tornei)`
      : `MTT Session (${eventCount} events)`;
  return bankrollSync
    .filter((item) => item.accountId && Math.abs(item.amount) > 0.001)
    .map((item) => ({
      accountId: item.accountId,
      amount: Math.round(item.amount * 100) / 100,
      notes: noteLabel,
    }));
}

export const useSessionStore = create<SessionStore>()((set, get) => ({
  sessions: [],

  /**
   * Atomically creates a session and optionally records linked bankroll ledger entries
   * in a single PostgreSQL transaction (`save_session_with_ledger`).
   */
  addSession: async (session, bankrollSync) => {
    const profile = useProfileStore.getState().profile;
    const userId = profile?.id;
    if (!userId) throw new Error('User not authenticated');

    const settings = useSettingsStore.getState().settings;
    const syncEntries = buildSyncEntries(bankrollSync, session.eventCount, settings.locale);

    try {
      const result = await sessionService.saveSessionWithLedger({
        sessionId: null,
        date: session.date,
        platforms: session.platforms,
        duration: session.duration,
        eventCount: session.eventCount,
        cashesCount: session.cashesCount,
        totalBuyIns: session.totalBuyIns,
        totalCashes: session.totalCashes,
        notes: session.notes,
        syncEntries,
      });

      if (useProfileStore.getState().profile?.id !== userId) {
        return result.session;
      }

      const newSession = result.session;
      const updatedSessions = sortSessionsDesc([newSession, ...get().sessions]);
      set({ sessions: updatedSessions });

      if (syncEntries !== null) {
        useBankrollStore.getState().applySessionLedgerUpdate({
          sessionId: newSession.id,
          insertedTransactions: result.transactions,
          deletedTransactionIds: result.deletedTransactionIds,
          updatedAccounts: result.updatedAccounts,
          replaceExisting: false,
        });
      }

      await useGoalsStore.getState().evaluateActiveGoals(updatedSessions).catch(console.error);
      void useGoalsStore.getState().checkAchievements(get().getStats(updatedSessions));

      // Auto-share profitable session ONLY when Demo Mode has been cleared
      const profit = getSessionProfit(newSession);
      if (settings.autoShareSessions && profit > 0 && profile.demoStatus === 'cleared') {
        const showProfit = profile.privacy?.showProfit ?? false;

        // Explicitly whitelist safe public fields (NEVER leak private `session.notes`)
        const safeSessionSnapshot: SocialSessionSnapshot = {
          id: newSession.id,
          date: newSession.date,
          platforms: newSession.platforms,
          duration: newSession.duration,
          eventCount: newSession.eventCount,
          cashesCount: newSession.cashesCount,
          currency: settings.currency,
          ...(showProfit
            ? {
                totalBuyIns: newSession.totalBuyIns,
                totalCashes: newSession.totalCashes,
              }
            : {}),
        };

        const isItalian = settings.locale === 'it';
        const content = isItalian
          ? `Sessione MTT chiusa in profitto (${newSession.eventCount} tornei, ${newSession.cashesCount} ITM)!`
          : `Finished a profitable MTT session (${newSession.eventCount} events, ${newSession.cashesCount} ITM)!`;

        await useSocialStore
          .getState()
          .addPost({
            authorId: userId,
            type: 'session_result',
            content,
            sessionData: safeSessionSnapshot,
            isPublic: true,
          })
          .catch(console.error);
      }

      emitCrossTabSync(userId, ['sessions', 'bankroll', 'goals', 'social']);
      return newSession;
    } catch (error) {
      console.error('Failed to add session:', error);
      throw error;
    }
  },

  /**
   * Atomically updates a session and replaces its linked bankroll ledger entries
   * (when `bankrollSync` is provided) in a single PostgreSQL transaction.
   */
  updateSession: async (id, updates, bankrollSync) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    const existing = get().sessions.find((s) => s.id === id);
    if (!existing) throw new Error('Session not found');

    const merged: Session = { ...existing, ...updates };
    const settings = useSettingsStore.getState().settings;
    const syncEntries = buildSyncEntries(bankrollSync, merged.eventCount, settings.locale);

    try {
      const result = await sessionService.saveSessionWithLedger({
        sessionId: id,
        date: merged.date,
        platforms: merged.platforms,
        duration: merged.duration,
        eventCount: merged.eventCount,
        cashesCount: merged.cashesCount,
        totalBuyIns: merged.totalBuyIns,
        totalCashes: merged.totalCashes,
        notes: merged.notes,
        syncEntries,
      });

      if (useProfileStore.getState().profile?.id !== userId) {
        return result.session;
      }

      const savedSession = result.session;
      const updatedSessions = sortSessionsDesc(
        get().sessions.map((s) => (s.id === id ? savedSession : s)),
      );
      set({ sessions: updatedSessions });

      if (bankrollSync !== undefined) {
        useBankrollStore.getState().applySessionLedgerUpdate({
          sessionId: id,
          insertedTransactions: result.transactions,
          deletedTransactionIds: result.deletedTransactionIds,
          updatedAccounts: result.updatedAccounts,
          replaceExisting: true,
        });
      }

      await useGoalsStore.getState().evaluateActiveGoals(updatedSessions).catch(console.error);
      void useGoalsStore.getState().checkAchievements(get().getStats(updatedSessions));

      const socialStateOnUpdate = useSocialStore.getState();
      if (socialStateOnUpdate.feed.some((p) => p.sessionData?.id === id)) {
        const latestProfile = useProfileStore.getState().profile;
        const showProfit = latestProfile?.privacy?.showProfit ?? false;
        const showVolume = latestProfile?.privacy?.showVolume ?? true;
        const showITM = latestProfile?.privacy?.showITM ?? true;
        useSocialStore.setState({
          feed: socialStateOnUpdate.feed.map((p) => {
            if (p.sessionData?.id !== id) return p;
            return {
              ...p,
              sessionData: {
                id: savedSession.id,
                date: savedSession.date,
                platforms: savedSession.platforms,
                duration: savedSession.duration,
                currency: settings.currency,
                ...(showVolume ? { eventCount: savedSession.eventCount } : {}),
                ...(showITM ? { cashesCount: savedSession.cashesCount } : {}),
                ...(showProfit
                  ? {
                      totalBuyIns: savedSession.totalBuyIns,
                      totalCashes: savedSession.totalCashes,
                    }
                  : {}),
              },
            };
          }),
        });
      }
      emitCrossTabSync(userId, ['sessions', 'bankroll', 'goals', 'social']);

      return savedSession;
    } catch (error) {
      console.error('Failed to update session:', error);
      throw error;
    }
  },

  /**
   * Atomically deletes a session, removes its linked bankroll transactions,
   * and reconciles account balances in one PostgreSQL RPC.
   */
  deleteSession: async (id) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const result = await sessionService.deleteSessionWithLedger(id);
      if (useProfileStore.getState().profile?.id !== userId) return;

      const updatedSessions = get().sessions.filter((s) => s.id !== id);
      set({ sessions: updatedSessions });

      useBankrollStore.getState().applySessionLedgerUpdate({
        sessionId: id,
        insertedTransactions: [],
        deletedTransactionIds: result.deletedTransactionIds,
        updatedAccounts: result.updatedAccounts,
        replaceExisting: true,
      });

      const socialStateOnDelete = useSocialStore.getState();
      if (socialStateOnDelete.feed.some((p) => p.sessionData?.id === id)) {
        useSocialStore.setState({
          feed: socialStateOnDelete.feed.filter((p) => p.sessionData?.id !== id),
        });
      }

      await useGoalsStore.getState().evaluateActiveGoals(updatedSessions).catch(console.error);
      void useGoalsStore.getState().checkAchievements(get().getStats(updatedSessions));
      emitCrossTabSync(userId, ['sessions', 'bankroll', 'goals', 'social']);
    } catch (error) {
      console.error('Failed to delete session:', error);
      throw error;
    }
  },

  setSessions: (sessions) => set({ sessions: sortSessionsDesc(sessions) }),

  /**
   * Single-pass O(N) poker telemetry calculation (zero redundant sorts when input is already DESC).
   */
  getStats: (sessionsOverride?) => {
    const rawSessions = sessionsOverride ?? get().sessions;

    if (rawSessions.length === 0) {
      return {
        totalProfit: 0,
        totalSessions: 0,
        totalTournaments: 0,
        roi: 0,
        itm: 0,
        avgBuyIn: 0,
        hourlyRate: 0,
        biggestWin: 0,
        worstLoss: 0,
        maxDrawdown: 0,
        currentStreak: 0,
        bestStreak: 0,
        totalHoursPlayed: 0,
        winRate: 0,
      };
    }

    const descSessions =
      sessionsOverride === undefined || isSortedDesc(rawSessions)
        ? rawSessions
        : sortSessionsDesc(rawSessions);

    let totalProfitCents = 0;
    let totalBuyInsCents = 0;
    let totalMinutes = 0;
    let totalTournaments = 0;
    let cashCount = 0;
    let winCount = 0;
    let biggestWinCents = 0;
    let worstLossCents = 0;

    // Chronological walk (oldest -> newest) for maxDrawdown & bestStreak
    let cumCents = 0;
    let peakCents = 0;
    let maxDdCents = 0;
    let runningWinStreak = 0;
    let bestStreak = 0;

    for (let i = descSessions.length - 1; i >= 0; i--) {
      const s = descSessions[i];
      const p = getSessionProfit(s);
      const pCents = Math.round(p * 100);
      const buyInCents = Math.round((Number.isFinite(s.totalBuyIns) ? s.totalBuyIns : 0) * 100);

      totalProfitCents += pCents;
      totalBuyInsCents += buyInCents;
      totalMinutes += Number.isFinite(s.duration) ? s.duration : 0;
      totalTournaments += Number.isFinite(s.eventCount) ? s.eventCount : 0;
      cashCount += Number.isFinite(s.cashesCount) ? s.cashesCount : 0;

      if (pCents > 0) {
        winCount++;
        runningWinStreak++;
        if (runningWinStreak > bestStreak) bestStreak = runningWinStreak;
      } else {
        runningWinStreak = 0;
      }

      if (pCents > biggestWinCents) biggestWinCents = pCents;
      if (pCents < worstLossCents) worstLossCents = pCents;

      cumCents += pCents;
      if (cumCents > peakCents) peakCents = cumCents;
      const ddCents = peakCents - cumCents;
      if (ddCents > maxDdCents) maxDdCents = ddCents;
    }

    // Current streak from newest session forward (early exit in O(k))
    let currentStreak = 0;
    const newestProfit = getSessionProfit(descSessions[0]);
    if (newestProfit !== 0) {
      const dir = newestProfit > 0 ? 1 : -1;
      for (let i = 0; i < descSessions.length; i++) {
        const p = getSessionProfit(descSessions[i]);
        if (dir === 1 && p > 0) {
          currentStreak++;
        } else if (dir === -1 && p < 0) {
          currentStreak--;
        } else {
          break;
        }
      }
    }

    const totalProfit = totalProfitCents / 100;
    const totalBuyIns = totalBuyInsCents / 100;

    return {
      totalProfit,
      totalSessions: descSessions.length,
      totalTournaments,
      roi: calculateROI(totalProfit, totalBuyIns),
      itm: calculateITM(cashCount, totalTournaments),
      avgBuyIn: totalTournaments > 0 ? totalBuyIns / totalTournaments : 0,
      hourlyRate: calculateHourlyRate(totalProfit, totalMinutes),
      biggestWin: biggestWinCents / 100,
      worstLoss: worstLossCents / 100,
      maxDrawdown: maxDdCents / 100,
      currentStreak,
      bestStreak,
      totalHoursPlayed: totalMinutes / 60,
      winRate: calculateWinRate(winCount, descSessions.length),
    };
  },
}));
