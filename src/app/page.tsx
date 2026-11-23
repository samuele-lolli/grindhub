'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  Target,
  BarChart3,
  CreditCard,
  Clock,
  ChevronRight,
  Plus,
  Shield,
  ArrowUpRight,
  Users,
  Wallet,
  RefreshCw,
  Flame,
} from 'lucide-react';
import { useSessionStore } from '@/stores/session-store';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useProfileStore } from '@/stores/profile-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useGoalsStore } from '@/stores/goals-store';
import { SyncBalancesModal } from '@/components/ui/SyncBalancesModal';
import { useI18n } from '@/i18n';
import {
  formatCurrency,
  formatPercent,
  formatDate,
  formatDuration,
  formatNumber,
  getSessionProfit,
  getProfitClass,
  getBankrollHealth,
  getPlatformLabel,
  sortSessionsDesc,
  isoToDateInput,
} from '@/lib/utils';
import type { Goal } from '@/types';
import styles from './page.module.css';

/**
 * DashboardPage — Primary Grinder Control Room after login.
 */
export default function DashboardPage() {
  const { t, locale } = useI18n();
  const sessions = useSessionStore((s) => s.sessions);
  const getStats = useSessionStore((s) => s.getStats);
  const accounts = useBankrollStore((s) => s.accounts);
  const profile = useProfileStore((s) => s.profile);
  const settings = useSettingsStore((s) => s.settings);
  const goals = useGoalsStore((s) => s.goals);

  const [showSyncModal, setShowSyncModal] = useState(false);

  const currency = settings?.currency || 'EUR';
  const activeGoals = useMemo(
    () => goals.filter((g) => g.status === 'active').slice(0, 3),
    [goals],
  );

  const stats = useMemo(() => getStats(sessions), [getStats, sessions]);
  const totalBankroll = useMemo(
    () =>
      accounts
        .filter((a) => a.category === 'poker_room')
        .reduce((sum, a) => sum + a.balance, 0),
    [accounts],
  );
  const totalNetWorth = useMemo(
    () => accounts.reduce((sum, a) => sum + a.balance, 0),
    [accounts],
  );
  const abiRatio = useMemo(
    () => (stats.avgBuyIn > 0 ? totalBankroll / stats.avgBuyIn : 0),
    [totalBankroll, stats.avgBuyIn],
  );
  const abiBuyIns = useMemo(
    () => (stats.avgBuyIn > 0 && totalBankroll >= stats.avgBuyIn ? Math.floor(abiRatio) : 0),
    [stats.avgBuyIn, totalBankroll, abiRatio],
  );
  const rollDepthDisplay = useMemo(() => {
    if (stats.avgBuyIn <= 0) return '—';
    if (totalBankroll >= stats.avgBuyIn) return `${Math.floor(abiRatio)}x ABI`;
    return `${abiRatio.toFixed(1)}x ABI`;
  }, [stats.avgBuyIn, totalBankroll, abiRatio]);

  const hasPokerRooms = useMemo(
    () => accounts.some((a) => a.category === 'poker_room'),
    [accounts],
  );
  const recommendedSafeAbi = useMemo(
    () => (totalBankroll > 0 ? totalBankroll / 100 : 0),
    [totalBankroll],
  );
  const health = useMemo(
    () => getBankrollHealth(totalBankroll, stats.avgBuyIn, 'mtt', hasPokerRooms),
    [totalBankroll, stats.avgBuyIn, hasPokerRooms],
  );
  const recentSessions = useMemo(() => sortSessionsDesc(sessions).slice(0, 8), [sessions]);

  // Timezone-safe current month summary
  const thisMonthStats = useMemo(() => {
    const now = new Date();
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthSessions = sessions.filter((s) =>
      isoToDateInput(s.date).startsWith(currentMonthPrefix),
    );
    let monthProfit = 0;
    let monthBuyIns = 0;
    let monthMtts = 0;
    let bestSession = 0;
    let worstSession = 0;
    let winCount = 0;

    monthSessions.forEach((s, idx) => {
      const p = getSessionProfit(s);
      monthProfit += p;
      monthBuyIns += s.totalBuyIns;
      monthMtts += s.eventCount || 1;
      if (p > 0) winCount++;
      if (idx === 0 || p > bestSession) bestSession = p;
      if (idx === 0 || p < worstSession) worstSession = p;
    });

    const monthRoi = monthBuyIns > 0 ? (monthProfit / monthBuyIns) * 100 : 0;
    return {
      count: monthSessions.length,
      mtts: monthMtts,
      profit: monthProfit,
      roi: monthRoi,
      best: bestSession,
      worst: worstSession,
      winRate: monthSessions.length > 0 ? (winCount / monthSessions.length) * 100 : 0,
    };
  }, [sessions]);

  const today = new Date().toLocaleDateString(locale === 'it' ? 'it-IT' : 'en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const displayName = profile?.displayName || t.common.playerFallback;
  const totalBuyInsInvested = useMemo(
    () => sessions.reduce((sum, s) => sum + s.totalBuyIns, 0),
    [sessions],
  );
  const totalCashesCount = useMemo(
    () => sessions.reduce((sum, s) => sum + s.cashesCount, 0),
    [sessions],
  );

  const statCards = [
    {
      label: t.analytics.totalProfit,
      value: formatCurrency(stats.totalProfit, currency, true),
      sub: `${stats.winRate.toFixed(0)}% ${t.dashboard.winningSessions}`,
      icon: <DollarSign size={20} />,
      color: stats.totalProfit > 0 ? 'green' : stats.totalProfit < 0 ? 'red' : 'blue',
    },
    {
      label: t.analytics.roi,
      value: formatPercent(stats.roi),
      sub: `${t.dashboard.invested}: ${formatCurrency(totalBuyInsInvested, currency)}`,
      icon: <TrendingUp size={20} />,
      color: stats.roi >= 0 ? 'blue' : 'red',
    },
    {
      label: t.analytics.itm,
      value: `${stats.itm.toFixed(1)}%`,
      sub: `${formatNumber(totalCashesCount, 0, locale)} / ${formatNumber(stats.totalTournaments, 0, locale)} MTT`,
      icon: <Target size={20} />,
      color: 'purple',
    },
    {
      label: t.dashboard.mttVolume,
      value: `${formatNumber(stats.totalTournaments, 0, locale)} MTT`,
      sub: `${formatNumber(stats.totalSessions, 0, locale)} ${t.dashboard.sessionsLogged}`,
      icon: <BarChart3 size={20} />,
      color: 'gold',
    },
    {
      label: t.analytics.avgBuyIn,
      value: formatCurrency(stats.avgBuyIn, currency),
      sub:
        stats.avgBuyIn > 0
          ? `${abiBuyIns > 0 ? abiBuyIns : abiRatio.toFixed(1)}x ${t.dashboard.inRoll}`
          : t.dashboard.safeTarget,
      icon: <CreditCard size={20} />,
      color: 'blue',
    },
    {
      label: t.analytics.hourlyRate,
      value: `${formatCurrency(stats.hourlyRate, currency, true)}/h`,
      sub: `${stats.totalHoursPlayed.toFixed(1)}h ${t.dashboard.totalGrind}`,
      icon: <Clock size={20} />,
      color: stats.hourlyRate > 0 ? 'green' : stats.hourlyRate < 0 ? 'red' : 'blue',
    },
  ];

  const healthColors: Record<string, string> = {
    healthy: 'var(--accent-green)',
    caution: 'var(--accent-gold)',
    danger: 'var(--accent-red)',
    uncalibrated: 'var(--text-secondary)',
  };
  const healthLabels: Record<string, string> = {
    healthy: t.dashboard.healthHealthy,
    caution: t.dashboard.healthCaution,
    danger: t.dashboard.healthDanger,
    uncalibrated: t.dashboard.healthUncalibrated,
  };

  const formatGoalProgress = (goal: Goal): string => {
    if (goal.type === 'profit' || goal.type === 'bankroll') {
      return `${formatCurrency(goal.currentValue, currency)} / ${formatCurrency(
        goal.targetValue,
        currency,
      )}`;
    }
    if (goal.type === 'roi') {
      return `${Number(goal.currentValue.toFixed(1))}% / ${goal.targetValue}%`;
    }
    if (goal.type === 'time') {
      return `${Number(goal.currentValue.toFixed(1))}h / ${goal.targetValue}h`;
    }
    if (goal.type === 'volume') {
      return `${formatNumber(goal.currentValue, 0, locale)} / ${formatNumber(goal.targetValue, 0, locale)} MTT`;
    }
    return `${formatNumber(goal.currentValue, 0, locale)} / ${formatNumber(goal.targetValue, 0, locale)}`;
  };

  return (
    <div className="page-container">
      {/* Welcome Banner */}
      <div className={styles.welcomeBanner}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className={styles.welcomeTitle}>
              {t.dashboard.welcome}, {displayName}
            </h1>
            {stats.currentStreak !== 0 && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  background:
                    stats.currentStreak > 0 ? 'var(--accent-green-bg)' : 'var(--accent-red-bg)',
                  color: stats.currentStreak > 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                  border: `1px solid ${
                    stats.currentStreak > 0 ? 'rgba(0,229,153,0.3)' : 'rgba(255,59,92,0.3)'
                  }`,
                }}
              >
                <Flame size={13} />
                {stats.currentStreak > 0
                  ? `+${stats.currentStreak} ${t.dashboard.hotStreak}`
                  : `${stats.currentStreak} ${t.dashboard.downswing}`}
              </span>
            )}
          </div>
          <p className={styles.welcomeSub}>
            {today} — {t.dashboard.controlRoom}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setShowSyncModal(true)}
            className={styles.syncRollBtn}
          >
            <RefreshCw size={16} /> {t.dashboard.quickSync}
          </button>
          <Link href="/sessions?new=1" className={styles.addSessionBtn}>
            <Plus size={18} /> {t.dashboard.addSession}
          </Link>
        </div>
      </div>

      {/* Stat Cards Grid */}
      <div className={styles.statsGrid}>
        {statCards.map((card, i) => (
          <div
            key={i}
            className={`${styles.statCard} ${styles[`c${card.color}`]}`}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className={styles.statIcon}>{card.icon}</div>
            <div className={styles.statContent}>
              <span className={styles.statLabel}>{card.label}</span>
              <span className={styles.statValue}>{card.value}</span>
              {card.sub && <span className={styles.statSub}>{card.sub}</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Two Column Layout */}
      <div className={styles.twoCol}>
        {/* Left: Recent Sessions */}
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>{t.dashboard.recentSessions}</h2>
            <Link href="/sessions" className={styles.viewAllLink}>
              {t.common.viewAll} <ChevronRight size={14} />
            </Link>
          </div>
          <div className={styles.sessionsList}>
            {recentSessions.length === 0 ? (
              <div className={styles.emptySection}>
                <p>{t.dashboard.noSessionsYet}</p>
              </div>
            ) : (
              recentSessions.map((session, i) => {
                const profit = getSessionProfit(session);
                const name = `${t.dashboard.mttSessionLabel} (${session.eventCount} MTT · ${session.cashesCount} ITM)`;
                const plats = session.platforms
                  .map((p) => getPlatformLabel(p, locale))
                  .join(', ');
                return (
                  <Link
                    key={session.id}
                    href="/sessions"
                    className={styles.sessionRow}
                    style={{ animationDelay: `${i * 40}ms` }}
                  >
                    <div className={styles.sessionLeft}>
                      <span className={styles.sessionDate}>{formatDate(session.date, locale)}</span>
                      <span className={styles.sessionName}>{name}</span>
                      <span className={styles.sessionMeta}>
                        <span className={styles.platformBadge}>{plats}</span>·{' '}
                        {formatDuration(session.duration)}
                      </span>
                    </div>
                    <span className={`${styles.sessionProfit} ${getProfitClass(profit)}`}>
                      {formatCurrency(profit, currency, true)}
                    </span>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Bankroll + Goals + Quick Actions */}
        <div className={styles.rightCol}>
          {/* Bankroll Overview */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>{t.dashboard.bankrollOverview}</h2>
              <Link href="/bankroll" className={styles.viewAllLink}>
                {t.dashboard.manage} <ChevronRight size={14} />
              </Link>
            </div>
            <div className={styles.bankrollCard}>
              <div className={styles.bankrollTop}>
                <Wallet
                  size={22}
                  className={`${styles.bankrollIcon} ${getProfitClass(totalBankroll)}`}
                />
                <div>
                  <span className={styles.bankrollLabel}>{t.dashboard.playableBankroll}</span>
                  <span className={`${styles.bankrollValue} ${getProfitClass(totalBankroll)}`}>
                    {formatCurrency(totalBankroll, currency)}
                  </span>
                </div>
                <span
                  className={styles.healthBadge}
                  style={{ color: healthColors[health], borderColor: healthColors[health] }}
                >
                  <Shield size={12} /> {healthLabels[health]}
                </span>
              </div>
              <div className={styles.bankrollMetricsGrid}>
                <div>
                  <span className={styles.metricMiniLabel}>{t.dashboard.netWorth}</span>
                  <span className={styles.metricMiniValue}>
                    {formatCurrency(totalNetWorth, currency)}
                  </span>
                </div>
                <div>
                  <span className={styles.metricMiniLabel}>{t.dashboard.rollDepth}</span>
                  <span className={styles.metricMiniValue} style={{ color: 'var(--accent-blue)' }}>
                    {rollDepthDisplay}
                  </span>
                </div>
                <div>
                  <span className={styles.metricMiniLabel}>{t.dashboard.safeAbi100}</span>
                  <span
                    className={styles.metricMiniValue}
                    style={{ color: 'var(--accent-green)' }}
                  >
                    {formatCurrency(recommendedSafeAbi, currency)}
                  </span>
                </div>
              </div>
              <div className={styles.accountsList}>
                {accounts.length === 0 ? (
                  <Link href="/bankroll" className={styles.emptyAccountsLink}>
                    {t.bankroll.emptyAccounts}
                  </Link>
                ) : (
                  accounts.map((acc) => (
                    <div key={acc.id} className={styles.accountRow}>
                      <span className={styles.accountName}>{acc.name}</span>
                      <span className={styles.accountBalance}>
                        {formatCurrency(acc.balance, acc.currency || currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Active Goals */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>{t.dashboard.activeGoalsTitle}</h2>
              <Link href="/goals" className={styles.viewAllLink}>
                {t.dashboard.manage} <ChevronRight size={14} />
              </Link>
            </div>
            <div className={styles.quickActions}>
              {activeGoals.length === 0 ? (
                <Link href="/goals" className={styles.actionCard}>
                  <span style={{ color: 'var(--text-muted)' }}>{t.dashboard.noActiveGoals}</span>
                  <ArrowUpRight size={14} />
                </Link>
              ) : (
                activeGoals.map((goal) => {
                  const pct =
                    goal.targetValue > 0
                      ? Math.min(100, Math.max(0, (goal.currentValue / goal.targetValue) * 100))
                      : 0;
                  return (
                    <div key={goal.id} className={styles.goalCard}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                        }}
                      >
                        <span style={{ fontWeight: 'var(--font-semibold)' }}>{goal.title}</span>
                        <span
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                            fontFamily: 'var(--font-mono)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatGoalProgress(goal)}
                        </span>
                      </div>
                      <div
                        style={{
                          width: '100%',
                          height: '6px',
                          background: 'var(--bg-tertiary)',
                          borderRadius: '3px',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            background: 'var(--gradient-primary)',
                            width: `${pct}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Quick Actions */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>{t.dashboard.quickActions}</h2>
            </div>
            <div className={styles.quickActions}>
              <Link href="/analytics" className={styles.actionCard}>
                <BarChart3 size={20} /> <span>{t.dashboard.viewAnalytics}</span>{' '}
                <ArrowUpRight size={14} />
              </Link>
              <Link href="/social" className={styles.actionCard}>
                <Users size={20} /> <span>{t.dashboard.communityLeaderboardAction}</span>{' '}
                <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* This Month Summary */}
      <div className={styles.monthSummary}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>{t.dashboard.thisMonth}</h2>
        </div>
        <div className={styles.monthGrid}>
          <div className={styles.monthStat}>
            <span className={styles.monthStatLabel}>{t.dashboard.mttVolume}</span>
            <span className={styles.monthStatValue}>
              {thisMonthStats.mtts} MTT{' '}
              <small style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                ({thisMonthStats.count})
              </small>
            </span>
          </div>
          <div className={styles.monthStat}>
            <span className={styles.monthStatLabel}>{t.sessions.profit}</span>
            <span
              className={`${styles.monthStatValue} ${getProfitClass(thisMonthStats.profit)}`}
            >
              {formatCurrency(thisMonthStats.profit, currency, true)}
            </span>
          </div>
          <div className={styles.monthStat}>
            <span className={styles.monthStatLabel}>{t.dashboard.roiWinRate}</span>
            <span className={styles.monthStatValue}>
              {formatPercent(thisMonthStats.roi)} · {thisMonthStats.winRate.toFixed(0)}%
            </span>
          </div>
          <div className={styles.monthStat}>
            <span className={styles.monthStatLabel}>{t.dashboard.bestSession}</span>
            <span
              className={`${styles.monthStatValue} ${
                thisMonthStats.count > 0 ? getProfitClass(thisMonthStats.best) : 'profit-neutral'
              }`}
            >
              {thisMonthStats.count > 0
                ? formatCurrency(thisMonthStats.best, currency, true)
                : '—'}
            </span>
          </div>
          <div className={styles.monthStat}>
            <span className={styles.monthStatLabel}>{t.dashboard.worstSession}</span>
            <span
              className={`${styles.monthStatValue} ${
                thisMonthStats.count > 0 ? getProfitClass(thisMonthStats.worst) : 'profit-neutral'
              }`}
            >
              {thisMonthStats.count > 0
                ? formatCurrency(thisMonthStats.worst, currency, true)
                : '—'}
            </span>
          </div>
        </div>
      </div>

      <SyncBalancesModal isOpen={showSyncModal} onClose={() => setShowSyncModal(false)} />
    </div>
  );
}
