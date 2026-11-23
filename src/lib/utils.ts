// ============================================================
// GrindHub — Utility Functions & Poker Math
// ============================================================

import { format, formatDistanceToNow, parseISO, isValid, subDays } from 'date-fns';
import { it, enUS } from 'date-fns/locale';
import type {
  Session,
  Currency,
  GameType,
  Platform,
  TimeFilter,
  Locale,
  BankrollHealthStatus,
  BankrollAccount,
  BankrollTransaction,
} from '@/types';

// ---------------------------------------------------------------------------
// ID Generation
// ---------------------------------------------------------------------------

/**
 * Generates a globally unique identifier string (UUID v4).
 * Uses `crypto.randomUUID()` when available, falling back to a
 * Math.random()-based polyfill for older browsers.
 */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ---------------------------------------------------------------------------
// Currency Formatting
// ---------------------------------------------------------------------------

/** Maps each supported currency to its display symbol. */
const currencySymbols: Record<Currency, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export interface FormatCurrencyOptions {
  /** Optional UI locale (`'en'` or `'it'`). Defaults to `'en'`. */
  locale?: Locale;
  /**
   * Controls decimal display:
   * - `true`: always show 2 decimals
   * - `false`: always round to whole units
   * - `undefined` (default): show 2 decimals below 1,000, and for ≥ 1,000 show 2 decimals
   *   only when fractional cents are non-zero (preventing Quick Sync / account rounding drift).
   */
  showDecimals?: boolean;
}

/**
 * Formats a numeric amount as a human-readable currency string.
 * Guards against non-finite inputs, rounds to cents before sign/threshold checks
 * (avoiding `"-€0.00"` and `"€1000.00"`), and preserves cents on non-whole large balances.
 */
export function formatCurrency(
  amount: number,
  currency: Currency = 'EUR',
  showSign = false,
  options?: FormatCurrencyOptions,
): string {
  const symbol = currencySymbols[currency] ?? '€';
  if (!Number.isFinite(amount)) {
    return `${symbol}0.00`;
  }

  const roundedCents = Math.round(amount * 100);
  const normalized = roundedCents === 0 ? 0 : roundedCents / 100;
  const absAmount = Math.abs(normalized);
  const hasFraction = Math.abs(roundedCents) % 100 !== 0;

  let fractionDigits: number;
  if (options?.showDecimals === true) {
    fractionDigits = 2;
  } else if (options?.showDecimals === false) {
    fractionDigits = 0;
  } else if (absAmount >= 1000) {
    fractionDigits = hasFraction ? 2 : 0;
  } else {
    fractionDigits = 2;
  }

  const numberLocale = options?.locale === 'it' ? 'it-IT' : 'en-US';
  const formatted = absAmount.toLocaleString(numberLocale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

  const sign = normalized > 0 ? (showSign ? '+' : '') : normalized < 0 ? '-' : '';
  return `${sign}${symbol}${formatted}`;
}

// ---------------------------------------------------------------------------
// Number Formatting
// ---------------------------------------------------------------------------

/**
 * Formats a number as a percentage string with a leading sign.
 */
export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return `${(0).toFixed(decimals)}%`;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  const normalized = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return `${normalized > 0 ? '+' : ''}${normalized.toFixed(decimals)}%`;
}

/**
 * Formats a number with locale-aware thousand separators.
 */
export function formatNumber(value: number, decimals = 0, locale: Locale = 'en'): string {
  const safe = Number.isFinite(value) ? value : 0;
  const numberLocale = locale === 'it' ? 'it-IT' : 'en-US';
  return safe.toLocaleString(numberLocale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// ---------------------------------------------------------------------------
// Date Formatting & Timezone-Safe Normalization
// ---------------------------------------------------------------------------

/**
 * Converts a `'yyyy-MM-dd'` date input string to a noon-UTC ISO timestamp
 * (`YYYY-MM-DDT12:00:00.000Z`) so local-date rendering stays stable across timezones.
 */
export function dateInputToIso(yyyyMmDd: string): string {
  if (!yyyyMmDd) return new Date().toISOString();
  const clean = yyyyMmDd.split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return `${clean}T12:00:00.000Z`;
  }
  const parsed = new Date(yyyyMmDd);
  return isValid(parsed) ? parsed.toISOString() : new Date().toISOString();
}

/**
 * Extracts a timezone-safe `'yyyy-MM-dd'` calendar date string from an ISO date.
 * Noon-UTC date strings (`YYYY-MM-DDT12:00:00...Z`) preserve their explicit calendar date
 * directly so even UTC+13/+14 timezones never shift across midnight.
 */
export function isoToDateInput(iso: string): string {
  if (!iso) return format(new Date(), 'yyyy-MM-dd');
  if (/^\d{4}-\d{2}-\d{2}T12:00:00(?:\.000)?(?:Z|\+00:00)$/i.test(iso)) {
    return iso.slice(0, 10);
  }
  const date = parseISO(iso);
  if (!isValid(date)) return format(new Date(), 'yyyy-MM-dd');
  return format(date, 'yyyy-MM-dd');
}

/**
 * Computes signed whole calendar days remaining until `isoDate` (comparing `yyyy-MM-dd` dates).
 * Returns `0` for today, positive for future deadlines, negative for overdue deadlines.
 */
export function getCalendarDaysRemaining(isoDate: string): number {
  if (!isoDate) return 0;
  const targetDay = isoToDateInput(isoDate);
  const todayDay = format(new Date(), 'yyyy-MM-dd');
  const targetMs = new Date(`${targetDay}T12:00:00Z`).getTime();
  const todayMs = new Date(`${todayDay}T12:00:00Z`).getTime();
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) return 0;
  return Math.round((targetMs - todayMs) / 86400000);
}

/**
 * Formats an ISO date string as a short date (e.g. "Jun 7, 2026").
 */
export function formatDate(dateStr: string, locale: Locale = 'en'): string {
  const date = parseISO(dateStr);
  if (!isValid(date)) return locale === 'it' ? 'Data non valida' : 'Invalid date';
  return format(date, 'MMM d, yyyy', { locale: locale === 'it' ? it : enUS });
}

/**
 * Returns a human-readable relative time string (e.g. "3 hours ago").
 */
export function formatRelativeTime(dateStr: string, locale: Locale = 'en'): string {
  const date = parseISO(dateStr);
  if (!isValid(date)) return locale === 'it' ? 'Data non valida' : 'Invalid date';
  return formatDistanceToNow(date, {
    addSuffix: true,
    locale: locale === 'it' ? it : enUS,
  });
}

/**
 * Formats a duration given in minutes as a compact `"Xh Ym"` string.
 */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  const totalMins = Math.round(minutes);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

// ---------------------------------------------------------------------------
// Poker Math
// ---------------------------------------------------------------------------

/**
 * Calculates Return on Investment as a percentage.
 */
export function calculateROI(totalProfit: number, totalBuyIns: number): number {
  if (!Number.isFinite(totalProfit) || !Number.isFinite(totalBuyIns) || totalBuyIns <= 0) return 0;
  return (totalProfit / totalBuyIns) * 100;
}

/**
 * Calculates In-The-Money percentage.
 */
export function calculateITM(cashCount: number, totalTournaments: number): number {
  if (!Number.isFinite(cashCount) || !Number.isFinite(totalTournaments) || totalTournaments <= 0) {
    return 0;
  }
  return (cashCount / totalTournaments) * 100;
}

/**
 * Calculates the hourly profit rate.
 */
export function calculateHourlyRate(totalProfit: number, totalMinutes: number): number {
  if (!Number.isFinite(totalProfit) || !Number.isFinite(totalMinutes) || totalMinutes <= 0) return 0;
  return totalProfit / (totalMinutes / 60);
}

/**
 * Calculates the win-rate as a percentage of profitable sessions.
 */
export function calculateWinRate(winCount: number, totalSessions: number): number {
  if (!Number.isFinite(winCount) || !Number.isFinite(totalSessions) || totalSessions <= 0) return 0;
  return (winCount / totalSessions) * 100;
}

// ---------------------------------------------------------------------------
// Session Helpers
// ---------------------------------------------------------------------------

/**
 * Returns `true` when a session (or public session snapshot) carries finite buy-in and cash figures.
 */
export function hasSessionProfit(
  session?: { totalCashes?: number; totalBuyIns?: number } | null,
): boolean {
  return (
    typeof session?.totalCashes === 'number' &&
    typeof session?.totalBuyIns === 'number' &&
    Number.isFinite(session.totalCashes) &&
    Number.isFinite(session.totalBuyIns)
  );
}

/**
 * Computes the cent-rounded net profit for a single session (`totalCashes − totalBuyIns`).
 * Returns `0` when monetary fields are absent or non-finite.
 */
export function getSessionProfit(
  session: Pick<Session, 'totalCashes' | 'totalBuyIns'> | Partial<Pick<Session, 'totalCashes' | 'totalBuyIns'>>,
): number {
  const cashes = Number(session.totalCashes);
  const buyIns = Number(session.totalBuyIns);
  if (!Number.isFinite(cashes) || !Number.isFinite(buyIns)) return 0;
  const rounded = Math.round((cashes - buyIns) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Computes the average buy-in per event within a session (Session ABI).
 */
export function getSessionBuyIn(session: Session): number {
  const buyIns = Number.isFinite(session.totalBuyIns) ? session.totalBuyIns : 0;
  if (session.eventCount && session.eventCount > 0) {
    return buyIns / session.eventCount;
  }
  return buyIns;
}

/**
 * Checks whether a session ended in profit.
 */
export function isSessionProfitable(session: Session): boolean {
  return getSessionProfit(session) > 0;
}

/**
 * Deterministic comparator sorting sessions newest-first (`date DESC, createdAt DESC`).
 */
export function sortSessionsDesc(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => {
    const diff = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (diff !== 0) return diff;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

/**
 * Deterministic comparator sorting sessions oldest-first (`date ASC, createdAt ASC`).
 */
export function sortSessionsAsc(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => {
    const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (diff !== 0) return diff;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

// ---------------------------------------------------------------------------
// Bankroll Health
// ---------------------------------------------------------------------------

/**
 * Evaluates bankroll health based on how many average buy-ins the
 * player can afford, compared to game-type-specific recommendations.
 * Returns `'uncalibrated'` only when ABI `<= 0` or the user has no poker room accounts;
 * returns `'danger'` when the user has poker room accounts and active ABI (`> 0`)
 * with a depleted (`<= 0`) playable bankroll.
 */
export function getBankrollHealth(
  bankroll: number,
  avgBuyIn: number,
  gameType: GameType = 'mtt',
  hasPokerRooms = true,
): BankrollHealthStatus {
  if (
    !Number.isFinite(bankroll) ||
    !Number.isFinite(avgBuyIn) ||
    avgBuyIn <= 0 ||
    !hasPokerRooms
  ) {
    return 'uncalibrated';
  }

  if (bankroll <= 0) {
    return 'danger';
  }

  const recommendedBuyIns: Record<GameType, number> = {
    mtt: 100,
    cash: 30,
    sng: 50,
    spin: 50,
  };

  const recommended = recommendedBuyIns[gameType];
  const ratio = bankroll / avgBuyIn + 1e-9;

  if (ratio >= recommended) return 'healthy';
  if (ratio >= recommended * 0.5) return 'caution';
  return 'danger';
}

// ---------------------------------------------------------------------------
// Label Maps
// ---------------------------------------------------------------------------

/** Human-readable labels for each platform. */
export const platformLabels: Record<Platform, string> = {
  pokerstars: 'PokerStars',
  ggpoker: 'GGPoker',
  '888poker': '888poker',
  winamax: 'Winamax',
  partypoker: 'partypoker',
  natural8: 'Natural8',
  wpn: 'WPN',
  chico: 'Chico',
  ipoker: 'iPoker',
  other: 'Other',
};

/** Returns a localized display label for a platform (localizes `'other'` for Italian). */
export function getPlatformLabel(platform: Platform, locale: Locale = 'en'): string {
  if (platform === 'other') return locale === 'it' ? 'Altro' : 'Other';
  return platformLabels[platform] || platform;
}

// ---------------------------------------------------------------------------
// Color / CSS Helpers
// ---------------------------------------------------------------------------

export function getProfitClass(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
  if (safe > 0) return 'profit-positive';
  if (safe < 0) return 'profit-negative';
  return 'profit-neutral';
}

// ---------------------------------------------------------------------------
// Time Filter Helpers
// ---------------------------------------------------------------------------

function getTimeFilterDate(filter: TimeFilter): Date {
  const now = new Date();
  switch (filter) {
    case '7d':
      return subDays(now, 6);
    case '30d':
      return subDays(now, 29);
    case '90d':
      return subDays(now, 89);
    case '1y':
      return subDays(now, 364);
    case 'all':
      return new Date(0);
  }
}

export function filterSessionsByTime(sessions: Session[], filter: TimeFilter): Session[] {
  if (filter === 'all') return sessions;
  const cutoffStr = format(getTimeFilterDate(filter), 'yyyy-MM-dd');
  return sessions.filter((s) => isoToDateInput(s.date) >= cutoffStr);
}

/**
 * Formats a `'yyyy-MM-dd'` calendar date for chart axes, including a 2-digit year
 * whenever the chart spans multiple calendar years.
 */
export function formatChartDayLabel(dateStr: string, includeYear: boolean): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return includeYear ? `${parts[1]}/${parts[2]}/${parts[0].slice(2)}` : `${parts[1]}/${parts[2]}`;
}

function addUtcDays(yyyyMmDd: string, deltaDays: number): string {
  const d = new Date(`${yyyyMmDd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().split('T')[0];
}

/**
 * Reconstructs the daily Playable Bankroll curve from `poker_room` accounts and their
 * ledger transactions using integer-cent arithmetic:
 * - Always anchors the tail on `todayStr` (clamping >7,300-day spans at the oldest end, never today).
 * - Excludes future-dated transactions from today's anchor so historical points never inflate.
 * - Emits a clean pre-Day-1 anchor whenever Day 1 contains sessions/cashflows.
 * - Downsamples spans > 365 days while preserving endpoints and bucket min/max extrema.
 */
export function buildPlayableBankrollCurve(
  accounts: BankrollAccount[],
  transactions: BankrollTransaction[],
  filter: TimeFilter = 'all',
): { labels: string[]; values: number[] } {
  const playableAccounts = accounts.filter((a) => a.category === 'poker_room');
  const totalBankrollCents = playableAccounts.reduce(
    (sum, a) => sum + Math.round((Number.isFinite(a.balance) ? a.balance : 0) * 100),
    0,
  );
  const playableAccountIds = new Set(playableAccounts.map((a) => a.id));
  const accountById = new Map(playableAccounts.map((a) => [a.id, a]));

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const earliestAccountTxDay = new Map<string, string>();
  const playableTxs: BankrollTransaction[] = [];

  for (const tx of transactions) {
    if (!playableAccountIds.has(tx.accountId)) continue;
    playableTxs.push(tx);
    const key = isoToDateInput(tx.date);
    if (key <= todayStr) {
      const prev = earliestAccountTxDay.get(tx.accountId);
      if (!prev || key < prev) {
        earliestAccountTxDay.set(tx.accountId, key);
      }
    }
  }

  const dayChangesCents = new Map<string, number>();
  const nonInitialDays = new Set<string>();
  let futureChangesCents = 0;
  let earliestDay = todayStr;
  let hasPlayableTx = false;

  // First pass: resolve each tx's effective day & detect days with non-initial activity
  const resolvedTxs: { key: string; deltaCents: number; isInitial: boolean }[] = [];
  for (const tx of playableTxs) {
    const rawAmount = Number.isFinite(tx.amount) ? tx.amount : 0;
    const delta =
      tx.type === 'withdrawal'
        ? -Math.abs(rawAmount)
        : tx.type === 'deposit'
          ? Math.abs(rawAmount)
          : rawAmount;
    const deltaCents = Math.round(delta * 100);
    let key = isoToDateInput(tx.date);
    const isInitial = tx.notes === 'Initial Balance';

    if (isInitial) {
      const earliestForAcc = earliestAccountTxDay.get(tx.accountId);
      const accCreatedAt = accountById.get(tx.accountId)?.createdAt;
      const accCreatedDay = accCreatedAt ? isoToDateInput(accCreatedAt) : undefined;
      if (earliestForAcc && earliestForAcc < key) key = earliestForAcc;
      if (accCreatedDay && accCreatedDay < key) key = accCreatedDay;
    }

    if (key > todayStr) {
      futureChangesCents += deltaCents;
      continue;
    }

    hasPlayableTx = true;
    if (!isInitial) nonInitialDays.add(key);
    if (key < earliestDay) earliestDay = key;
    resolvedTxs.push({ key, deltaCents, isInitial });
  }

  const todayBankrollCents = totalBankrollCents - futureChangesCents;

  if (!hasPlayableTx && todayBankrollCents === 0) {
    return { labels: [], values: [] };
  }

  // If Day 1 has non-initial activity (sessions/deposits/etc.), shift Day-1 Initial Balance
  // to the pre-Day-1 anchor day so the chart displays Opening Roll -> Day 1 Result cleanly.
  const needsPreDayOneAnchor =
    !hasPlayableTx || earliestDay === todayStr || nonInitialDays.has(earliestDay);

  const preDayOne = addUtcDays(earliestDay, -1);

  for (const item of resolvedTxs) {
    const targetDay =
      item.isInitial && needsPreDayOneAnchor && item.key === earliestDay ? preDayOne : item.key;
    dayChangesCents.set(targetDay, (dayChangesCents.get(targetDay) || 0) + item.deltaCents);
  }

  let startDay = needsPreDayOneAnchor ? preDayOne : earliestDay;

  // Clamp long history (>7,300 days) by advancing startDay so todayStr is ALWAYS the final point
  const MAX_SPAN_DAYS = 7300;
  const minAllowedStartDay = addUtcDays(todayStr, -(MAX_SPAN_DAYS - 1));
  if (startDay < minAllowedStartDay) {
    startDay = minAllowedStartDay;
  }

  const startMs = new Date(`${startDay}T12:00:00Z`).getTime();
  const todayMs = new Date(`${todayStr}T12:00:00Z`).getTime();
  const totalSpanDays = Math.min(
    MAX_SPAN_DAYS,
    Math.max(2, Math.round((todayMs - startMs) / 86400000) + 1),
  );

  const allDays: string[] = [];
  for (let i = 0; i < totalSpanDays; i++) {
    const d = new Date(startMs + i * 86400000);
    allDays.push(d.toISOString().split('T')[0]);
  }

  const byDay = new Map<string, number>();
  let runningCents = todayBankrollCents;
  for (let i = allDays.length - 1; i >= 0; i--) {
    const key = allDays[i];
    byDay.set(key, runningCents / 100);
    const change = dayChangesCents.get(key);
    if (change) {
      runningCents -= change;
    }
  }

  let chronologicalDays = allDays;

  if (filter !== 'all') {
    const cutoffStr = format(getTimeFilterDate(filter), 'yyyy-MM-dd');
    const filteredDays = chronologicalDays.filter((d) => d >= cutoffStr);
    if (filteredDays.length >= 2) {
      chronologicalDays = filteredDays;
    } else {
      const startVal = byDay.get(cutoffStr) ?? byDay.get(allDays[0]) ?? todayBankrollCents / 100;
      chronologicalDays = [cutoffStr, todayStr];
      if (!byDay.has(cutoffStr)) byDay.set(cutoffStr, startVal);
      if (!byDay.has(todayStr)) byDay.set(todayStr, todayBankrollCents / 100);
    }
  }

  // Downsample long spans (> 365 days) while preserving endpoints and bucket min/max extrema
  if (chronologicalDays.length > 365) {
    const bucketCount = 180;
    const innerLen = chronologicalDays.length - 2;
    const bucketSize = innerLen / bucketCount;
    const sampled: string[] = [chronologicalDays[0]];

    for (let b = 0; b < bucketCount; b++) {
      const bStart = 1 + Math.floor(b * bucketSize);
      const bEnd = Math.min(chronologicalDays.length - 2, Math.floor((b + 1) * bucketSize));
      if (bStart > bEnd) continue;

      let minIdx = bStart;
      let maxIdx = bStart;
      let minVal = byDay.get(chronologicalDays[bStart]) ?? 0;
      let maxVal = minVal;

      for (let i = bStart + 1; i <= bEnd; i++) {
        const v = byDay.get(chronologicalDays[i]) ?? 0;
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
        sampled.push(chronologicalDays[minIdx]);
      } else if (minIdx < maxIdx) {
        sampled.push(chronologicalDays[minIdx], chronologicalDays[maxIdx]);
      } else {
        sampled.push(chronologicalDays[maxIdx], chronologicalDays[minIdx]);
      }
    }

    sampled.push(chronologicalDays[chronologicalDays.length - 1]);
    chronologicalDays = sampled;
  }

  const firstYear = chronologicalDays[0]?.slice(0, 4);
  const lastYear = chronologicalDays[chronologicalDays.length - 1]?.slice(0, 4);
  const includeYear = chronologicalDays.length > 365 || firstYear !== lastYear;

  return {
    labels: chronologicalDays.map((d) => formatChartDayLabel(d, includeYear)),
    values: chronologicalDays.map((d) => byDay.get(d) ?? todayBankrollCents / 100),
  };
}

// ---------------------------------------------------------------------------
// Streak & Drawdown Calculations
// ---------------------------------------------------------------------------

/**
 * Calculates the signed current session streak starting from the most recent session:
 * - `+N` for N consecutive profitable sessions (`profit > 0`)
 * - `-N` for N consecutive losing sessions (`profit < 0`)
 * - `0` when empty or when the most recent session broke even (`profit === 0`).
 */
export function calculateCurrentStreak(sessions: Session[]): number {
  if (sessions.length === 0) return 0;
  const sorted = sortSessionsDesc(sessions);
  const firstProfit = getSessionProfit(sorted[0]);
  if (firstProfit === 0) return 0;

  const direction = firstProfit > 0 ? 1 : -1;
  let streak = 0;

  for (const session of sorted) {
    const p = getSessionProfit(session);
    if (direction === 1 && p > 0) {
      streak++;
    } else if (direction === -1 && p < 0) {
      streak--;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Finds the longest winning streak across all sessions.
 */
export function calculateBestStreak(sessions: Session[]): number {
  const sorted = sortSessionsAsc(sessions);
  let best = 0;
  let current = 0;
  for (const session of sorted) {
    if (getSessionProfit(session) > 0) {
      current++;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return best;
}

/**
 * Calculates the maximum peak-to-trough cumulative drawdown (returned as a non-negative amount).
 */
export function calculateMaxDrawdown(sessions: Session[]): number {
  if (sessions.length === 0) return 0;
  const sorted = sortSessionsAsc(sessions);
  let cumCents = 0;
  let peakCents = 0;
  let maxDdCents = 0;

  for (const s of sorted) {
    cumCents += Math.round(getSessionProfit(s) * 100);
    if (cumCents > peakCents) {
      peakCents = cumCents;
    }
    const dd = peakCents - cumCents;
    if (dd > maxDdCents) {
      maxDdCents = dd;
    }
  }
  return maxDdCents / 100;
}

// ---------------------------------------------------------------------------
// Data Export Utilities (CSV / JSON)
// ---------------------------------------------------------------------------

/**
 * Triggers a browser download of an RFC-4180 CSV file with UTF-8 BOM for Excel.
 * Neutralizes spreadsheet formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * on non-numeric string cells.
 */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
): void {
  if (typeof window === 'undefined') return;
  const escapeCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return '';
    let str = String(val);
    if (
      typeof val === 'string' &&
      /^[=+\-@\t\r]/.test(str) &&
      !/^[+-]?\d+(\.\d+)?$/.test(str.trim())
    ) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Triggers a browser download of a pretty-printed JSON backup file.
 */
export function downloadJson(filename: string, payload: unknown): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// General Utilities
// ---------------------------------------------------------------------------

export function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .substring(0, 2);
}

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
