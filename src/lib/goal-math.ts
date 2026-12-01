// ============================================================
// GrindHub — Goal Period & Metric Evaluation Helpers
// Pure functions shared by `useGoalsStore`, `/goals`, and unit tests.
// ============================================================

import { addDays, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import {
  calculateROI,
  getSessionProfit,
  isoToDateInput,
  sumAccountBalances,
} from '@/lib/utils';
import type { BankrollAccount, BankrollTransaction, Goal, Session } from '@/types';

export type GoalPeriodPreset = 'today' | 'this_week' | 'this_month' | 'custom';

/**
 * Computes timezone-safe `'yyyy-MM-dd'` start and deadline dates for preset goal windows.
 */
export function getGoalPresetDateRange(
  preset: GoalPeriodPreset,
  now: Date = new Date(),
): { startDateInput: string; deadlineInput: string } {
  const todayStr = format(now, 'yyyy-MM-dd');

  switch (preset) {
    case 'today':
      return { startDateInput: todayStr, deadlineInput: todayStr };
    case 'this_week':
      return {
        startDateInput: format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
        deadlineInput: format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
      };
    case 'this_month':
      return {
        startDateInput: format(startOfMonth(now), 'yyyy-MM-dd'),
        deadlineInput: format(endOfMonth(now), 'yyyy-MM-dd'),
      };
    case 'custom':
    default:
      return {
        startDateInput: todayStr,
        deadlineInput: format(addDays(now, 30), 'yyyy-MM-dd'),
      };
  }
}

export interface GoalEvaluationResult {
  value: number;
  sampleMet: boolean;
}

/**
 * Evaluates a goal's current progress purely from sessions and bankroll data
 * inside `[startDate || createdAt, deadline]`.
 *
 * For `'bankroll'` goals with `excludeDeposits !== false`, strips net external
 * cashflows (deposits, withdrawals, transfers) recorded on `poker_room` accounts
 * inside the goal window so depositing or withdrawing money never fakes/breaks growth.
 */
export function evaluateGoalMetric(
  goal: Pick<
    Goal,
    'type' | 'startDate' | 'createdAt' | 'deadline' | 'excludeDeposits' | 'baselineValue' | 'currentValue'
  >,
  sessions: Session[],
  accounts: BankrollAccount[],
  transactions: BankrollTransaction[] = [],
): GoalEvaluationResult {
  const startDay = goal.startDate
    ? isoToDateInput(goal.startDate)
    : goal.createdAt
      ? isoToDateInput(goal.createdAt)
      : '2020-01-01';
  const endDay = goal.deadline ? isoToDateInput(goal.deadline) : '';

  const windowSessions = sessions.filter((s) => {
    const sDay = isoToDateInput(s.date);
    if (sDay < startDay) return false;
    if (endDay && sDay > endDay) return false;
    return true;
  });

  let profitCents = 0;
  let buyInsCents = 0;
  let totalTournaments = 0;
  let totalDurationMinutes = 0;

  for (const s of windowSessions) {
    profitCents += Math.round(getSessionProfit(s) * 100);
    const bi = Number(s.totalBuyIns);
    if (Number.isFinite(bi) && bi > 0) {
      buyInsCents += Math.round(bi * 100);
    }
    totalTournaments += s.eventCount && s.eventCount > 0 ? s.eventCount : 1;
    if (Number.isFinite(s.duration) && s.duration > 0) {
      totalDurationMinutes += s.duration;
    }
  }

  const totalProfit = profitCents / 100;
  const totalBuyIns = buyInsCents / 100;

  switch (goal.type) {
    case 'profit':
      return { value: totalProfit, sampleMet: true };

    case 'volume':
      return { value: totalTournaments, sampleMet: true };

    case 'roi': {
      const roi = totalBuyIns > 0 ? Math.round(calculateROI(totalProfit, totalBuyIns) * 10) / 10 : 0;
      return {
        value: Number.isFinite(roi) ? roi : 0,
        sampleMet: totalTournaments >= 10,
      };
    }

    case 'time': {
      const hours = Math.round((totalDurationMinutes / 60) * 10) / 10;
      return { value: Number.isFinite(hours) ? hours : 0, sampleMet: true };
    }

    case 'bankroll': {
      const playableBankroll = sumAccountBalances(accounts, true);
      if (goal.excludeDeposits === false) {
        return { value: playableBankroll, sampleMet: true };
      }

      const playableAccounts = accounts.filter((a) => a.category === 'poker_room');
      const playableIds = new Set(playableAccounts.map((a) => a.id));
      const accountCreatedMs = new Map(
        playableAccounts.map((a) => [a.id, a.createdAt ? new Date(a.createdAt).getTime() : NaN]),
      );
      const goalCreatedMs = goal.createdAt ? new Date(goal.createdAt).getTime() : NaN;
      const hasGoalCreatedMs = Number.isFinite(goalCreatedMs);

      let externalFlowCents = 0;
      for (const tx of transactions) {
        if (!playableIds.has(tx.accountId)) continue;
        const txDay = isoToDateInput(tx.date);
        if (txDay < startDay) continue;
        if (endDay && txDay > endDay) continue;

        // Exclude `Initial Balance` and external flows recorded before/at goal creation,
        // because they were already reflected in `playableBankroll` when the goal started.
        if (hasGoalCreatedMs) {
          const txCreatedMs = tx.createdAt ? new Date(tx.createdAt).getTime() : NaN;
          if (Number.isFinite(txCreatedMs) && txCreatedMs <= goalCreatedMs) {
            continue;
          }
          if (tx.type === 'deposit' && tx.notes === 'Initial Balance') {
            const accMs = accountCreatedMs.get(tx.accountId) ?? NaN;
            if (!Number.isFinite(txCreatedMs) || (Number.isFinite(accMs) && accMs <= goalCreatedMs)) {
              continue;
            }
          }
        } else if (tx.type === 'deposit' && tx.notes === 'Initial Balance') {
          continue;
        }

        const amtAbsCents = Math.round(Math.abs(Number(tx.amount) || 0) * 100);
        if (tx.type === 'deposit') {
          externalFlowCents += amtAbsCents;
        } else if (tx.type === 'withdrawal') {
          externalFlowCents -= amtAbsCents;
        } else if (tx.type === 'transfer') {
          externalFlowCents += Math.round((Number(tx.amount) || 0) * 100);
        }
      }

      const organicCents = Math.round(playableBankroll * 100) - externalFlowCents;
      return {
        value: organicCents / 100,
        sampleMet: true,
      };
    }

    case 'custom':
    default:
      return {
        value: Number.isFinite(goal.currentValue) ? goal.currentValue : 0,
        sampleMet: true,
      };
  }
}
