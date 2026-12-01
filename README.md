# ♠️ GrindHub — MTT Poker Bankroll Ledger, Telemetry & Community Platform

**GrindHub** is a full-stack poker tournament (MTT) accounting, bankroll ledger, performance analytics, and community platform engineered with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, and **Supabase PostgreSQL**.

Designed for multi-year, multi-thousand-session tournament grinding, GrindHub separates pure poker edge from cashflow movements (`Deposits`, `Withdrawals`, `Transfers`, and `Quick Sync` balance reconciliations) inside a hardened, RLS-isolated PostgreSQL ledger.

---

## ✨ Core Features & Routes

### 📊 Command Center Dashboard (`/`)
- **Performance Telemetry:** Real-time Net Profit, ROI %, ITM %, Session ABI, Hourly Rate (`$/hr`), Total MTT Volume, Best/Worst Session, Max Drawdown, and Signed Current Streak.
- **Equity Curve & Quick Sync:** Cumulative profit chart with peak/drawdown visualization, one-click Quick Sync Balances modal, and direct `/sessions?new=1` session entry.
- **Interactive Demo Mode Onboarding:** First-time accounts atomically seed synthetic multi-room sessions, ledger history, and goals via `seed_demo_data` RPC (isolated from the public community) that can be wiped in one click (`clear_demo_data`) to start from zero.

### 🎯 MTT Sessions Log (`/sessions`)
- **Multi-Room Session Logging:** Record aggregated MTT sittings across 10 rooms (`PokerStars`, `GGPoker`, `Winamax`, `888poker`, `partypoker`, `Natural8`, `WPN`, `Chico`, `iPoker`, `Other`) with tournament count, ITM count, total buy-ins, total cashes, duration, and notes.
- **Atomic Bankroll Sync:** Single-transaction PostgreSQL RPCs (`save_session_with_ledger`, `delete_session_with_ledger`) synchronize session profit/loss across single or multiple poker room accounts using structured `session_id` foreign keys and row-level locking.
- **Long-Term Scale:** Auto-paginated `.range()` fetching (`1,000+` rows) with deterministic `(date, created_at, id)` ordering, client search, multi-column sorting, and optional one-click sharing to the Social Feed.

### 🏦 Multi-Account Bankroll Ledger (`/bankroll`)
- **Playable Bankroll vs. Total Portfolio:** Tracks active poker room balances separately from off-table storage (`E-Wallets`, `Crypto`, `Bank Accounts`, `Cash`) with traffic-light Bankroll Health telemetry.
- **5 Atomic Transaction Types:**
  - `deposit` — Fresh capital injected into an account (with custom historical date picker).
  - `withdrawal` — Cashouts removed from an account (with server-side overdraft protection).
  - `session_result` — Profit/loss synchronized directly from `/sessions` via `bankroll_transactions.session_id`.
  - `transfer` — Two-leg atomic moves across accounts linked via `bankroll_transactions.transfer_group_id` with deadlock-free account locking.
  - `adjustment` — Manual balance reconciliations via **Quick Sync** (separated cleanly from real deposits/withdrawals and pure grind profit).
- **Dual Curve Architecture:**
  - **Playable Bankroll Growth Curve:** Chronological reconstruction anchored to initial account creation balances and backdated ledger events with `7D`, `30D`, `90D`, `1Y`, and `ALL` timeframe filters.
  - **Cumulative Grind Profit Curve:** Isolates pure tournament P&L over time without distortion from deposits or cashouts.
- **4-KPI Cashflow Summary:** Tracks `Total Deposits`, `Total Withdrawals`, `Quick Sync / Adjustments`, and `Grind Net Profit`, plus formula-safe CSV export.

### 📈 Deep Telemetry Analytics (`/analytics`)
- **Rolling Cumulative ROI % & Session ABI Trend:** Dual-axis chart contrasting cumulative ROI evolution against stake progression.
- **Real Net Profit by Poker Room:** Combines exact synced `session_result` ledger entries per room with standalone single-room sessions.
- **Grind Intensity Efficiency:** Analyzes ROI % and volume across `MTT/hour` table-loading brackets.
- **Temporal & Distribution Breakdowns:** ABI-multiple session outcome distribution, day-of-week net profit breakdown, and full Monthly Performance table with customizable time ranges.

### 🏆 Goals & Trophy Cabinet (`/goals`)
- **Goal Tracking:** Track personal targets across 6 metric categories (`profit`, `roi`, `volume`, `time`, `bankroll`, `custom`).
- **Monotonic Per-Account Achievements:** Unlockable career trophies persisted via `unlock_user_achievements` RPC (`profiles.achievements` + per-trophy unlock timestamps in `user_private_config.achievement_dates`) with optional auto-sharing.

### 🤝 Social Community & Public Profile Cards (`/social`, `/profile`)
- **Keyset-Paginated Community Feed:** Cursor-paginated feed (`fetch_social_feed` RPC supporting `global` and `following` modes) with kudos, capped threaded comments, and automatic exclusion of Demo Mode accounts.
- **Leaderboard & Public Player Modal:** Community rankings (`get_community_leaderboard`) and shareable profile stats (`get_player_public_stats`) with server-side `NULL` masking for hidden metrics (the 4 monetary metrics default to private / opt-in).

### ⚙️ Settings, i18n & GDPR Controls (`/settings`)
- **Bilingual i18n (`EN` / `IT`):** Instant reactive switching across UI, analytics, legal notices, and CSV exports (`src/i18n/`).
- **Currency Formatting:** Supports `EUR (€)`, `USD ($)`, and `GBP (£)` synchronized atomically via `update_all_accounts_currency`.
- **GDPR Data Portability (Art. 20):** Self-service downloads for Sessions CSV, Bankroll Ledger CSV, and Complete Account JSON Backup (including profile, settings, ledger, goals, and social activity).
- **Legal & Privacy Center:** Direct access to `/privacy`, `/terms`, granular public profile privacy toggles, Cookie Notice review trigger, and irreversible **Danger Zone** account deletion.

---

## 🔒 Security, Database & GDPR Architecture

- **PostgreSQL Row-Level Security (RLS) & Private Config Isolation:**
  - All **12** tables (`profiles`, `user_private_config`, `sessions`, `bankroll_accounts`, `bankroll_transactions`, `goals`, `social_posts`, `social_comments`, `social_kudos`, `social_follows`, `user_blocks`, `content_reports`) enforce `TO authenticated` RLS with `(SELECT auth.uid())`, `ON DELETE CASCADE` foreign keys, and least-privilege grants (`anon` has zero table grants; `TRUNCATE`/`REFERENCES`/`TRIGGER` revoked from `authenticated`).
  - Private settings (`preferences`, `privacy`, `demo_status`, `achievement_dates`, `terms_accepted_at`) live in `user_private_config` (owner-only RLS), completely isolated from public `profiles` fields.
- **Tamper-Resistant Ledger Triggers & Atomic RPCs:**
  - Database triggers (`trg_protect_bankroll_balance`, `trg_protect_bankroll_transactions`, `trg_protect_private_config`, `trg_protect_profile_achievements`, `trg_enforce_social_post_integrity`, `trg_enforce_social_comment_guard`, `trg_enforce_content_report_guard`) block unauthorized direct client DML on balances, ledger rows, demo status, trophies, and forged/spam community payloads.
  - All write RPCs (`create_bankroll_account`, `delete_bankroll_account`, `record_bankroll_transaction`, `record_bankroll_transfer`, `delete_bankroll_transaction`, `batch_sync_account_balances`, `save_session_with_ledger`, `delete_session_with_ledger`, `reconcile_user_account_balances`, `update_all_accounts_currency`, `update_user_profile_atomic`, `block_user`, `unlock_user_achievements`, `seed_demo_data`, `clear_demo_data`) run as **`SECURITY INVOKER`** with locked `SET search_path = public` and finite numeric/overdraft/deadlock guards.
  - Read-only cross-user RPCs (`get_player_public_stats`, `get_community_leaderboard`, `fetch_social_feed`, `get_follow_summary`, `get_blocked_users`) and non-exposed `private` schema helpers (`is_active_user`, `is_demo_user`, `is_cleared_user`, `is_blocked_with_caller`, `can_access_social_post`, `is_own_social_post`, `safe_jsonb_bool`) run as `SECURITY DEFINER` with `SET search_path = ''` and `REVOKE ALL FROM PUBLIC, anon`.
- **Authentication & HTTP Security Headers:**
  - Google OAuth 2.0 PKCE authentication via `@supabase/ssr`, Next.js 16 SSR proxy (`src/proxy.ts`), and same-origin validated `/auth/callback`.
  - Hardened headers configured in [`next.config.ts`](next.config.ts): Supabase-host-pinned `Content-Security-Policy` with `object-src 'none'`, production `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`, and `poweredByHeader: false`.
- **GDPR & ePrivacy Compliance:**
  - Zero third-party analytics, advertising, or profiling trackers; strictly technical auth cookies (`sb-*-auth-token`) and local UI storage keys are documented in [`/privacy`](src/app/privacy/page.tsx).
  - Self-service Right to Erasure (`DELETE /api/user/delete`) globally revokes active sessions, deletes the user via Supabase Admin API (cascading across all 12 tables and immediately invalidating JWT reads via `is_active_user()`), clears browser storage, and expires all `sb-*` SSR cookies.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework** | Next.js `^16.4.5` (App Router), React `19.2.4`, TypeScript `^5` |
| **State Management** | Zustand `^5.0.14` |
| **Data Visualization** | Chart.js `^4.5.1`, react-chartjs-2 `^5.3.1` |
| **Backend & Auth** | Supabase PostgreSQL 17, Row-Level Security, `@supabase/ssr ^0.10.3`, `@supabase/supabase-js ^2.107.0` |
| **Utilities & Icons** | `date-fns ^4.4.0`, `lucide-react ^1.17.0` |

---

## 📁 Project Structure

```text
src/
├── app/
│   ├── page.tsx                  # Dashboard Command Center
│   ├── sessions/page.tsx         # Aggregated MTT Sessions Log
│   ├── bankroll/page.tsx         # Multi-Account Bankroll Ledger
│   ├── analytics/page.tsx        # Performance Telemetry & Heatmaps
│   ├── goals/page.tsx            # Career Goals & Trophy Cabinet
│   ├── social/page.tsx           # Community Feed & Leaderboard
│   ├── profile/page.tsx          # Player Profile & Stat Card Preview
│   ├── settings/page.tsx         # Preferences, Privacy, GDPR Exports & Danger Zone
│   ├── login/page.tsx            # Google OAuth 2.0 Entry Point
│   ├── privacy/page.tsx          # GDPR & Technical Cookie Policy (IT / EN)
│   ├── terms/page.tsx            # Terms of Service & 18+ Disclaimer (IT / EN)
│   ├── auth/callback/route.ts    # Server-side OAuth PKCE Exchange
│   └── api/user/delete/route.ts  # Cascading Account Erasure Endpoint
├── components/                   # Shared UI, Charts, Navigation & Modals
├── i18n/                         # EN / IT Dictionaries & Reactive Locale Provider
├── lib/                          # Supabase Client, Domain Services & Analytics Utilities
├── stores/                       # Zustand Stores (Sessions, Bankroll, Goals, Profile, Social, Settings)
├── types/                        # Shared Domain TypeScript Contracts
└── proxy.ts                      # Next.js 16 SSR Auth Proxy
supabase/
└── migrations/                   # Versioned Idempotent PostgreSQL Migrations
```

---

## 🚀 Local Setup & Deployment

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/samuel27dev/GrindHub.git
cd GrindHub
npm install
```

### 2. Configure Environment Variables

Create a `.env.local` file in the repository root:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
# Optional canonical origin for metadata, robots.txt, and sitemap.xml
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

> **Security Note:** Never expose `SUPABASE_SERVICE_ROLE_KEY` to the client or prefix it with `NEXT_PUBLIC_`. It is only read server-side inside [`src/app/api/user/delete/route.ts`](src/app/api/user/delete/route.ts).

### 3. Initialize Supabase Database & Auth

1. Run [`supabase_schema.sql`](supabase_schema.sql) on a fresh Supabase project (or apply the versioned migrations in `supabase/migrations/` in order through [`20261128200000_forensic_360_final_remediation.sql`](supabase/migrations/20261128200000_forensic_360_final_remediation.sql)) to configure all tables, RLS policies, triggers, indexes, and RPC functions.
2. Enable **Google OAuth** in **Supabase Dashboard -> Authentication -> Providers -> Google** and whitelist your callback redirect URL (e.g. `http://localhost:3000/auth/callback` and `https://your-domain/auth/callback`).

### 4. Available Scripts

```bash
npm run dev         # Start local Next.js development server
npm run typecheck   # Run TypeScript compiler verification (tsc --noEmit)
npm run lint        # Run ESLint checks
npm run test        # Run automated unit tests (Node built-in test runner)
npm run build       # Build production bundle
npm start           # Start production server
```
