// ============================================================
// GrindHub — Core Type Definitions
// ============================================================

// ---------------------------------------------------------------------------
// Game & Platform Enums
// ---------------------------------------------------------------------------

/** Supported poker game formats. */
export type GameType = 'mtt' | 'cash' | 'sng' | 'spin';

/** Online poker platforms tracked by the application. */
export type Platform =
  | 'pokerstars'
  | 'ggpoker'
  | '888poker'
  | 'winamax'
  | 'partypoker'
  | 'natural8'
  | 'wpn'
  | 'chico'
  | 'ipoker'
  | 'other';

/** ISO 4217 currency codes supported for bankroll tracking. */
export type Currency = 'USD' | 'EUR' | 'GBP';

// ---------------------------------------------------------------------------
// Session Types
// ---------------------------------------------------------------------------

/**
 * An aggregated multi-table tournament (MTT) session.
 * Groups one or more MTTs played in a single sitting.
 */
export interface AggregatedMTTSession {
  /** Unique session identifier. */
  id: string;
  /** Date of the session (ISO 8601 string). */
  date: string;
  /** Platforms the player used during this session. */
  platforms: Platform[];
  /** Total session duration in minutes. */
  duration: number;
  /** Number of MTTs played in this session. */
  eventCount: number;
  /** Number of MTTs that paid out (cashes). */
  cashesCount: number;
  /** Total amount spent on buy-ins across all events. */
  totalBuyIns: number;
  /** Total amount won (cashes) across all events. */
  totalCashes: number;
  /** Optional player notes about the session. */
  notes: string;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** ISO 8601 last-update timestamp. */
  updatedAt: string;
}

/**
 * Alias for the primary session type used throughout the app.
 * Currently only MTT sessions are supported.
 */
export type Session = AggregatedMTTSession;

// ---------------------------------------------------------------------------
// Bankroll Types
// ---------------------------------------------------------------------------

/** Categories for bankroll account storage locations. */
export type BankrollCategory = 'poker_room' | 'e_wallet' | 'crypto' | 'bank_account' | 'cash';

/** A single bankroll account (e.g. a PokerStars balance). */
export interface BankrollAccount {
  /** Unique account identifier. */
  id: string;
  /** Platform this account belongs to. */
  platform: Platform;
  /** User-assigned display name for the account. */
  name: string;
  /** Current account balance. */
  balance: number;
  /** Currency of this account. */
  currency: Currency;
  /** Storage category. */
  category: BankrollCategory;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** ISO 8601 last-update timestamp. */
  updatedAt: string;
}

/** A deposit, withdrawal, or transfer affecting a bankroll account. */
export interface BankrollTransaction {
  /** Unique transaction identifier. */
  id: string;
  /** The bankroll account this transaction belongs to. */
  accountId: string;
  /** Transaction type. */
  type: 'deposit' | 'withdrawal' | 'session_result' | 'transfer' | 'adjustment';
  /** Transaction amount (negative for withdrawals or outgoing transfers). */
  amount: number;
  /** ISO 8601 date of the transaction. */
  date: string;
  /** Optional notes or memo. */
  notes: string;
  /** Session that triggered this transaction, if applicable. */
  sessionId?: string;
  /** Paired transfer group UUID, if applicable. */
  transferGroupId?: string;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
}

/** Traffic-light indicator for bankroll adequacy. */
export type BankrollHealthStatus = 'healthy' | 'caution' | 'danger' | 'uncalibrated';

// ---------------------------------------------------------------------------
// Player / Profile Types
// ---------------------------------------------------------------------------

/** Controls which stats are visible on a player's public profile. */
export interface PlayerPrivacySettings {
  showProfit: boolean;
  showROI: boolean;
  showITM: boolean;
  showVolume: boolean;
  showAvgBuyIn: boolean;
  showHourlyRate: boolean;
  showBiggestWin: boolean;
  showCurrentStreak: boolean;
  autoShareGoals: boolean;
}

/** A player's profile information (public fields + own private config when `isCurrentUser`). */
export interface PlayerProfile {
  /** Unique player identifier. */
  id: string;
  /** Unique username handle. */
  username: string;
  /** Display name shown in the UI. */
  displayName: string;
  /** Avatar image URL (or empty string for initials). */
  avatar: string;
  /** Short biography / tagline. */
  bio: string;
  /** ISO 3166-1 alpha-2 country code or name. */
  country: string;
  /** Number of years playing poker. */
  yearsPlaying: number;
  /** The game type the player primarily plays. */
  primaryGameType: GameType;
  /** Free-text description of preferred stake levels. */
  preferredStakes: string;
  /** Platforms the player is active on. */
  platforms: Platform[];
  /** ISO 8601 date when the player joined GrindHub. */
  joinedAt: string;
  /** Public display currency for this player's reported stats/sessions. */
  displayCurrency?: Currency;
  /** Privacy toggles for profile stats. */
  privacy: PlayerPrivacySettings;
  /** Synced cross-device application preferences (only populated for current user). */
  preferences?: Partial<AppSettings>;
  /** Unlocked achievement IDs. */
  achievements?: string[];
  /** Per-achievement unlock ISO timestamps (populated for current user). */
  achievementDates?: Record<string, string>;
  /** Onboarding demo data lifecycle state (populated for current user). */
  demoStatus?: 'uninitialized' | 'active' | 'cleared';
  /** Whether the user is discoverable in community search and leaderboard. */
  isDiscoverable?: boolean;
  /** `true` when this profile represents the authenticated user. */
  isCurrentUser?: boolean;
}

/** Aggregated statistics for a player. */
export interface PlayerStats {
  /** Net profit across all sessions. */
  totalProfit: number;
  /** Total number of sessions logged. */
  totalSessions: number;
  /** Total number of individual tournaments played. */
  totalTournaments: number;
  /** Return on Investment percentage. */
  roi: number;
  /** In-The-Money percentage. */
  itm: number;
  /** Average buy-in per tournament. */
  avgBuyIn: number;
  /** Hourly profit rate. */
  hourlyRate: number;
  /** Best single-session net profit. */
  biggestWin: number;
  /** Worst single-session net loss (0 or negative). */
  worstLoss?: number;
  /** Maximum peak-to-trough cumulative drawdown (0 or positive magnitude). */
  maxDrawdown?: number;
  /** Signed current session streak (+N winning streak, -N losing downswing, 0 neutral). */
  currentStreak: number;
  /** Length of the best (longest) winning streak. */
  bestStreak: number;
  /** Total hours played across all sessions. */
  totalHoursPlayed: number;
  /** Percentage of sessions that were profitable. */
  winRate: number;
}

// ---------------------------------------------------------------------------
// Social Types
// ---------------------------------------------------------------------------

/** Embedded author summary resolved directly from `public.profiles`. */
export interface SocialAuthorSummary {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  currency?: Currency;
}

/** Sanitized public session snapshot embedded in `session_result` posts (never includes private `notes`). */
export interface SocialSessionSnapshot {
  id?: string;
  date?: string;
  platforms?: Platform[];
  duration?: number;
  eventCount?: number;
  cashesCount?: number;
  totalBuyIns?: number;
  totalCashes?: number;
  currency?: Currency;
}

/** Types of posts that can appear in the social feed. */
export type PostType = 'session_result' | 'milestone' | 'goal_completed' | 'text';

/** A post in the social feed. */
export interface SocialPost {
  /** Unique post identifier. */
  id: string;
  /** Player ID of the post author. */
  authorId: string;
  /** Resolved author details from DB join/RPC. */
  author?: SocialAuthorSummary;
  /** Category of the post. */
  type: PostType;
  /** Main text content of the post. */
  content: string;
  /** Arbitrary structured data attached to the post. */
  data?: Record<string, unknown>;
  /** Optional sanitized session snapshot for session-result posts. */
  sessionData?: SocialSessionSnapshot;
  /** Array of user IDs who gave kudos (kept in sync for compatibility; prefer `kudosCount`/`viewerHasKudoed`). */
  kudos: string[];
  /** Total number of kudos received on this post. */
  kudosCount: number;
  /** Whether the authenticated viewer has given kudos to this post. */
  viewerHasKudoed: boolean;
  /** Threaded comments loaded on the post (capped per page). */
  comments: PostComment[];
  /** Total comment count on this post. */
  commentsCount: number;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** Whether the post is visible to all users. */
  isPublic: boolean;
}

/** A single comment on a social post. */
export interface PostComment {
  /** Unique comment identifier. */
  id: string;
  /** Player ID of the comment author. */
  authorId: string;
  /** Resolved author details from DB join/RPC. */
  author?: SocialAuthorSummary;
  /** Text content of the comment. */
  content: string;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
}

/** Community leaderboard row returned by `get_community_leaderboard()`. */
export interface CommunityLeaderboardEntry {
  id: string;
  name: string;
  username: string;
  avatar?: string;
  currency?: Currency;
  sessionsLogged: number;
  mttsLogged: number;
  netProfit: number | null;
  roi: number | null;
  kudosReceived: number;
}

// ---------------------------------------------------------------------------
// Goals & Achievements
// ---------------------------------------------------------------------------

/** Target categories for EU DSA Art. 16 abuse reporting. */
export type ReportTargetType = 'post' | 'comment' | 'user';

/** Categories of community violation reports. */
export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'scam_phishing'
  | 'impersonation'
  | 'illegal_content'
  | 'other';

/** A blocked user summary for Privacy settings management. */
export interface BlockedUserEntry {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  blockedAt: string;
}

/** Followers and following summary returned by `get_follow_summary` RPC. */
export interface FollowSummary {
  followersCount: number;
  followingCount: number;
  followers: SocialAuthorSummary[];
  following: SocialAuthorSummary[];
}

/** Goal metric categories. */
export type GoalType = 'volume' | 'profit' | 'roi' | 'time' | 'bankroll' | 'custom';

/** Lifecycle status of a goal. */
export type GoalStatus = 'active' | 'completed' | 'failed' | 'paused';

/** A player-defined goal with progress tracking. */
export interface Goal {
  /** Unique goal identifier. */
  id: string;
  /** Short title of the goal. */
  title: string;
  /** Longer description or rationale. */
  description: string;
  /** The metric this goal tracks. */
  type: GoalType;
  /** Target value to achieve. */
  targetValue: number;
  /** Current progress toward the target. */
  currentValue: number;
  /** ISO 8601 deadline date. */
  deadline: string;
  /** Current lifecycle status. */
  status: GoalStatus;
  /** Explicit ISO 8601 start date for period evaluation (defaults to createdAt). */
  startDate?: string;
  /** For `bankroll` goals: when true, ignores external deposits/withdrawals/transfers. */
  excludeDeposits?: boolean;
  /** Initial playable bankroll snapshot when creating an organic `bankroll` goal. */
  baselineValue?: number;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** ISO 8601 timestamp when the goal was completed, if applicable. */
  completedAt?: string | null;
}

// ---------------------------------------------------------------------------
// App Settings
// ---------------------------------------------------------------------------

/** Supported UI locales. */
export type Locale = 'en' | 'it';

/** Global application settings persisted per user. */
export interface AppSettings {
  /** Preferred display currency. */
  currency: Currency;
  /** UI locale. */
  locale: Locale;
  /** Color theme — currently only dark mode is supported. */
  theme: 'dark';
  /** Default platform for new sessions. */
  defaultPlatform: Platform;
  /** Whether new sessions are auto-shared to the social feed. */
  autoShareSessions: boolean;
}

// ---------------------------------------------------------------------------
// Utility Types
// ---------------------------------------------------------------------------

/** Preset time-range filters for dashboard/analytics/bankroll views. */
export type TimeFilter = '7d' | '30d' | '90d' | '1y' | 'all';
