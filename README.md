# ♠️ GrindHub — MTT Poker Bankroll Ledger, Telemetry & Community Platform

**GrindHub** is a full-stack poker tournament (MTT) accounting, bankroll ledger, performance analytics, and community platform engineered with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, and **Supabase PostgreSQL**.

Designed for multi-year, multi-thousand-session tournament grinding, GrindHub separates pure poker edge from cashflow movements (`Deposits`, `Withdrawals`, `Transfers`, and `Quick Sync` balance reconciliations) inside a hardened, RLS-isolated PostgreSQL ledger.

---

## ✨ Core Features & Routes

### 📊 Command Center Dashboard (`/`)
- **Performance Telemetry:** Real-time Net Profit, ROI %, ITM %, Session ABI, Hourly Rate (`$/hr`), Total MTT Volume, Best/Worst Session, Max Drawdown, and Signed Current Streak.
- **Equity Curve & Quick Entry:** Cumulative profit chart with peak/drawdown visualization and a floating Quick Session Modal.
- **Interactive Demo Mode Onboarding:** First-time accounts launch with synthetic multi-room sessions, ledger history, and goals that can be wiped in one click (`DemoModeOverlay`) to start from zero.

### 🎯 MTT Sessions Log (`/sessions`)
- **Multi-Room Session Logging:** Record aggregated MTT sittings across 10 rooms (`PokerStars`, `GGPoker`, `Winamax`, `888poker`, `partypoker`, `Natural8`, `WPN`, `Chico`, `iPoker`, `Other`) with tournament count, ITM count, total buy-ins, total cashes, duration, and notes.
- **Atomic Bankroll Sync:** Synchronize session profit/loss directly to a single room account or split results across multiple poker room accounts during editing, updating, or deletion.
- **Long-Term Scale:** Auto-paginated `.range()` fetching (`1,000+` rows), client search, multi-column sorting, and optional one-click sharing to the Social Feed.

### 🏦 Multi-Account Bankroll Ledger (`/bankroll`)
- **Playable Bankroll vs. Total Portfolio:** Tracks active poker room balances separately from off-table storage (`E-Wallets`, `Crypto`, `Bank Accounts`, `Cash`) with traffic-light Bankroll Health telemetry.
- **5 Atomic Transaction Types:**
  - `deposit` — Fresh capital injected into an account (with custom historical date picker).
  - `withdrawal` — Cashouts removed from an account.
  - `session_result` — Profit/loss synchronized directly from `/sessions`.
  - `transfer` — Two-leg atomic moves across accounts linked via paired `[tid:<uuid>]` transfer group IDs.
  - `adjustment` — Manual balance reconciliations via **Quick Sync** (separated cleanly from real deposits/withdrawals and pure grind profit).
- **Dual Curve Architecture:**
  - **Playable Bankroll Growth Curve:** Chronological reconstruction anchored to initial account creation balances and backdated ledger events with `7D`, `30D`, `90D`, `1Y`, and `ALL` timeframe filters.
  - **Cumulative Grind Profit Curve:** Isolates pure tournament P&L over time without distortion from deposits or cashouts.
- **4-KPI Cashflow Summary:** Tracks `Total Deposits`, `Total Withdrawals`, `Quick Sync / Adjustments`, and `Grind Net Profit`, plus full CSV export.

### 📈 Deep Telemetry Analytics (`/analytics`)
- **Rolling Cumulative ROI % & Session ABI Trend:** Dual-axis chart contrasting cumulative ROI evolution against stake progression.
- **Real Net Profit by Poker Room:** Combines exact synced `session_result` ledger entries per room with standalone single-room sessions.
- **Grind Intensity Efficiency:** Analyzes ROI % and volume across `MTT/hour` table-loading brackets.
- **Temporal Breakdowns:** Day-of-week profit/volume averages, full Monthly Breakdown table, and Session Calendar Heatmap with customizable time ranges.

### 🏆 Goals & Trophy Cabinet (`/goals`)
- **Goal Tracking:** Track personal targets across 6 metric categories (`profit`, `roi`, `volume`, `time`, `bankroll`, `custom`).
- **Per-Account Achievements:** Unlockable career trophies persisted per profile in PostgreSQL (`profiles.achievements`) with optional auto-sharing.

### 🤝 Social Community & Public Profile Cards (`/social`, `/profile`)
- **Community Feed:** Share sessions, completed goals, and status updates with kudos and threaded comments.
- **Leaderboard & Public Player Modal:** Community rankings (`get_community_leaderboard`) and shareable profile stats (`get_player_public_stats`) with server-side `NULL` masking for hidden metrics and automatic masking while Demo Mode is active.

### ⚙️ Settings, i18n & GDPR Controls (`/settings`)
- **Bilingual i18n (`EN` / `IT`):** Instant reactive switching across UI, analytics, legal notices, and CSV exports (`src/i18n/`).
- **Currency Formatting:** Supports `EUR (€)`, `USD ($)`, and `GBP (£)` across all HUD views.
- **GDPR Data Portability (Art. 20):** Self-service downloads for Sessions CSV, Bankroll Ledger CSV, and Complete Account JSON Backup.
- **Legal & Privacy Center:** Direct access to `/privacy`, `/terms`, granular public profile privacy toggles, Cookie Notice review trigger, and irreversible **Danger Zone** account deletion.

---

## 🔒 Security, Database & GDPR Architecture

- **PostgreSQL Row-Level Security (RLS):** Every table (`profiles`, `sessions`, `bankroll_accounts`, `bankroll_transactions`, `goals`, `social_posts`, `social_comments`, `social_kudos`, `social_follows`) enforces `auth.uid()` ownership policies and `ON DELETE CASCADE` foreign keys.
- **Tamper-Resistant Ledger Triggers & RPCs:**
  - `trg_protect_bankroll_balance` (`protect_bankroll_balance()`) blocks unauthorized client-side mutations to `bankroll_accounts.balance`.
  - Atomic `SECURITY DEFINER` RPCs (`record_bankroll_transaction`, `record_bankroll_transfer`, `reconcile_user_account_balances`, `get_player_public_stats`, `get_community_leaderboard`, `handle_new_user`) run with locked `SET search_path`.
- **Authentication & HTTP Security Headers:**
  - Google OAuth 2.0 PKCE authentication via `@supabase/ssr` and Next.js proxy session refresh (`src/proxy.ts`, `/auth/callback`).
  - Hardened headers configured in [`next.config.ts`](next.config.ts): `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `poweredByHeader: false`.
- **GDPR & ePrivacy Compliance:**
  - Zero third-party analytics, advertising, or profiling trackers; only strictly technical auth cookies (`sb-*-auth-token`) and local UI storage keys are used (documented in [`/privacy`](src/app/privacy/page.tsx)).
  - Self-service Right to Erasure (`DELETE /api/user/delete`) deletes the user via Supabase Admin API, cascades across all 9 database tables, clears browser storage, and expires all `sb-*` SSR cookies.

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework** | Next.js `^16.4.5` (App Router), React `19.2.4`, TypeScript `^5` |
| **State Management** | Zustand `^5.0.14` |
| **Data Visualization** | Chart.js `^4.5.1`, react-chartjs-2 `^5.3.1` |
| **Backend & Auth** | Supabase PostgreSQL, Row-Level Security, `@supabase/ssr ^0.10.3`, `@supabase/supabase-js ^2.107.0` |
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

1. Run the schema in [`supabase_schema.sql`](supabase_schema.sql) inside your Supabase SQL Editor to create all 9 tables, RLS policies, triggers, and RPC functions.
2. Enable **Google OAuth** in **Supabase Dashboard -> Authentication -> Providers -> Google** and whitelist your callback redirect URL (e.g. `http://localhost:3000/auth/callback` and `http://localhost:3000/`).

### 4. Available Scripts

```bash
npm run dev         # Start local Next.js development server
npm run typecheck   # Run TypeScript compiler verification (tsc --noEmit)
npm run lint        # Run ESLint checks
npm run build       # Build production bundle
npm start           # Start production server
```
