'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { I18nProvider, useI18n, getStoredLocale, clearStoredLocale } from '@/i18n';
import { ToastProvider } from '@/components/ui/Toast';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/lib/supabase';
import LoginPage from '@/app/login/page';
import { Loader2, RefreshCw } from 'lucide-react';
import type { AppSettings, Locale } from '@/types';

// Stores and services
import { useProfileStore } from '@/stores/profile-store';
import { useSessionStore } from '@/stores/session-store';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useSocialStore } from '@/stores/social-store';
import { useGoalsStore } from '@/stores/goals-store';
import { useSettingsStore } from '@/stores/settings-store';

import { profileService } from '@/lib/services/profile-service';
import { sessionService } from '@/lib/services/session-service';
import { bankrollService } from '@/lib/services/bankroll-service';
import { socialService } from '@/lib/services/social-service';
import { goalsService } from '@/lib/services/goals-service';
import { demoService } from '@/lib/services/demo-service';
import { subscribeCrossTabSync } from '@/lib/cross-tab-sync';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <I18nProvider>
        <RootContent>{children}</RootContent>
      </I18nProvider>
    </ToastProvider>
  );
}

/** Routes that must be accessible without authentication (GDPR, legal). */
const LEGAL_ROUTES = ['/privacy', '/terms'];

/** Authenticated application routes (unknown routes fall through cleanly to NotFound). */
const APP_ROUTES = [
  '/',
  '/bankroll',
  '/sessions',
  '/analytics',
  '/social',
  '/profile',
  '/goals',
  '/settings',
];

function clearDemoSessionStorage(): void {
  if (typeof window === 'undefined') return;
  const sessionKeys: string[] = [];
  for (let i = 0; i < window.sessionStorage.length; i++) {
    const key = window.sessionStorage.key(i);
    if (key && key.startsWith('grindhub_demo_welcome_seen_')) {
      sessionKeys.push(key);
    }
  }
  sessionKeys.forEach((key) => window.sessionStorage.removeItem(key));

  const localKeys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith('grindhub_demo_welcome_seen_')) {
      localKeys.push(key);
    }
  }
  localKeys.forEach((key) => window.localStorage.removeItem(key));
}

/**
 * Seamlessly migrates any legacy `@supabase/supabase-js` localStorage session
 * into `@supabase/ssr` cookies on first load so returning users remain signed in,
 * and validates the session against `supabase.auth.getUser()` to clear stale tokens.
 */
async function resolveInitialSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (!userErr && userData.user) {
      return data.session;
    }
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return null;
  }

  if (typeof window !== 'undefined') {
    const legacyKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        legacyKeys.push(key);
      }
    }

    for (const key of legacyKeys) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed?.access_token && parsed?.refresh_token) {
          const { data: migrated } = await supabase.auth.setSession({
            access_token: parsed.access_token,
            refresh_token: parsed.refresh_token,
          });
          window.localStorage.removeItem(key);
          if (migrated.session) return migrated.session;
        }
      } catch {
        // Ignore malformed legacy storage entries
      }
    }
  }

  return null;
}

function RootContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, setLocale } = useI18n();
  const [session, setSession] = useState<import('@supabase/supabase-js').Session | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const activeUserIdRef = useRef<string | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const tErrorsRef = useRef({
    profileInitError: t.errors.profileInitError,
    serverSyncError: t.errors.serverSyncError,
  });

  useEffect(() => {
    tErrorsRef.current = {
      profileInitError: t.errors.profileInitError,
      serverSyncError: t.errors.serverSyncError,
    };
  }, [t.errors.profileInitError, t.errors.serverSyncError]);

  // Store setters
  const setupProfile = useProfileStore((s) => s.setupProfile);
  const setPlayers = useProfileStore((s) => s.setPlayers);
  const setSessions = useSessionStore((s) => s.setSessions);
  const setAccounts = useBankrollStore((s) => s.setAccounts);
  const setTransactions = useBankrollStore((s) => s.setTransactions);
  const setPosts = useSocialStore((s) => s.setPosts);
  const setFollowing = useSocialStore((s) => s.setFollowing);
  const setFollowersCount = useSocialStore((s) => s.setFollowersCount);
  const setLeaderboard = useSocialStore((s) => s.setLeaderboard);
  const resetSocialState = useSocialStore((s) => s.resetSocialState);
  const setGoals = useGoalsStore((s) => s.setGoals);
  const setAchievements = useGoalsStore((s) => s.setAchievements);
  const resetGoalsRuntimeState = useGoalsStore((s) => s.resetGoalsRuntimeState);
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);
  const resetSettings = useSettingsStore((s) => s.resetSettings);

  const clearAllClientStores = useCallback(
    (options?: { preserveLocale?: boolean }) => {
      setupProfile(null);
      setSessions([]);
      setAccounts([]);
      setTransactions([]);
      resetSocialState();
      resetGoalsRuntimeState();
      setPlayers([]);
      resetSettings();
      if (!options?.preserveLocale) {
        clearStoredLocale();
      }
      clearDemoSessionStorage();
    },
    [
      setupProfile,
      setSessions,
      setAccounts,
      setTransactions,
      resetSocialState,
      resetGoalsRuntimeState,
      setPlayers,
      resetSettings,
    ],
  );

  useEffect(() => {
    let active = true;

    if (typeof window !== 'undefined') {
      // Remove legacy cross-account achievement cache if present
      window.localStorage.removeItem('goals-storage');
    }

    resolveInitialSession()
      .then((resolvedSession) => {
        if (!active) return;
        activeUserIdRef.current = resolvedSession?.user?.id ?? null;
        setSession(resolvedSession);
        setLoadingAuth(false);

        if (typeof window !== 'undefined' && window.location.hash.includes('access_token')) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      })
      .catch((err) => {
        console.error('Failed to resolve initial auth session:', err);
        if (!active) return;
        setSession(null);
        setLoadingAuth(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;

      const prevUid = activeUserIdRef.current;
      const nextUid = nextSession?.user?.id ?? null;
      activeUserIdRef.current = nextUid;

      setSession(nextSession);
      setLoadingAuth(false);

      if (!nextUid) {
        loadedUserIdRef.current = null;
        setLoadedUserId(null);
        setLoadError(null);
        clearAllClientStores();
      } else if (prevUid && prevUid !== nextUid) {
        // Direct account switch without an intervening SIGNED_OUT event
        loadedUserIdRef.current = null;
        setLoadedUserId(null);
        setLoadError(null);
        clearAllClientStores();
      }

      if (nextSession && typeof window !== 'undefined' && window.location.hash.includes('access_token')) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [clearAllClientStores]);

  useEffect(() => {
    let cancelled = false;

    async function loadData(userId: string) {
      setLoadError(null);
      const preLoginLocale = getStoredLocale();

      try {
        // Ensure trigger-created profile & user_private_config exist
        let profile = null;
        let retries = 3;
        while (!profile && retries > 0 && !cancelled) {
          profile = await profileService.getOwnProfile(userId);
          if (!profile && !cancelled) {
            await new Promise((r) => setTimeout(r, 500));
            retries--;
          }
        }
        if (cancelled) return;
        if (!profile) {
          throw new Error(tErrorsRef.current.profileInitError);
        }

        // Core blocking load: ONLY the user's own profile, sessions, bankroll, and goals
        const [initialSessions, initialAccounts, initialTransactions, initialGoals] =
          await Promise.all([
            sessionService.fetchSessions(userId),
            bankrollService.fetchAccounts(userId),
            bankrollService.fetchTransactions(userId),
            goalsService.fetchGoals(userId),
          ]);

        if (cancelled) return;

        let sessionsData = initialSessions;
        let accounts = initialAccounts;
        let transactions = initialTransactions;
        let goals = initialGoals;
        let wasUninitialized = false;

        // Atomic, idempotent Demo Mode seeding for brand-new users
        if (
          (!profile.demoStatus || profile.demoStatus === 'uninitialized') &&
          sessionsData.length === 0 &&
          accounts.length === 0
        ) {
          wasUninitialized = true;
          const seedLocale: Locale =
            preLoginLocale ?? useSettingsStore.getState().settings?.locale ?? 'en';

          await demoService.seedDemoData(seedLocale);
          if (cancelled) return;

          const [seededProfile, seededSessions, seededAccounts, seededTransactions, seededGoals] =
            await Promise.all([
              profileService.getOwnProfile(userId),
              sessionService.fetchSessions(userId),
              bankrollService.fetchAccounts(userId),
              bankrollService.fetchTransactions(userId),
              goalsService.fetchGoals(userId),
            ]);
          if (cancelled) return;

          if (seededProfile) profile = seededProfile;
          sessionsData = seededSessions;
          accounts = seededAccounts;
          transactions = seededTransactions;
          goals = seededGoals;
        }

        if (cancelled) return;

        // Resolve preferences cleanly — preserve pre-login locale choice on brand-new signup
        const effectivePrefs: Partial<AppSettings> = {
          ...(profile.preferences || {}),
        };
        if (wasUninitialized && preLoginLocale && effectivePrefs.locale !== preLoginLocale) {
          effectivePrefs.locale = preLoginLocale;
          void profileService
            .updateProfile(userId, { preferences: effectivePrefs })
            .catch(console.error);
        }

        const effectiveLocale: Locale =
          effectivePrefs.locale === 'it' || effectivePrefs.locale === 'en'
            ? effectivePrefs.locale
            : 'en';

        profile = {
          ...profile,
          preferences: effectivePrefs,
        };

        setupProfile(profile);
        hydrateSettings(effectivePrefs);
        setLocale(effectiveLocale);

        // Strict per-account achievements using real server timestamps (never fabricating joinedAt)
        const achievementDates = profile.achievementDates || {};
        const dbAchievements = (profile.achievements || []).map((achId) => ({
          id: achId,
          unlockedAt: achievementDates[achId] || '',
        }));
        setAchievements(dbAchievements);

        setSessions(sessionsData);
        setAccounts(accounts);
        setTransactions(transactions);
        setGoals(goals);

        loadedUserIdRef.current = userId;
        setLoadedUserId(userId);

        if (typeof window !== 'undefined') {
          try {
            const acceptedAt = window.localStorage.getItem('grindhub-legal-accepted-at');
            if (acceptedAt) {
              window.localStorage.removeItem('grindhub-legal-accepted-at');
              void profileService.recordLegalAcceptance(userId, acceptedAt);
            }
          } catch {
            // Ignore storage errors
          }
        }

        // Post-hydration non-blocking evaluation & background social warm-up
        // (isolated so social/leaderboard latency or errors never block core app access)
        void useGoalsStore.getState().evaluateActiveGoals(sessionsData).catch(console.error);
        if (profile.demoStatus === 'cleared' && sessionsData.length > 0) {
          void useGoalsStore
            .getState()
            .checkAchievements(useSessionStore.getState().getStats(sessionsData))
            .catch(console.error);
        }

        void Promise.allSettled([
          socialService.fetchFeed('global', null, 20, userId),
          socialService.fetchFollowing(userId),
          socialService.fetchFollowersCount(userId),
          socialService.fetchCommunityLeaderboard(),
          profileService.searchPlayers('', userId),
          socialService.fetchBlockedUsers(userId),
        ]).then(([feedRes, followingRes, followersRes, leaderboardRes, playersRes, blockedRes]) => {
          if (cancelled || useProfileStore.getState().profile?.id !== userId) return;

          if (feedRes.status === 'fulfilled') {
            setPosts(feedRes.value.posts, feedRes.value.hasMore);
          } else {
            console.error('Background social feed fetch failed:', feedRes.reason);
          }
          if (followingRes.status === 'fulfilled') {
            setFollowing(followingRes.value);
          } else {
            console.error('Background following fetch failed:', followingRes.reason);
          }
          if (followersRes.status === 'fulfilled') {
            setFollowersCount(followersRes.value);
          } else {
            console.error('Background followers count fetch failed:', followersRes.reason);
          }
          if (leaderboardRes.status === 'fulfilled') {
            setLeaderboard(leaderboardRes.value);
          } else {
            console.error('Background leaderboard fetch failed:', leaderboardRes.reason);
          }
          if (playersRes.status === 'fulfilled') {
            setPlayers(playersRes.value);
          } else {
            console.error('Background player directory fetch failed:', playersRes.reason);
          }
          if (blockedRes.status === 'fulfilled') {
            useSocialStore.setState({ blockedUsers: blockedRes.value });
          }
        });
      } catch (err) {
        console.error('Failed to load initial data', err);
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : tErrorsRef.current.serverSyncError);
        }
      }
    }

    const activeUserId = session?.user?.id || null;
    if (activeUserId && loadedUserIdRef.current !== activeUserId) {
      loadData(activeUserId);
    }

    return () => {
      cancelled = true;
    };
  }, [
    session?.user?.id,
    retryCounter,
    setupProfile,
    hydrateSettings,
    setLocale,
    setSessions,
    setAccounts,
    setTransactions,
    setPosts,
    setFollowing,
    setFollowersCount,
    setLeaderboard,
    setGoals,
    setAchievements,
    setPlayers,
  ]);

  useEffect(() => {
    if (!loadedUserId) return;
    return subscribeCrossTabSync((msg) => {
      if (msg.userId !== loadedUserId || useProfileStore.getState().profile?.id !== loadedUserId) {
        return;
      }
      const scopes = new Set(msg.scopes);

      if (scopes.has('demo_cleared') || scopes.has('profile')) {
        void profileService.getOwnProfile(loadedUserId).then((fresh) => {
          if (!fresh || useProfileStore.getState().profile?.id !== loadedUserId) return;
          setupProfile(fresh);
          if (fresh.preferences) {
            hydrateSettings(fresh.preferences);
            if (fresh.preferences.locale === 'it' || fresh.preferences.locale === 'en') {
              setLocale(fresh.preferences.locale);
            }
          }
          const achDates = fresh.achievementDates || {};
          setAchievements(
            (fresh.achievements || []).map((id) => ({ id, unlockedAt: achDates[id] || '' })),
          );
        }).catch(console.error);
      }

      if (scopes.has('sessions')) {
        void sessionService.fetchSessions(loadedUserId).then((freshSessions) => {
          if (useProfileStore.getState().profile?.id !== loadedUserId) return;
          setSessions(freshSessions);
          void useGoalsStore.getState().evaluateActiveGoals(freshSessions);
        }).catch(console.error);
      }

      if (scopes.has('bankroll')) {
        void Promise.all([
          bankrollService.fetchAccounts(loadedUserId),
          bankrollService.fetchTransactions(loadedUserId),
        ]).then(([freshAccs, freshTxs]) => {
          if (useProfileStore.getState().profile?.id !== loadedUserId) return;
          setAccounts(freshAccs);
          setTransactions(freshTxs);
          void useGoalsStore.getState().evaluateActiveGoals();
        }).catch(console.error);
      }

      if (scopes.has('goals')) {
        void goalsService.fetchGoals(loadedUserId).then((freshGoals) => {
          if (useProfileStore.getState().profile?.id !== loadedUserId) return;
          setGoals(freshGoals);
        }).catch(console.error);
      }

      if (scopes.has('social')) {
        void Promise.allSettled([
          useSocialStore.getState().loadFeed(),
          useSocialStore.getState().loadFollows(loadedUserId),
          useSocialStore.getState().loadLeaderboard(),
          useSocialStore.getState().loadBlockedUsers(loadedUserId),
        ]);
      }

      if (scopes.has('settings')) {
        void useSettingsStore.persist.rehydrate();
      }
    });
  }, [
    loadedUserId,
    setupProfile,
    hydrateSettings,
    setLocale,
    setAchievements,
    setSessions,
    setAccounts,
    setTransactions,
    setGoals,
  ]);

  const isLegalRoute = LEGAL_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  const isLoginRoute = pathname === '/login' || pathname.startsWith('/login/');
  const isKnownAppRoute = APP_ROUTES.some((route) =>
    route === '/' ? pathname === '/' : pathname === route || pathname.startsWith(`${route}/`),
  );

  useEffect(() => {
    if (!loadingAuth && session && isLoginRoute) {
      router.replace('/');
    }
  }, [loadingAuth, session, isLoginRoute, router]);

  if (isLegalRoute) {
    return <>{children}</>;
  }

  if (isLoginRoute && !session) {
    return <>{children}</>;
  }

  // Allow unknown routes (404) to render Next.js not-found cleanly instead of masking as LoginPage
  if (!loadingAuth && !session && !isKnownAppRoute) {
    return <>{children}</>;
  }

  if (loadError && session) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0a0e17',
          color: '#e2e8f0',
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '420px',
            textAlign: 'center',
            background: '#111827',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '16px',
            padding: '28px',
          }}
        >
          <div
            style={{
              fontSize: '1.5rem',
              fontWeight: 800,
              color: '#f87171',
              marginBottom: '8px',
            }}
          >
            {t.errors.syncErrorTitle}
          </div>
          <p style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '20px' }}>
            {loadError}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setRetryCounter((c) => c + 1);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 18px',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #3b82f6, #6366f1)',
                color: '#fff',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={16} />
              {t.errors.retryBtn}
            </button>
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: '1px solid #334155',
                background: 'transparent',
                color: '#94a3b8',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t.errors.signOutBtn}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loadingAuth || (session && (loadedUserId !== session.user.id || isLoginRoute))) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0a0e17',
          color: '#94a3b8',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: '2rem',
              fontWeight: 800,
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              marginBottom: '8px',
            }}
          >
            GrindHub
          </div>
          <Loader2 size={32} style={{ margin: '0 auto', animation: 'spin 1s linear infinite' }} />
          <div style={{ fontSize: '0.875rem', marginTop: '16px' }}>{t.errors.syncingData}</div>
        </div>
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return <AppLayout>{children}</AppLayout>;
}
