'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
  type TooltipItem,
  type ScriptableContext,
} from 'chart.js';
import dynamic from 'next/dynamic';
import {
  TrendingUp,
  Target,
  BarChart3,
  DollarSign,
  CreditCard,
  Clock,
  ShieldAlert,
  Flame,
  Plus,
} from 'lucide-react';
import { Tooltip as UITooltip } from '@/components/ui/Tooltip';
import { useSessionStore } from '@/stores/session-store';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useI18n } from '@/i18n';
import {
  formatCurrency,
  getCurrencySymbol,
  formatPercent,
  formatNumber,
  getSessionProfit,
  getSessionBuyIn,
  getProfitClass,
  filterSessionsByTime,
  getPlatformLabel,
  isSessionProfitable,
  isoToDateInput,
  sortSessionsAsc,
  formatChartDayLabel,
  buildPlayableBankrollCurve,
} from '@/lib/utils';
import type { TimeFilter, Platform } from '@/types';
import styles from './page.module.css';

const Line = dynamic(() => import('react-chartjs-2').then((mod) => mod.Line), { ssr: false });
const Bar = dynamic(() => import('react-chartjs-2').then((mod) => mod.Bar), { ssr: false });
const Doughnut = dynamic(() => import('react-chartjs-2').then((mod) => mod.Doughnut), {
  ssr: false,
});

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
);

const TIME_FILTER_IDS: TimeFilter[] = ['7d', '30d', '90d', '1y', 'all'];

/**
 * AnalyticsPage — Rigorous end-of-session MTT telemetry & bankroll analytics.
 */
export default function AnalyticsPage() {
  const { t, locale, formatMessage } = useI18n();
  const sessions = useSessionStore((s) => s.sessions);
  const getStats = useSessionStore((s) => s.getStats);
  const accounts = useBankrollStore((s) => s.accounts);
  const transactions = useBankrollStore((s) => s.transactions);
  const settings = useSettingsStore((s) => s.settings);
  const currency = settings?.currency || 'EUR';
  const sym = getCurrencySymbol(currency);
  const [filter, setFilter] = useState<TimeFilter>('all');
  const [showAllMonths, setShowAllMonths] = useState(false);

  const timeFilters = useMemo(
    () => TIME_FILTER_IDS.map((id) => ({ id, label: t.time[id] })),
    [t.time],
  );

  const filtered = useMemo(() => filterSessionsByTime(sessions, filter), [sessions, filter]);
  const stats = useMemo(() => getStats(filtered), [getStats, filtered]);

  // Deep MTT Telemetry: ATH, Current Drawdown, Max Drawdown, Worst Session, Grind Speed
  const deepMetrics = useMemo(() => {
    const sorted = sortSessionsAsc(filtered);
    let runningCents = 0;
    let peakCents = 0;
    let totalCashes = 0;

    sorted.forEach((s) => {
      const pCents = Math.round(getSessionProfit(s) * 100);
      runningCents += pCents;
      if (runningCents > peakCents) peakCents = runningCents;
      totalCashes += Number.isFinite(s.cashesCount) ? s.cashesCount : 0;
    });

    const maxDrawdown = stats.maxDrawdown ?? 0;
    const worstSession = stats.worstLoss ?? 0;
    const currentDrawdown = Math.max(0, (peakCents - runningCents) / 100);
    const currentDrawdownAbis = stats.avgBuyIn > 0 ? currentDrawdown / stats.avgBuyIn : 0;
    const maxDrawdownAbis = stats.avgBuyIn > 0 ? maxDrawdown / stats.avgBuyIn : 0;
    const mttsPerHour =
      stats.totalHoursPlayed > 0 ? stats.totalTournaments / stats.totalHoursPlayed : 0;

    return {
      peak: peakCents / 100,
      currentDrawdown,
      currentDrawdownAbis,
      maxDrawdown,
      maxDrawdownAbis,
      worstSession,
      totalCashes,
      mttsPerHour,
    };
  }, [
    filtered,
    stats.avgBuyIn,
    stats.totalTournaments,
    stats.maxDrawdown,
    stats.worstLoss,
    stats.totalHoursPlayed,
  ]);

  // 8 Telemetry KPI Cards
  const statCards = useMemo(() => {
    const streakStr =
      stats.currentStreak > 0
        ? `+${stats.currentStreak}`
        : stats.currentStreak < 0
          ? `${stats.currentStreak}`
          : '0';

    const drawdownStatusStr =
      deepMetrics.currentDrawdown > 0
        ? `${t.analytics.currentDd}: -${formatCurrency(deepMetrics.currentDrawdown, currency)} (${deepMetrics.currentDrawdownAbis.toFixed(0)}x)`
        : t.analytics.nowAtPeak;

    const drawdownValue =
      deepMetrics.maxDrawdown > 0
        ? `-${formatCurrency(deepMetrics.maxDrawdown, currency)} (${deepMetrics.maxDrawdownAbis.toFixed(0)}x ABI · ${drawdownStatusStr})`
        : t.analytics.atPeak;

    const bestWinStr =
      stats.biggestWin > 0 ? formatCurrency(stats.biggestWin, currency, true) : '—';

    return [
      {
        key: 'profit',
        label: t.analytics.totalProfit,
        value: `${formatCurrency(stats.totalProfit, currency, true)} (${stats.winRate.toFixed(0)}% ${t.analytics.winShort})`,
        tooltip: t.tooltips.totalProfit,
        icon: <DollarSign size={18} />,
        color: stats.totalProfit > 0 ? 'green' : stats.totalProfit < 0 ? 'red' : 'blue',
      },
      {
        key: 'roi',
        label: t.analytics.roi,
        value: formatPercent(stats.roi),
        tooltip: t.tooltips.roi,
        icon: <TrendingUp size={18} />,
        color: stats.roi >= 0 ? 'blue' : 'red',
      },
      {
        key: 'itm',
        label: t.analytics.itm,
        value: `${stats.itm.toFixed(1)}% (${deepMetrics.totalCashes}/${stats.totalTournaments})`,
        tooltip: t.tooltips.itm,
        icon: <Target size={18} />,
        color: 'purple',
      },
      {
        key: 'volume',
        label: t.analytics.volume,
        value: `${formatNumber(stats.totalTournaments, 0, locale)} MTT (${formatNumber(stats.totalSessions, 0, locale)})`,
        tooltip: t.tooltips.volume,
        icon: <BarChart3 size={18} />,
        color: 'gold',
      },
      {
        key: 'abi',
        label: t.analytics.avgBuyIn,
        value: formatCurrency(stats.avgBuyIn, currency),
        tooltip: t.tooltips.avgBuyIn,
        icon: <CreditCard size={18} />,
        color: 'blue',
      },
      {
        key: 'hourly',
        label: t.analytics.hourlyRate,
        value: `${formatCurrency(stats.hourlyRate, currency, true)}/h (${deepMetrics.mttsPerHour.toFixed(1)} MTT/h)`,
        tooltip: t.tooltips.hourlyRate,
        icon: <Clock size={18} />,
        color: stats.hourlyRate > 0 ? 'green' : stats.hourlyRate < 0 ? 'red' : 'blue',
      },
      {
        key: 'drawdown',
        label: `${t.analytics.maxDrawdown} / DD`,
        value: drawdownValue,
        tooltip: `${t.tooltips.variance} (ATH: ${formatCurrency(deepMetrics.peak, currency, true)})`,
        icon: <ShieldAlert size={18} />,
        color: deepMetrics.maxDrawdown > 0 ? 'red' : 'green',
      },
      {
        key: 'extremes',
        label: `${t.analytics.biggestWin} / ${t.analytics.currentStreak}`,
        value: `${bestWinStr} · ${streakStr}`,
        tooltip: `${t.analytics.worstSession}: ${formatCurrency(deepMetrics.worstSession, currency, true)}`,
        icon: <Flame size={18} />,
        color: stats.biggestWin > 0 ? 'gold' : stats.currentStreak < 0 ? 'red' : 'blue',
      },
    ];
  }, [stats, t, currency, locale, deepMetrics]);

  // --- 1A: Cumulative Net Profit Over Time (Downsampled for >365 active days) ---
  const cumulativeChart = useMemo(() => {
    const sorted = sortSessionsAsc(filtered);
    let runningProfit = 0;

    const profitByDay = new Map<string, number>();
    sorted.forEach((s) => {
      const key = isoToDateInput(s.date);
      profitByDay.set(key, (profitByDay.get(key) || 0) + getSessionProfit(s));
    });

    const sortedDays = Array.from(profitByDay.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const includeYear =
      sortedDays.length > 1 &&
      sortedDays[0][0].slice(0, 4) !== sortedDays[sortedDays.length - 1][0].slice(0, 4);

    const dailyPoints: { dateStr: string; profit: number }[] = [];
    for (let i = 0; i < sortedDays.length; i++) {
      const [dateStr, dailyProfit] = sortedDays[i];
      runningProfit = Math.round((runningProfit + dailyProfit) * 100) / 100;
      dailyPoints.push({ dateStr, profit: runningProfit });
    }

    let sampledPoints = dailyPoints;
    if (dailyPoints.length > 365) {
      const bucketCount = 180;
      const innerLen = dailyPoints.length - 2;
      const bucketSize = innerLen / bucketCount;
      const sampled: typeof dailyPoints = [dailyPoints[0]];

      for (let b = 0; b < bucketCount; b++) {
        const bStart = 1 + Math.floor(b * bucketSize);
        const bEnd = Math.min(dailyPoints.length - 2, Math.floor((b + 1) * bucketSize));
        if (bStart > bEnd) continue;

        let minIdx = bStart;
        let maxIdx = bStart;
        let minVal = dailyPoints[bStart].profit;
        let maxVal = minVal;

        for (let i = bStart + 1; i <= bEnd; i++) {
          const v = dailyPoints[i].profit;
          if (v < minVal) {
            minVal = v;
            minIdx = i;
          }
          if (v > maxVal) {
            maxVal = v;
            maxIdx = i;
          }
        }

        if (minIdx === maxIdx) {
          sampled.push(dailyPoints[minIdx]);
        } else if (minIdx < maxIdx) {
          sampled.push(dailyPoints[minIdx], dailyPoints[maxIdx]);
        } else {
          sampled.push(dailyPoints[maxIdx], dailyPoints[minIdx]);
        }
      }

      sampled.push(dailyPoints[dailyPoints.length - 1]);
      sampledPoints = sampled;
    }

    const labels: string[] = [t.analytics.startLabel];
    const data: number[] = [0];
    for (let i = 0; i < sampledPoints.length; i++) {
      labels.push(formatChartDayLabel(sampledPoints[i].dateStr, includeYear, locale));
      data.push(sampledPoints[i].profit);
    }

    const isPositive = runningProfit >= 0;
    const color = isPositive ? '#00e599' : '#ff3b5c';
    const rgbColor = isPositive ? '0,229,153' : '255,59,92';

    return {
      labels,
      datasets: [
        {
          data,
          fill: true,
          borderColor: color,
          backgroundColor: (ctx: ScriptableContext<'line'>) => {
            const chart = ctx.chart;
            const { ctx: c, chartArea } = chart;
            if (!chartArea) return `rgba(${rgbColor},0.1)`;
            const gradient = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, `rgba(${rgbColor},0.25)`);
            gradient.addColorStop(1, `rgba(${rgbColor},0)`);
            return gradient;
          },
          cubicInterpolationMode: 'monotone' as const,
          pointRadius: labels.length <= 24 ? 3 : 0,
          pointHoverRadius: 5,
          borderWidth: 2,
          pointBackgroundColor: color,
          pointHoverBackgroundColor: color,
          pointHoverBorderColor: '#fff',
          pointHoverBorderWidth: 2,
        },
      ],
    };
  }, [filtered, t.analytics.startLabel, locale]);

  // --- 1B: Playable Bankroll Over Time ---
  const bankrollChart = useMemo(() => {
    const curve = buildPlayableBankrollCurve(accounts, transactions, filter, locale);

    return {
      labels: curve.labels,
      datasets: [
        {
          data: curve.values,
          fill: true,
          borderColor: '#00d2ff',
          backgroundColor: (ctx: ScriptableContext<'line'>) => {
            const chart = ctx.chart;
            const { ctx: c, chartArea } = chart;
            if (!chartArea) return 'rgba(0,210,255,0.1)';
            const gradient = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, 'rgba(0,210,255,0.25)');
            gradient.addColorStop(1, 'rgba(0,210,255,0)');
            return gradient;
          },
          cubicInterpolationMode: 'monotone' as const,
          pointRadius: curve.labels.length <= 24 ? 3 : 0,
          pointHoverRadius: 5,
          borderWidth: 2,
          pointBackgroundColor: '#00d2ff',
          pointHoverBackgroundColor: '#00d2ff',
          pointHoverBorderColor: '#fff',
          pointHoverBorderWidth: 2,
        },
      ],
    };
  }, [transactions, filter, accounts, locale]);

  // --- 2A: Rolling Cumulative ROI % & Session ABI Over Time (Downsampled for >150 sessions) ---
  const rollingRoiAbiChart = useMemo(() => {
    const sorted = sortSessionsAsc(filtered);
    let cumProfit = 0;
    let cumBuyIns = 0;

    const includeYear =
      sorted.length > 1 &&
      isoToDateInput(sorted[0].date).slice(0, 4) !==
      isoToDateInput(sorted[sorted.length - 1].date).slice(0, 4);

    const allPoints: { label: string; roi: number; abi: number }[] = [];
    for (let idx = 0; idx < sorted.length; idx++) {
      const s = sorted[idx];
      cumProfit += getSessionProfit(s);
      cumBuyIns += s.totalBuyIns;
      const roi = cumBuyIns > 0 ? Math.round((cumProfit / cumBuyIns) * 100 * 10) / 10 : 0;
      const abi = Math.round(getSessionBuyIn(s) * 100) / 100;
      const dateStr = isoToDateInput(s.date);
      allPoints.push({
        label: `#${idx + 1} (${formatChartDayLabel(dateStr, includeYear, locale)})`,
        roi,
        abi,
      });
    }

    let points = allPoints;
    if (allPoints.length > 150) {
      const targetCount = 120;
      const step = (allPoints.length - 1) / (targetCount - 1);
      const sampled: typeof allPoints = [];
      for (let i = 0; i < targetCount; i++) {
        sampled.push(allPoints[Math.round(i * step)]);
      }
      points = sampled;
    }

    const labels = points.map((p) => p.label);
    const rollingRois = points.map((p) => p.roi);
    const sessionAbis = points.map((p) => p.abi);

    return {
      labels,
      datasets: [
        {
          label: t.analytics.rollingRoiLabel,
          data: rollingRois,
          yAxisID: 'yRoi',
          borderColor: '#00e599',
          backgroundColor: 'rgba(0, 229, 153, 0.14)',
          fill: true,
          cubicInterpolationMode: 'monotone' as const,
          pointRadius: labels.length <= 24 ? 3 : 0,
          pointHoverRadius: 5,
          borderWidth: 2,
        },
        {
          label: `${t.analytics.sessionAbiLabel} (${sym})`,
          data: sessionAbis,
          yAxisID: 'yAbi',
          borderColor: '#9d5cff',
          backgroundColor: 'rgba(157, 92, 255, 0.12)',
          borderDash: [5, 4],
          fill: false,
          cubicInterpolationMode: 'monotone' as const,
          pointRadius: labels.length <= 24 ? 3 : 0,
          pointHoverRadius: 5,
          borderWidth: 2,
        },
      ],
    };
  }, [filtered, t.analytics.rollingRoiLabel, t.analytics.sessionAbiLabel, sym, locale]);

  // --- 2B: Real Net Profit by Poker Room ---
  const roomProfitData = useMemo(() => {
    const filteredSessionIds = new Set(filtered.map((s) => s.id));
    const accountById = new Map(accounts.map((a) => [a.id, a]));

    const profitByRoom = new Map<string, { label: string; profit: number; syncedCount: number }>();
    const sessionsCoveredByLedger = new Set<string>();

    transactions.forEach((tx) => {
      if (tx.type !== 'session_result' || !tx.sessionId) return;
      if (!filteredSessionIds.has(tx.sessionId)) return;
      const acc = accountById.get(tx.accountId);
      if (!acc || acc.category !== 'poker_room') return;

      sessionsCoveredByLedger.add(tx.sessionId);

      const isNamedOther =
        acc.platform === 'other' &&
        acc.name.trim().toLowerCase() !== getPlatformLabel('other', locale).toLowerCase();
      const key = isNamedOther ? `other:${acc.name.trim().toLowerCase()}` : acc.platform;
      const label = isNamedOther ? acc.name.trim() : getPlatformLabel(acc.platform, locale);

      const entry = profitByRoom.get(key) || { label, profit: 0, syncedCount: 0 };
      entry.profit = Math.round((entry.profit + tx.amount) * 100) / 100;
      entry.syncedCount += 1;
      profitByRoom.set(key, entry);
    });

    filtered.forEach((s) => {
      if (sessionsCoveredByLedger.has(s.id)) return;
      if (s.platforms.length === 1) {
        const plat = s.platforms[0];
        const label = getPlatformLabel(plat, locale);
        const entry = profitByRoom.get(plat) || { label, profit: 0, syncedCount: 0 };
        entry.profit = Math.round((entry.profit + getSessionProfit(s)) * 100) / 100;
        entry.syncedCount += 1;
        profitByRoom.set(plat, entry);
      }
    });

    const sortedRooms = Array.from(profitByRoom.values()).sort((a, b) => b.profit - a.profit);

    return {
      labels: sortedRooms.map((r) => r.label),
      profits: sortedRooms.map((r) => r.profit),
      counts: sortedRooms.map((r) => r.syncedCount),
      datasets: [
        {
          label: t.analytics.roomNetProfitLabel,
          data: sortedRooms.map((r) => r.profit),
          backgroundColor: sortedRooms.map((r) =>
            r.profit >= 0 ? 'rgba(0, 229, 153, 0.65)' : 'rgba(255, 59, 92, 0.65)',
          ),
          borderColor: sortedRooms.map((r) => (r.profit >= 0 ? '#00e599' : '#ff3b5c')),
          borderWidth: 1,
          borderRadius: 5,
        },
      ],
    };
  }, [filtered, accounts, transactions, t.analytics.roomNetProfitLabel, locale]);

  // --- 3A: ROI % & Efficiency by Grind Intensity (MTT/h) ---
  const grindIntensityChart = useMemo(() => {
    const b1 = t.analytics.intensityFocused;
    const b2 = t.analytics.intensityStandard;
    const b3 = t.analytics.intensityMass;

    const buckets: Record<
      string,
      { profit: number; cost: number; sessions: number; mtts: number }
    > = {
      [b1]: { profit: 0, cost: 0, sessions: 0, mtts: 0 },
      [b2]: { profit: 0, cost: 0, sessions: 0, mtts: 0 },
      [b3]: { profit: 0, cost: 0, sessions: 0, mtts: 0 },
    };

    filtered.forEach((s) => {
      const hrs = s.duration > 0 ? s.duration / 60 : 1;
      const speed = s.eventCount / hrs;
      const key = speed < 5 ? b1 : speed <= 8 ? b2 : b3;
      buckets[key].profit += getSessionProfit(s);
      buckets[key].cost += s.totalBuyIns;
      buckets[key].sessions += 1;
      buckets[key].mtts += s.eventCount;
    });

    const labels = [b1, b2, b3];
    const rois = labels.map((l) =>
      buckets[l].cost > 0 ? Math.round((buckets[l].profit / buckets[l].cost) * 100 * 10) / 10 : 0,
    );

    return {
      labels,
      rois,
      sessions: labels.map((l) => buckets[l].sessions),
      mtts: labels.map((l) => buckets[l].mtts),
      datasets: [
        {
          label: 'ROI %',
          data: rois,
          backgroundColor: rois.map((r) =>
            r >= 0 ? 'rgba(0, 210, 255, 0.6)' : 'rgba(255, 59, 92, 0.6)',
          ),
          borderColor: rois.map((r) => (r >= 0 ? '#00d2ff' : '#ff3b5c')),
          borderWidth: 1,
          borderRadius: 5,
        },
      ],
    };
  }, [
    filtered,
    t.analytics.intensityFocused,
    t.analytics.intensityStandard,
    t.analytics.intensityMass,
  ]);

  // --- 3B: Session Volume by Platform ---
  const platformChart = useMemo(() => {
    const byPlatform: Record<string, number> = {};
    filtered.forEach((s) => {
      s.platforms.forEach((p) => {
        byPlatform[p] = (byPlatform[p] || 0) + 1;
      });
    });
    const labels = Object.keys(byPlatform).map((k) => getPlatformLabel(k as Platform, locale));
    return {
      labels,
      datasets: [
        {
          data: Object.values(byPlatform),
          backgroundColor: [
            '#00d2ff',
            '#9d5cff',
            '#ffb800',
            '#00e599',
            '#ff3b5c',
            '#ec4899',
            '#6366f1',
            '#14b8a6',
            '#f97316',
            '#84cc16',
          ],
          borderWidth: 0,
          hoverOffset: 8,
        },
      ],
    };
  }, [filtered, locale]);

  // --- 4A: Session Results Distribution (Dynamic ABI Multiples) ---
  const resultsDistribution = useMemo(() => {
    const abiUnit = stats.avgBuyIn > 0 ? stats.avgBuyIn : 10;
    const labels = ['<-20x ABI', '-20..-10x', '-10..0x', '0..+10x', '+10..+30x', '>+30x ABI'];
    const counts = [0, 0, 0, 0, 0, 0];

    filtered.forEach((s) => {
      const mult = getSessionProfit(s) / abiUnit;
      if (mult < -20) counts[0]++;
      else if (mult < -10) counts[1]++;
      else if (mult < 0) counts[2]++;
      else if (mult <= 10) counts[3]++;
      else if (mult <= 30) counts[4]++;
      else counts[5]++;
    });

    return {
      labels,
      abiUnit,
      datasets: [
        {
          label: t.profile.sessions,
          data: counts,
          backgroundColor: [
            'rgba(255,59,92,0.82)',
            'rgba(255,59,92,0.55)',
            'rgba(255,59,92,0.3)',
            'rgba(0,229,153,0.32)',
            'rgba(0,229,153,0.62)',
            'rgba(0,229,153,0.92)',
          ],
          borderWidth: 0,
          borderRadius: 4,
        },
      ],
    };
  }, [filtered, stats.avgBuyIn, t.profile.sessions]);

  // --- 4B: Net Profit by Day of Week (Timezone-safe via isoToDateInput) ---
  const profitByDayOfWeek = useMemo(() => {
    const days = t.analytics.daysShort;
    const buckets = [0, 0, 0, 0, 0, 0, 0];

    filtered.forEach((s) => {
      const dayStr = isoToDateInput(s.date);
      const parsed = new Date(`${dayStr}T12:00:00Z`);
      const dayIndex = Number.isNaN(parsed.getTime()) ? 0 : parsed.getUTCDay();
      buckets[dayIndex] = Math.round((buckets[dayIndex] + getSessionProfit(s)) * 100) / 100;
    });

    return {
      labels: days,
      datasets: [
        {
          label: t.sessions.profit,
          data: buckets,
          backgroundColor: buckets.map((b) =>
            b >= 0 ? 'rgba(0,229,153,0.6)' : 'rgba(255,59,92,0.6)',
          ),
          borderColor: buckets.map((b) => (b >= 0 ? '#00e599' : '#ff3b5c')),
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    };
  }, [filtered, t.analytics.daysShort, t.sessions.profit]);

  // --- Monthly Performance Breakdown ---
  const allMonthlyPerformance = useMemo(() => {
    const byMonth = new Map<
      string,
      { sessions: number; mtts: number; buyIns: number; profit: number; wins: number }
    >();
    filtered.forEach((s) => {
      const key = isoToDateInput(s.date).substring(0, 7);
      const entry = byMonth.get(key) || { sessions: 0, mtts: 0, buyIns: 0, profit: 0, wins: 0 };
      entry.sessions++;
      entry.mtts += s.eventCount || 1;
      entry.buyIns += s.totalBuyIns;
      entry.profit += getSessionProfit(s);
      if (isSessionProfitable(s)) entry.wins++;
      byMonth.set(key, entry);
    });

    return Array.from(byMonth.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([month, data]) => ({
        month,
        label: new Date(`${month}-15T12:00:00Z`).toLocaleDateString(
          locale === 'it' ? 'it-IT' : 'en-US',
          { month: 'short', year: 'numeric' },
        ),
        ...data,
        roi: data.buyIns > 0 ? (data.profit / data.buyIns) * 100 : 0,
        winRate: data.sessions > 0 ? (data.wins / data.sessions) * 100 : 0,
      }));
  }, [filtered, locale]);

  const monthlyPerformance = useMemo(
    () => (showAllMonths ? allMonthlyPerformance : allMonthlyPerformance.slice(0, 12)),
    [allMonthlyPerformance, showAllMonths],
  );

  const roomProfitChartData = useMemo(
    () => ({ labels: roomProfitData.labels, datasets: roomProfitData.datasets }),
    [roomProfitData.labels, roomProfitData.datasets],
  );

  const grindIntensityChartData = useMemo(
    () => ({ labels: grindIntensityChart.labels, datasets: grindIntensityChart.datasets }),
    [grindIntensityChart.labels, grindIntensityChart.datasets],
  );

  // Memoized Chart Options
  const currencyLineOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0c111e',
          titleColor: '#f0f6fc',
          bodyColor: '#8b9bb4',
          padding: 12,
          displayColors: false,
          callbacks: {
            label: (ctx: TooltipItem<'line'> | TooltipItem<'bar'>) =>
              formatCurrency(Number(ctx.raw || 0), currency, true),
          },
        },
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', maxTicksLimit: 7, maxRotation: 30, autoSkip: true },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: {
            color: '#64748b',
            callback: (v: string | number) => {
              const num = Number(v || 0);
              return formatCurrency(num, currency, false, {
                showDecimals: Number.isInteger(num) ? false : undefined,
              });
            },
          },
        },
      },
    }),
    [currency],
  );

  const bankrollLineOptions = useMemo(
    () => ({
      ...currencyLineOptions,
      plugins: {
        ...currencyLineOptions.plugins,
        tooltip: {
          ...currencyLineOptions.plugins.tooltip,
          callbacks: {
            label: (ctx: TooltipItem<'line'>) =>
              formatCurrency(Number(ctx.raw || 0), currency, false),
          },
        },
      },
    }),
    [currencyLineOptions, currency],
  );

  const dualRoiAbiOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index' as const, intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'top' as const,
          labels: { color: '#94a3b8', usePointStyle: true, boxWidth: 8, font: { size: 11 } },
        },
        tooltip: {
          backgroundColor: '#0c111e',
          titleColor: '#f0f6fc',
          bodyColor: '#cbd5e1',
          padding: 12,
          callbacks: {
            label: (ctx: TooltipItem<'line'>) => {
              if (ctx.dataset.yAxisID === 'yRoi') {
                return `${t.analytics.rollingRoiLabel}: ${formatPercent(Number(ctx.raw || 0), 1)}`;
              }
              return `${t.analytics.sessionAbiLabel}: ${formatCurrency(Number(ctx.raw || 0), currency)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', maxTicksLimit: 7, maxRotation: 30, autoSkip: true },
        },
        yRoi: {
          type: 'linear' as const,
          position: 'left' as const,
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#00e599', callback: (v: string | number) => `${v}%` },
        },
        yAbi: {
          type: 'linear' as const,
          position: 'right' as const,
          grid: { drawOnChartArea: false },
          ticks: {
            color: '#9d5cff',
            callback: (v: string | number) => {
              const num = Number(v || 0);
              return formatCurrency(num, currency, false, {
                showDecimals: Number.isInteger(num) ? false : undefined,
              });
            },
          },
        },
      },
    }),
    [t.analytics.rollingRoiLabel, t.analytics.sessionAbiLabel, currency],
  );

  const percentBarOptions = useMemo(
    () => ({
      ...currencyLineOptions,
      plugins: {
        ...currencyLineOptions.plugins,
        tooltip: {
          ...currencyLineOptions.plugins.tooltip,
          callbacks: {
            label: (ctx: TooltipItem<'bar'>) => `ROI: ${formatPercent(Number(ctx.raw || 0), 1)}`,
          },
        },
      },
      scales: {
        ...currencyLineOptions.scales,
        y: {
          ...currencyLineOptions.scales.y,
          ticks: { color: '#64748b', callback: (v: string | number) => `${v}%` },
        },
      },
    }),
    [currencyLineOptions],
  );

  const histOptions = useMemo(
    () => ({
      ...currencyLineOptions,
      plugins: {
        ...currencyLineOptions.plugins,
        tooltip: {
          ...currencyLineOptions.plugins.tooltip,
          callbacks: {
            label: (ctx: TooltipItem<'bar'>) =>
              `${ctx.raw} ${t.profile.sessions} (1x ABI ≈ ${formatCurrency(resultsDistribution.abiUnit, currency)})`,
          },
        },
      },
      scales: {
        ...currencyLineOptions.scales,
        y: {
          ...currencyLineOptions.scales.y,
          ticks: { color: '#64748b', precision: 0, callback: (v: string | number) => v },
        },
      },
    }),
    [currencyLineOptions, t.profile.sessions, resultsDistribution.abiUnit, currency],
  );

  const platformDoughnutOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '60%',
      plugins: {
        legend: {
          display: true,
          position: 'bottom' as const,
          labels: { color: '#94a3b8', padding: 14, usePointStyle: true, font: { size: 12 } },
        },
        tooltip: {
          backgroundColor: '#0c111e',
          titleColor: '#f0f6fc',
          bodyColor: '#cbd5e1',
          padding: 12,
          callbacks: {
            label: (ctx: TooltipItem<'doughnut'>) =>
              `${ctx.label}: ${ctx.raw} ${t.profile.sessions.toLowerCase()}`,
          },
        },
      },
    }),
    [t.profile.sessions],
  );

  if (filtered.length === 0) {
    return (
      <div className="page-container">
        <div className="page-header">
          <h1 className="page-title">{t.analytics.title}</h1>
          <div className={styles.timeFilters}>
            {timeFilters.map((tf) => (
              <button
                key={tf.id}
                type="button"
                className={`${styles.filterBtn} ${filter === tf.id ? styles.activeFilter : ''}`}
                onClick={() => setFilter(tf.id)}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>
        <div
          style={{
            textAlign: 'center',
            padding: 'var(--space-20)',
            color: 'var(--text-muted)',
            background: 'var(--bg-glass)',
            border: '1px solid var(--border-primary)',
            borderRadius: 'var(--radius-lg)',
          }}
        >
          <BarChart3
            size={56}
            style={{ margin: '0 auto var(--space-4)', color: 'var(--accent-blue)' }}
          />
          <h2
            style={{
              color: 'var(--text-primary)',
              marginBottom: 'var(--space-2)',
              fontFamily: 'var(--font-display)',
            }}
          >
            {sessions.length === 0
              ? t.analytics.noData
              : formatMessage('analytics.noSessionsInWindow', { window: t.time[filter] })}
          </h2>
          <p style={{ marginBottom: '16px' }}>
            {sessions.length === 0
              ? t.analytics.playMore
              : formatMessage('analytics.windowHasTotalSessions', { total: sessions.length })}
          </p>
          {sessions.length === 0 ? (
            <Link href="/sessions?new=1" className={styles.emptyCtaBtn}>
              <Plus size={16} />
              {t.sessions.addSession}
            </Link>
          ) : filter !== 'all' ? (
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={styles.emptyCtaBtn}
            >
              {formatMessage('analytics.showAllTime', { total: sessions.length })}
            </button>
          ) : null}
        </div>
        {bankrollChart.datasets[0].data.length > 0 && (
          <div className={styles.chartCard} style={{ marginTop: 'var(--space-4)' }}>
            <h2 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
              {t.analytics.bankrollOverTime}
              <UITooltip content={t.tooltips.bankrollHistory} position="left" />
            </h2>
            <div className={styles.chartWrap}>
              <Line data={bankrollChart} options={bankrollLineOptions} />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">{t.analytics.title}</h1>
        <div className={styles.timeFilters}>
          {timeFilters.map((tf) => (
            <button
              key={tf.id}
              type="button"
              className={`${styles.filterBtn} ${filter === tf.id ? styles.activeFilter : ''}`}
              onClick={() => setFilter(tf.id)}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Telemetry KPI Grid */}
      <div className={styles.statsGrid}>
        {statCards.map((card, i) => (
          <div
            key={card.key}
            className={`${styles.miniStat} ${styles[`c${card.color}`]}`}
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div className={styles.miniIcon}>{card.icon}</div>
            <span className={styles.miniLabel} style={{ display: 'flex', alignItems: 'center' }}>
              {card.label}
              <UITooltip content={card.tooltip} />
            </span>
            <span className={styles.miniValue}>{card.value}</span>
          </div>
        ))}
      </div>

      {/* Row 1: Cumulative Net Profit + Playable Bankroll Over Time */}
      <div className={styles.chartsGrid}>
        <div className={styles.chartCard} style={{ animationDelay: '80ms' }}>
          <h2 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.cumulativeProfit}
            <UITooltip content={t.tooltips.cumulativeProfit} position="right" />
          </h2>
          <div className={styles.chartWrap}>
            <Line data={cumulativeChart} options={currencyLineOptions} />
          </div>
        </div>

        <div className={styles.chartCard} style={{ animationDelay: '120ms' }}>
          <h2 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.bankrollOverTime}
            <UITooltip content={t.tooltips.bankrollHistory} position="left" />
          </h2>
          <div className={styles.chartWrap}>
            {bankrollChart.datasets[0].data.length > 0 ? (
              <Line data={bankrollChart} options={bankrollLineOptions} />
            ) : (
              <div className={styles.emptyChartState}>
                {accounts.some((a) => a.category === 'poker_room')
                  ? t.bankroll.emptyHistoryChart
                  : t.analytics.noRoomsChart}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Rolling ROI % & ABI Trend + Real Net Profit by Poker Room */}
      <div className={styles.chartsGrid}>
        <div className={styles.chartCard} style={{ animationDelay: '160ms' }}>
          <h3 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.rollingRoiAbi}
            <UITooltip content={t.tooltips.rollingRoi} position="right" />
          </h3>
          <div className={styles.chartWrap}>
            <Line data={rollingRoiAbiChart} options={dualRoiAbiOptions} />
          </div>
        </div>

        <div className={styles.chartCard} style={{ animationDelay: '200ms' }}>
          <h3 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.roomProfitLedger}
            <UITooltip content={t.tooltips.roomProfit} position="left" />
          </h3>
          <div className={styles.chartWrap}>
            {roomProfitData.labels.length > 0 ? (
              <Bar
                data={roomProfitChartData}
                options={currencyLineOptions}
              />
            ) : (
              <div className={styles.emptyChartState}>{t.analytics.noRoomProfitChart}</div>
            )}
          </div>
          {roomProfitData.labels.length > 0 && (
            <div className={styles.bucketCounts}>
              {roomProfitData.labels.map((label, i) => (
                <span key={label} className={styles.bucketCount}>
                  {label}: {formatCurrency(roomProfitData.profits[i], currency, true)} (
                  {roomProfitData.counts[i]})
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 3: ROI % by Grind Intensity (MTT/h) + Volume Breakdown by Room */}
      <div className={styles.chartsGrid}>
        <div className={styles.chartCard} style={{ animationDelay: '240ms' }}>
          <h3 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.grindIntensityRoi}
            <UITooltip content={t.tooltips.grindIntensity} position="right" />
          </h3>
          <div className={styles.chartWrap}>
            <Bar
              data={grindIntensityChartData}
              options={percentBarOptions}
            />
          </div>
          <div className={styles.bucketCounts}>
            {grindIntensityChart.labels.map((label, i) => (
              <span key={label} className={styles.bucketCount}>
                {label}: {grindIntensityChart.mtts[i]} MTT ({grindIntensityChart.sessions[i]})
              </span>
            ))}
          </div>
        </div>

        <div className={styles.chartCard} style={{ animationDelay: '280ms' }}>
          <h3 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.platformBreakdown}
            <UITooltip content={t.tooltips.platforms} position="left" />
          </h3>
          <div className={styles.chartWrapSmall}>
            {platformChart.labels.length > 0 ? (
              <Doughnut data={platformChart} options={platformDoughnutOptions} />
            ) : (
              <div className={styles.emptyChartState}>{t.analytics.noRoomsChart}</div>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Dynamic ABI-Multiple Results Histogram + Net Profit by Day of Week */}
      <div className={styles.chartsGrid}>
        <div className={styles.chartCard} style={{ animationDelay: '320ms' }}>
          <h3 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.resultsDistribution}
            <UITooltip content={t.tooltips.abiDistribution} position="right" />
          </h3>
          <div className={styles.chartWrap}>
            <Bar data={resultsDistribution} options={histOptions} />
          </div>
        </div>

        <div className={styles.chartCard} style={{ animationDelay: '360ms' }}>
          <h3 className={styles.chartTitle} style={{ display: 'flex', alignItems: 'center' }}>
            {t.analytics.performanceByDay}
          </h3>
          <div className={styles.chartWrap}>
            <Bar data={profitByDayOfWeek} options={currencyLineOptions} />
          </div>
        </div>
      </div>

      {/* Monthly Performance Table */}
      <div className={styles.monthlySection}>
        <h3 className="section-title">{t.analytics.monthlyPerformance}</h3>
        <div className={styles.monthlyTable}>
          <div className={styles.monthlyHeader}>
            <span>{t.analytics.month}</span>
            <span>{t.analytics.volume}</span>
            <span>{t.sessions.profit} / ROI</span>
            <span className={styles.monthWinRate}>{t.analytics.winRate}</span>
          </div>
          {monthlyPerformance.map((month, i) => (
            <div
              key={month.month}
              className={styles.monthlyRow}
              style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}
            >
              <span className={styles.monthLabel} style={{ textTransform: 'capitalize' }}>
                {month.label}
              </span>
              <span className={styles.monthSessions}>
                {month.mtts} MTT ({month.sessions})
              </span>
              <span className={`${styles.monthProfit} ${getProfitClass(month.profit)}`}>
                {formatCurrency(month.profit, currency, true)}{' '}
                <small style={{ fontWeight: 500, opacity: 0.8 }}>
                  ({formatPercent(month.roi, 1)})
                </small>
              </span>
              <div className={styles.monthWinRate}>
                <div className={styles.winRateBar}>
                  <div className={styles.winRateFill} style={{ width: `${month.winRate}%` }} />
                </div>
                <span>{month.winRate.toFixed(0)}%</span>
              </div>
            </div>
          ))}
        </div>
        {!showAllMonths && allMonthlyPerformance.length > 12 && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '12px' }}>
            <button
              type="button"
              className={styles.filterBtn}
              onClick={() => setShowAllMonths(true)}
            >
              {formatMessage('analytics.showAllMonths', {
                count: allMonthlyPerformance.length,
              })}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
