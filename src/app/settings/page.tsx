'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  Settings,
  User,
  Shield,
  Globe,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  FileJson,
  X,
  Trash2,
  ExternalLink,
  Cookie,
  RotateCcw,
  Ban,
  ShieldCheck,
} from 'lucide-react';
import { useSettingsStore } from '@/stores/settings-store';
import { useProfileStore } from '@/stores/profile-store';
import { useSessionStore } from '@/stores/session-store';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useGoalsStore } from '@/stores/goals-store';
import { useSocialStore } from '@/stores/social-store';
import { socialService } from '@/lib/services/social-service';
import { profileService } from '@/lib/services/profile-service';
import { exportBankrollLedgerCsv, exportSessionsCsv } from '@/lib/exports';
import { useI18n } from '@/i18n';
import { cn, platformLabels, downloadJson } from '@/lib/utils';
import { Avatar } from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import type { Currency, AppSettings, Platform, GameType, Locale, PlayerProfile } from '@/types';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import styles from './page.module.css';

const PRESET_AVATARS = [
  '', // Default initials
  '/avatars/spade-neon.svg',
  '/avatars/diamond-cyan.svg',
  '/avatars/club-emerald.svg',
  '/avatars/heart-crimson.svg',
  '/avatars/crown-gold.svg',
  '/avatars/shark-pro.svg',
  '/avatars/icm-bot.svg',
  '/avatars/bounty-hunter.svg',
  '/avatars/final-table.svg',
  '/avatars/deep-stack.svg',
  '/avatars/solver-ace.svg',
  '/avatars/high-roller.svg',
];

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;

function pickEditableProfile(p: PlayerProfile | null) {
  if (!p) return null;
  return {
    username: p.username ?? '',
    displayName: p.displayName ?? '',
    bio: p.bio ?? '',
    country: p.country ?? '',
    yearsPlaying: p.yearsPlaying ?? 0,
    primaryGameType: p.primaryGameType || 'mtt',
    preferredStakes: p.preferredStakes ?? '',
    avatar: p.avatar ?? '',
    platforms: p.platforms ?? [],
    isDiscoverable: p.isDiscoverable ?? true,
    privacy: p.privacy,
  };
}

/**
 * SettingsPage — Application preferences, profile editing, GDPR exports, and account management.
 */
export default function SettingsPage() {
  const { t, locale, setLocale, formatMessage } = useI18n();
  const { toast } = useToast();
  const router = useRouter();

  const settings = useSettingsStore((s) => s.settings);
  const setLocalSettingsOnly = useSettingsStore((s) => s.setLocalSettingsOnly);

  const profile = useProfileStore((s) => s.profile);
  const updateProfile = useProfileStore((s) => s.updateProfile);

  const sessions = useSessionStore((s) => s.sessions);
  const accounts = useBankrollStore((s) => s.accounts);
  const transactions = useBankrollStore((s) => s.transactions);
  const goals = useGoalsStore((s) => s.goals);
  const blockedUsers = useSocialStore((s) => s.blockedUsers);
  const loadBlockedUsers = useSocialStore((s) => s.loadBlockedUsers);
  const unblockUser = useSocialStore((s) => s.unblockUser);

  const [activeTab, setActiveTab] = useState<'general' | 'profile' | 'privacy'>('general');
  const [localSettings, setLocalSettings] = useState<AppSettings>({
    ...settings,
    locale: locale || settings.locale || 'en',
  });
  const [localProfile, setLocalProfile] = useState(profile);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [oauthAvatarUrl, setOauthAvatarUrl] = useState<string | null>(null);

  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingJson, setIsExportingJson] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevDemoStatusRef = useRef(profile?.demoStatus);

  // Deletion modal state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const profileChanged =
    JSON.stringify(pickEditableProfile(localProfile)) !==
    JSON.stringify(pickEditableProfile(profile));
  const settingsChanged =
    JSON.stringify(localSettings) !==
    JSON.stringify({ ...settings, locale: locale || settings.locale || 'en' });
  const isDirty = profileChanged || settingsChanged;

  useEffect(() => {
    return () => {
      if (savedTimeoutRef.current) clearTimeout(savedTimeoutRef.current);
    };
  }, []);

  // Load Google OAuth avatar url if available for "Restore Google Photo"
  useEffect(() => {
    let cancelled = false;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (cancelled) return;
        const metaAvatar = data.user?.user_metadata?.avatar_url;
        if (typeof metaAvatar === 'string' && metaAvatar.trim()) {
          setOauthAvatarUrl(metaAvatar.trim());
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Only sync external settings/profile when not dirty (or sync external TopBar locale toggle)
  useEffect(() => {
    if (!isDirty) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLocalSettings({ ...settings, locale: locale || settings.locale || 'en' });
    } else if (locale && localSettings.locale !== locale) {
      setLocalSettings((prev) => ({ ...prev, locale }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, locale]);

  useEffect(() => {
    const demoJustCleared =
      prevDemoStatusRef.current === 'active' && profile?.demoStatus === 'cleared';
    prevDemoStatusRef.current = profile?.demoStatus;

    if (!localProfile || !isDirty) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLocalProfile(profile);
    } else if (profile) {
      // Always sync server-authoritative fields even while dirty so Clear Demo is never undone
      setLocalProfile((prev) =>
        prev
          ? {
              ...prev,
              demoStatus: profile.demoStatus,
              achievements: profile.achievements,
              achievementDates: profile.achievementDates,
              ...(demoJustCleared ? { platforms: [] } : {}),
            }
          : profile
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // Escape & scroll lock for Delete Account Modal
  useEffect(() => {
    if (!showDeleteModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setShowDeleteModal(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showDeleteModal, isDeleting]);

  const clearSavedBanner = useCallback(() => {
    if (savedTimeoutRef.current) {
      clearTimeout(savedTimeoutRef.current);
      savedTimeoutRef.current = null;
    }
    setIsSaved(false);
  }, []);

  const handleDiscardChanges = useCallback(() => {
    clearSavedBanner();
    setLocalProfile(profile);
    setLocalSettings({ ...settings, locale: locale || settings.locale || 'en' });
    setUsernameError(null);
  }, [clearSavedBanner, profile, settings, locale]);

  const handleUsernameChange = (raw: string) => {
    clearSavedBanner();
    const cleaned = raw.replace(/\s+/g, '').replace(/^@/, '');
    setLocalProfile((p) => (p ? { ...p, username: cleaned } : p));
    if (!cleaned || !USERNAME_REGEX.test(cleaned)) {
      setUsernameError(t.settings.invalidUsernameErr);
    } else {
      setUsernameError(null);
    }
  };

  const handleSave = async () => {
    if (!localProfile || isSaving) return;

    const normalizedUsername = (localProfile.username || '').trim().replace(/^@/, '');
    if (!USERNAME_REGEX.test(normalizedUsername)) {
      setUsernameError(t.settings.invalidUsernameErr);
      toast.error(t.settings.invalidUsernameErr);
      return;
    }

    const years = Number(localProfile.yearsPlaying ?? 0);
    if (!Number.isFinite(years) || years < 0 || years > 100) {
      toast.error(t.settings.yearsRangeError);
      return;
    }

    const currencyChanged =
      Boolean(localSettings.currency) && localSettings.currency !== settings.currency;
    if (currencyChanged && typeof window !== 'undefined') {
      const confirmed = window.confirm(t.settings.currencyFxWarning);
      if (!confirmed) return;
    }

    setIsSaving(true);
    const privacyChanged =
      JSON.stringify(localProfile.privacy) !== JSON.stringify(profile?.privacy);
    const discoverableChanged =
      (localProfile.isDiscoverable ?? true) !== (profile?.isDiscoverable ?? true);

    try {
      const profileUpdatePayload: Partial<PlayerProfile> = {
        username: normalizedUsername,
        displayName: localProfile.displayName.trim() || normalizedUsername,
        country: localProfile.country.trim(),
        bio: localProfile.bio.trim(),
        privacy: localProfile.privacy,
        isDiscoverable: localProfile.isDiscoverable ?? true,
        avatar: localProfile.avatar,
        yearsPlaying: Math.round(years),
        primaryGameType: localProfile.primaryGameType || 'mtt',
        preferredStakes: localProfile.preferredStakes || '',
        platforms: localProfile.platforms,
        preferences: localSettings,
        displayCurrency: localSettings.currency,
      };

      const syncCurrencyOpt = currencyChanged ? { syncAccountsCurrency: localSettings.currency } : undefined;

      try {
        await updateProfile(localProfile.id, profileUpdatePayload, syncCurrencyOpt);
      } catch (profileErr) {
        const pgErr = profileErr as { code?: string; message?: string } | null;
        const isAvatarCheckErr =
          pgErr?.code === '23514' &&
          typeof pgErr?.message === 'string' &&
          pgErr.message.includes('chk_profiles_avatar_url');

        if (isAvatarCheckErr && localProfile.avatar.startsWith('/avatars/')) {
          const { avatar: _omittedAvatar, ...restPayload } = profileUpdatePayload;
          void _omittedAvatar;
          await updateProfile(localProfile.id, restPayload, syncCurrencyOpt);
          toast.error(
            locale === 'it'
              ? 'Impostazioni salvate, ma per abilitare i nuovi avatar locali esegui la migrazione SQL 20261126040000.'
              : 'Settings saved, but run migration 20261126040000 in Supabase SQL Editor to enable local preset avatars.',
          );
        } else {
          throw profileErr;
        }
      }

      if (settingsChanged) {
        setLocalSettingsOnly(localSettings);
        if (localSettings.locale && localSettings.locale !== locale) {
          setLocale(localSettings.locale as Locale);
        }
      }

      if (privacyChanged || discoverableChanged || currencyChanged) {
        void Promise.allSettled([
          useSocialStore.getState().loadFeed(),
          useSocialStore.getState().loadLeaderboard(),
          profileService.searchPlayers('', localProfile.id).then((players) => {
            useProfileStore.getState().setPlayers(players);
          }),
        ]);
      }

      // Explicitly sync form drafts with committed store state so sticky save bar never loops
      const savedProfile = useProfileStore.getState().profile;
      const savedSettings = useSettingsStore.getState().settings;
      if (savedProfile) {
        setLocalProfile(savedProfile);
      }
      setLocalSettings({
        ...savedSettings,
        locale: (localSettings.locale as Locale) || savedSettings.locale || 'en',
      });

      clearSavedBanner();
      setIsSaved(true);
      toast.success(t.settings.savedToast);
      savedTimeoutRef.current = setTimeout(() => setIsSaved(false), 3000);
    } catch (err) {
      console.error('Failed to save settings:', err);
      const pgErr = err as { code?: string; message?: string } | null;
      const isUsernameConstraintErr =
        pgErr?.code === '23505' ||
        (pgErr?.code === '23514' &&
          typeof pgErr?.message === 'string' &&
          pgErr.message.includes('chk_profiles_reserved_username')) ||
        (typeof pgErr?.message === 'string' &&
          (pgErr.message.includes('idx_profiles_username_lower') ||
            pgErr.message.includes('profiles_username_key') ||
            pgErr.message.includes('chk_profiles_reserved_username') ||
            pgErr.message.toLowerCase().includes('duplicate key')));
      if (isUsernameConstraintErr) {
        setUsernameError(t.settings.saveErrorToast);
        toast.error(t.settings.saveErrorToast);
      } else {
        toast.error(t.settings.saveGenericError);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSettingChange = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    clearSavedBanner();
    setLocalSettings((prev) => ({ ...prev, [key]: value }));
  };

  // ── GDPR Portability Exports (unified builders) ──
  const handleExportSessionsCsv = useCallback(() => {
    exportSessionsCsv(sessions, locale, localSettings.currency || settings.currency || 'EUR');
    toast.success(t.settings.exportSuccess);
  }, [sessions, locale, localSettings.currency, settings.currency, toast, t.settings.exportSuccess]);

  const handleExportBankrollCsv = useCallback(() => {
    exportBankrollLedgerCsv(
      accounts,
      transactions,
      locale,
      localSettings.currency || settings.currency || 'EUR',
    );
    toast.success(t.settings.exportSuccess);
  }, [
    accounts,
    transactions,
    locale,
    localSettings.currency,
    settings.currency,
    toast,
    t.settings.exportSuccess,
  ]);

  const handleExportFullJson = useCallback(async () => {
    if (isExportingJson) return;
    setIsExportingJson(true);
    try {
      const [socialExport, authUserRes] = await Promise.all([
        profile?.id ? socialService.fetchUserSocialExport(profile.id) : Promise.resolve(null),
        supabase.auth.getUser(),
      ]);
      const payload = {
        exportDate: new Date().toISOString(),
        platformVersion: 'GrindHub v2.0 Production',
        authEmail: authUserRes.data.user?.email ?? null,
        profile,
        settings,
        sessions,
        bankrollAccounts: accounts,
        bankrollTransactions: transactions,
        goals,
        socialPosts: socialExport?.posts || [],
        socialComments: socialExport?.comments || [],
        socialKudos: socialExport?.kudos || [],
        socialFollows: socialExport?.following || [],
        blockedUsers: socialExport?.blockedUsers || blockedUsers,
      };

      downloadJson(`grindhub-complete-backup-${format(new Date(), 'yyyy-MM-dd')}.json`, payload);
      toast.success(t.settings.exportSuccess);
    } catch (err) {
      console.error('Failed to export full JSON backup:', err);
      toast.error(t.common.error);
    } finally {
      setIsExportingJson(false);
    }
  }, [
    isExportingJson,
    profile,
    settings,
    sessions,
    accounts,
    transactions,
    goals,
    blockedUsers,
    toast,
    t.settings.exportSuccess,
    t.common.error,
  ]);

  // ── Account Deletion ──
  const expectedConfirmation = t.settings.confirmWord;
  const isDeleteConfirmed =
    deleteConfirmInput.trim().toUpperCase() === expectedConfirmation.toUpperCase();

  const executeDeleteAccount = async () => {
    if (!isDeleteConfirmed || isDeleting) return;

    setIsDeleting(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Not authenticated');

      const res = await fetch('/api/user/delete', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (!res.ok) {
        throw new Error(t.settings.deleteServerErr);
      }

      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore post-deletion signOut errors because server already deleted the user
      }
      useSessionStore.getState().setSessions([]);
      useBankrollStore.getState().setAccounts([]);
      useBankrollStore.getState().setTransactions([]);
      useGoalsStore.getState().setGoals([]);
      useGoalsStore.getState().setAchievements([]);
      useSocialStore.getState().resetSocialState();
      useProfileStore.getState().setupProfile(null);
      useProfileStore.getState().setPlayers([]);
      useSettingsStore.getState().resetSettings();
      if (typeof window !== 'undefined') {
        window.localStorage.clear();
        window.sessionStorage.clear();
      }
      setShowDeleteModal(false);
      toast.info(t.settings.deleteSuccessToast);
      router.push('/login');
    } catch (err) {
      console.error('Account deletion error:', err);
      toast.error(t.settings.deleteErrorToast);
      setIsDeleting(false);
    }
  };

  if (!localProfile) {
    return (
      <div
        className="page-container"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '40vh',
          color: 'var(--text-muted)',
        }}
      >
        {t.common.loading}
      </div>
    );
  }

  const currencySymbol =
    localSettings.currency === 'USD' ? '$' : localSettings.currency === 'GBP' ? '£' : '€';

  const stickySaveBarNode =
    typeof document !== 'undefined' && (isDirty || isSaved)
      ? createPortal(
          isDirty && !isSaved ? (
            <div className={styles.stickySaveBar}>
              <div className={styles.stickySaveBarText}>
                <AlertTriangle size={18} color="var(--accent-gold)" />
                <span>{t.settings.unsavedChanges}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleDiscardChanges}
                  disabled={isSaving}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-primary)',
                    color: 'var(--text-secondary)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t.settings.discardChanges}
                </button>
                <button
                  type="button"
                  className={styles.saveBtn}
                  onClick={handleSave}
                  disabled={isSaving || !!usernameError}
                >
                  {isSaving ? t.settings.savingBtn : t.settings.saveChangesBtn}
                </button>
              </div>
            </div>
          ) : (
            <div
              className={styles.stickySaveBar}
              style={{
                background: 'rgba(16, 185, 129, 0.95)',
                borderColor: 'var(--accent-green)',
              }}
            >
              <div className={styles.stickySaveBarText} style={{ color: '#fff' }}>
                <CheckCircle2 size={18} />
                <span>{t.settings.savedToast}</span>
              </div>
            </div>
          ),
          document.body
        )
      : null;

  const deleteModalNode =
    showDeleteModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className={styles.deleteModalOverlay}
            onClick={() => {
              if (!isDeleting) setShowDeleteModal(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={t.settings.deleteModalTitle}
          >
            <div
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                borderRadius: 'var(--radius-lg)',
                maxWidth: '460px',
                width: '100%',
                padding: '24px',
                boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '16px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    color: 'var(--accent-red)',
                  }}
                >
                  <AlertTriangle size={22} />
                  <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                    {t.settings.deleteModalTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setShowDeleteModal(false)}
                  aria-label={t.common.closeModal}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <p
                style={{
                  fontSize: '13px',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.5,
                  marginBottom: '16px',
                }}
              >
                {t.settings.deleteModalWarning}
              </p>

              <div style={{ marginBottom: '20px' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: '8px',
                  }}
                >
                  {t.settings.typeToConfirm}{' '}
                  <strong style={{ color: 'var(--accent-red)', letterSpacing: '1px' }}>
                    {expectedConfirmation}
                  </strong>
                </label>
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder={expectedConfirmation}
                  className={styles.deleteConfirmInput}
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setShowDeleteModal(false)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '13px',
                    background: 'var(--bg-glass)',
                    border: '1px solid var(--border-primary)',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={executeDeleteAccount}
                  disabled={!isDeleteConfirmed || isDeleting}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 18px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '13px',
                    fontWeight: 600,
                    background: isDeleteConfirmed
                      ? 'var(--accent-red)'
                      : 'rgba(239, 68, 68, 0.2)',
                    color: isDeleteConfirmed ? '#fff' : 'rgba(255, 255, 255, 0.4)',
                    border: 'none',
                    cursor: isDeleteConfirmed && !isDeleting ? 'pointer' : 'not-allowed',
                  }}
                >
                  <Trash2 size={14} />
                  {isDeleting ? t.settings.deletingBtn : t.settings.deleteAccountBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="page-container">
      <div className="page-header">
        <div className={styles.headerTitle}>
          <Settings size={28} className={styles.titleIcon} />
          <h1 className="page-title">{t.settings.title}</h1>
        </div>
      </div>

      <div className={styles.layout}>
        {/* Sidebar Nav */}
        <div className={styles.navSidebar}>
          <button
            type="button"
            className={cn(styles.navBtn, activeTab === 'general' && styles.activeNav)}
            onClick={() => setActiveTab('general')}
          >
            <Globe size={18} /> {t.settings.general}
          </button>
          <button
            type="button"
            className={cn(styles.navBtn, activeTab === 'profile' && styles.activeNav)}
            onClick={() => setActiveTab('profile')}
          >
            <User size={18} /> {t.settings.profile}
          </button>
          <button
            type="button"
            className={cn(styles.navBtn, activeTab === 'privacy' && styles.activeNav)}
            onClick={() => setActiveTab('privacy')}
          >
            <Shield size={18} /> {t.settings.privacy}
          </button>
        </div>

        {/* Content Area */}
        <div className={styles.content}>
          {/* General Tab */}
          {activeTab === 'general' && (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>{t.settings.preferencesTitle}</h2>

              <div className={styles.card}>
                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label>{t.settings.currency}</label>
                    <select
                      value={localSettings.currency}
                      onChange={(e) =>
                        handleSettingChange('currency', e.target.value as Currency)
                      }
                    >
                      <option value="EUR">Euro (€)</option>
                      <option value="USD">US Dollar ($)</option>
                      <option value="GBP">British Pound (£)</option>
                    </select>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {t.settings.currencyNote}
                    </span>
                  </div>
                  <div className={styles.formGroup}>
                    <label>{t.settings.language}</label>
                    <select
                      value={localSettings.locale || 'en'}
                      onChange={(e) => handleSettingChange('locale', e.target.value as Locale)}
                    >
                      <option value="en">English (EN)</option>
                      <option value="it">Italiano (IT)</option>
                    </select>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {t.settings.languageDesc}
                    </span>
                  </div>
                </div>

                <div className={styles.formRow} style={{ marginTop: '16px' }}>
                  <div className={styles.formGroup}>
                    <label>{t.settings.defaultPlatform}</label>
                    <select
                      value={localSettings.defaultPlatform || 'pokerstars'}
                      onChange={(e) =>
                        handleSettingChange('defaultPlatform', e.target.value as Platform)
                      }
                    >
                      {Object.entries(platformLabels).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.autoShareTitle}</span>
                    <span className={styles.toggleDesc}>{t.settings.autoShareDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localSettings.autoShareSessions}
                      onChange={(e) =>
                        handleSettingChange('autoShareSessions', e.target.checked)
                      }
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>
              </div>

              {/* Data Portability (GDPR Art. 20) */}
              <h2 className={styles.sectionTitle} style={{ marginTop: '2rem' }}>
                {t.settings.gdprDataTitle}
              </h2>
              <div className={styles.card}>
                <p
                  style={{
                    fontSize: '13px',
                    color: 'var(--text-secondary)',
                    marginBottom: '16px',
                  }}
                >
                  {t.settings.gdprDataDesc}
                </p>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleExportSessionsCsv}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 16px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '13px',
                      fontWeight: 600,
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border-primary)',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FileSpreadsheet size={16} className="text-blue" />
                    {t.settings.exportSessionsCsv}
                  </button>

                  <button
                    type="button"
                    onClick={handleExportBankrollCsv}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 16px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '13px',
                      fontWeight: 600,
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border-primary)',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FileSpreadsheet size={16} className="text-green" />
                    {t.settings.exportBankrollCsv}
                  </button>

                  <button
                    type="button"
                    disabled={isExportingJson}
                    onClick={handleExportFullJson}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 16px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '13px',
                      fontWeight: 600,
                      background: 'var(--accent-purple-bg)',
                      border: '1px solid var(--accent-purple)',
                      color: 'var(--accent-purple)',
                      cursor: isExportingJson ? 'wait' : 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <FileJson size={16} />
                    {isExportingJson ? t.settings.exportingJson : t.settings.exportFullJson}
                  </button>
                </div>

                <p
                  style={{
                    fontSize: '12px',
                    color: 'var(--text-muted)',
                    marginTop: '14px',
                    lineHeight: 1.5,
                  }}
                >
                  {t.settings.exportLegalDisclaimer}
                </p>
              </div>
            </div>
          )}

          {/* Profile Tab */}
          {activeTab === 'profile' && (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>{t.settings.profileInfoTitle}</h2>

              <div className={styles.card}>
                <div className={styles.avatarSection}>
                  <Avatar
                    name={localProfile.displayName}
                    src={localProfile.avatar}
                    size="xl"
                    showBorder
                  />
                  <div className={styles.avatarInfo}>
                    <span className={styles.avatarLabel}>@{localProfile.username}</span>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={styles.uploadBtn}
                        onClick={() => setShowAvatarPicker(!showAvatarPicker)}
                      >
                        {t.settings.changeAvatar}
                      </button>
                      {oauthAvatarUrl && localProfile.avatar !== oauthAvatarUrl && (
                        <button
                          type="button"
                          className={styles.uploadBtn}
                          onClick={() => {
                            clearSavedBanner();
                            setLocalProfile((p) => (p ? { ...p, avatar: oauthAvatarUrl } : p));
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <RotateCcw size={13} /> {t.settings.restoreGoogleAvatar}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {showAvatarPicker && (
                  <div className={styles.avatarPickerGrid}>
                    {PRESET_AVATARS.map((url, i) => (
                      <button
                        type="button"
                        key={i}
                        aria-label={`Avatar ${i + 1}`}
                        style={{
                          cursor: 'pointer',
                          borderRadius: '50%',
                          overflow: 'hidden',
                          padding: 0,
                          background: 'transparent',
                          border:
                            localProfile.avatar === url
                              ? '2px solid var(--accent-blue)'
                              : '2px solid transparent',
                          transition: 'all 0.2s',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        onClick={() => {
                          clearSavedBanner();
                          setLocalProfile((p) => (p ? { ...p, avatar: url } : p));
                          setShowAvatarPicker(false);
                        }}
                      >
                        <Avatar name={localProfile.displayName} src={url} size="lg" />
                      </button>
                    ))}
                  </div>
                )}

                <div className={styles.divider} />

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label>{t.settings.displayNameLabel}</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={localProfile.displayName}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p ? { ...p, displayName: e.target.value } : p
                        );
                      }}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label>{t.settings.usernameLabel}</label>
                    <input
                      type="text"
                      maxLength={30}
                      value={localProfile.username || ''}
                      onChange={(e) => handleUsernameChange(e.target.value)}
                      placeholder={t.settings.usernamePlaceholder}
                    />
                    {usernameError ? (
                      <span
                        style={{
                          fontSize: '11px',
                          color: 'var(--accent-red)',
                          marginTop: '4px',
                        }}
                      >
                        {usernameError}
                      </span>
                    ) : (
                      <span
                        style={{
                          fontSize: '11px',
                          color: 'var(--text-muted)',
                          marginTop: '4px',
                        }}
                      >
                        {t.settings.usernameHint}
                      </span>
                    )}
                  </div>
                </div>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label>{t.settings.countryLabel}</label>
                    <input
                      type="text"
                      maxLength={60}
                      value={localProfile.country || ''}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) => (p ? { ...p, country: e.target.value } : p));
                      }}
                      placeholder={t.settings.countryPlaceholder}
                    />
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label>{t.settings.bioLabel}</label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={localProfile.bio || ''}
                    onChange={(e) => {
                      clearSavedBanner();
                      setLocalProfile((p) => (p ? { ...p, bio: e.target.value } : p));
                    }}
                    placeholder={t.settings.bioPlaceholder}
                  />
                </div>

                <div className={styles.divider} />
                <h3 className={styles.subTitle}>{t.settings.gamingProfileTitle}</h3>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label>{t.settings.yearsPlayingLabel}</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={localProfile.yearsPlaying ?? 0}
                      onChange={(e) => {
                        clearSavedBanner();
                        const parsed = parseInt(e.target.value, 10);
                        const clamped = Number.isFinite(parsed)
                          ? Math.min(100, Math.max(0, parsed))
                          : 0;
                        setLocalProfile((p) => (p ? { ...p, yearsPlaying: clamped } : p));
                      }}
                    />
                  </div>

                  <div className={styles.formGroup}>
                    <label>{t.settings.mainGameLabel}</label>
                    <select
                      value={localProfile.primaryGameType || 'mtt'}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p ? { ...p, primaryGameType: e.target.value as GameType } : p
                        );
                      }}
                    >
                      <option value="mtt">{t.settings.gameTypeMtt}</option>
                    </select>
                  </div>
                </div>

                <div className={styles.formRow}>
                  <div className={styles.formGroup}>
                    <label>{t.settings.preferredStakesLabel}</label>
                    <select
                      value={localProfile.preferredStakes || ''}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p ? { ...p, preferredStakes: e.target.value } : p
                        );
                      }}
                    >
                      <option value="">{t.profile.anyStakes}</option>
                      <option value="Micro">
                        {formatMessage('settings.stakesMicro', { sym: currencySymbol })}
                      </option>
                      <option value="Low">
                        {formatMessage('settings.stakesLow', { sym: currencySymbol })}
                      </option>
                      <option value="Mid">
                        {formatMessage('settings.stakesMid', { sym: currencySymbol })}
                      </option>
                      <option value="High">
                        {formatMessage('settings.stakesHigh', { sym: currencySymbol })}
                      </option>
                    </select>
                  </div>
                </div>

                <div className={styles.formGroup}>
                  <label>{t.settings.activeRoomsLabel}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                    {(Object.entries(platformLabels) as [Platform, string][]).map(
                      ([platKey, platLabel]) => {
                        const isSelected = (localProfile.platforms || []).includes(platKey);
                        return (
                          <button
                            key={platKey}
                            type="button"
                            onClick={() => {
                              clearSavedBanner();
                              setLocalProfile((p) => {
                                if (!p) return p;
                                const current = p.platforms || [];
                                const next = current.includes(platKey)
                                  ? current.filter((x) => x !== platKey)
                                  : [...current, platKey];
                                return { ...p, platforms: next };
                              });
                            }}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 'var(--radius-md)',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                              background: isSelected
                                ? 'var(--accent-blue-bg)'
                                : 'var(--bg-tertiary)',
                              color: isSelected
                                ? 'var(--accent-blue)'
                                : 'var(--text-secondary)',
                              border: `1px solid ${
                                isSelected ? 'var(--accent-blue)' : 'var(--border-primary)'
                              }`,
                            }}
                          >
                            {platLabel}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Privacy Tab */}
          {activeTab === 'privacy' && (
            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>{t.settings.privacyVisibilityTitle}</h2>
              <p
                style={{
                  fontSize: '13px',
                  color: 'var(--text-secondary)',
                  marginBottom: '16px',
                }}
              >
                {t.settings.privacyDesc}
              </p>

              <div className={styles.card}>
                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>
                      {t.settings.privacyLabels.showProfit}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.showProfitDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showProfit ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showProfit: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.privacyLabels.showROI}</span>
                    <span className={styles.toggleDesc}>{t.settings.showRoiDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showROI ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showROI: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.privacyLabels.showITM}</span>
                    <span className={styles.toggleDesc}>{t.settings.showItmDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showITM ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showITM: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>
                      {t.settings.privacyLabels.showVolume}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.showVolumeDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showVolume ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showVolume: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>
                      {t.settings.privacyLabels.showAvgBuyIn}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.showAbiDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showAvgBuyIn ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showAvgBuyIn: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>
                      {t.settings.privacyLabels.showHourlyRate}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.showHourlyDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showHourlyRate ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showHourlyRate: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>
                      {t.settings.privacyLabels.showCurrentStreak}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.showStreakDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showCurrentStreak ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showCurrentStreak: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>
                      {t.settings.privacyLabels.showBiggestWin}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.showBiggestWinDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy.showBiggestWin ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, showBiggestWin: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.autoShareGoalsTitle}</span>
                    <span className={styles.toggleDesc}>{t.settings.autoShareGoalsDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.privacy?.autoShareGoals ?? false}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p
                            ? {
                                ...p,
                                privacy: { ...p.privacy, autoShareGoals: e.target.checked },
                              }
                            : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.discoverableTitle}</span>
                    <span className={styles.toggleDesc}>{t.settings.discoverableDesc}</span>
                  </div>
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={localProfile.isDiscoverable ?? true}
                      onChange={(e) => {
                        clearSavedBanner();
                        setLocalProfile((p) =>
                          p ? { ...p, isDiscoverable: e.target.checked } : p
                        );
                      }}
                    />
                    <span className={styles.slider}></span>
                  </label>
                </div>
              </div>

              {/* Blocked Users Management */}
              <h2 className={styles.sectionTitle} style={{ marginTop: '2rem' }}>
                {t.settings.blockedUsersTitle}
              </h2>
              <div className={styles.card}>
                {blockedUsers.length === 0 ? (
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    {t.settings.blockedUsersEmpty}
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {blockedUsers.map((bu) => (
                      <div key={bu.id} className={styles.toggleRow}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                          <Ban size={16} style={{ color: 'var(--accent-red)', flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <span className={styles.toggleLabel}>{bu.displayName}</span>
                            <span className={styles.toggleDesc}>@{bu.username}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await unblockUser(bu.id);
                              toast.success(t.social.unblockedToast);
                              if (profile?.id) {
                                void loadBlockedUsers(profile.id);
                              }
                            } catch (err) {
                              console.error('Failed to unblock user:', err);
                              toast.error(t.social.blockErrorToast);
                            }
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '8px 14px',
                            minHeight: '40px',
                            borderRadius: 'var(--radius-md)',
                            fontSize: '12px',
                            fontWeight: 600,
                            background: 'var(--bg-glass)',
                            border: '1px solid var(--border-primary)',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          <ShieldCheck size={14} />
                          {t.settings.unblockBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Legal, Privacy & Cookie Notice */}
              <h2 className={styles.sectionTitle} style={{ marginTop: '2rem' }}>
                {t.settings.legalSectionTitle}
              </h2>
              <div className={styles.card}>
                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.privacyPolicyTitle}</span>
                    <span className={styles.toggleDesc}>{t.settings.privacyPolicyDesc}</span>
                  </div>
                  <Link
                    href="/privacy"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '12px',
                      fontWeight: 600,
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border-primary)',
                      color: 'var(--text-primary)',
                      textDecoration: 'none',
                      flexShrink: 0,
                    }}
                  >
                    {t.settings.openLink}
                    <ExternalLink size={14} />
                  </Link>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.termsTitle}</span>
                    <span className={styles.toggleDesc}>{t.settings.termsDesc}</span>
                  </div>
                  <Link
                    href="/terms"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '12px',
                      fontWeight: 600,
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border-primary)',
                      color: 'var(--text-primary)',
                      textDecoration: 'none',
                      flexShrink: 0,
                    }}
                  >
                    {t.settings.openLink}
                    <ExternalLink size={14} />
                  </Link>
                </div>

                <div className={styles.divider} />

                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel}>{t.settings.cookieBannerTitle}</span>
                    <span className={styles.toggleDesc}>{t.settings.cookieBannerDesc}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(new Event('grindhub-open-cookie-banner'))
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: 'var(--radius-md)',
                      fontSize: '12px',
                      fontWeight: 600,
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border-primary)',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <Cookie size={14} />
                    {t.settings.reopenBannerBtn}
                  </button>
                </div>
              </div>

              {/* Danger Zone */}
              <h2
                className={styles.sectionTitle}
                style={{ marginTop: '2rem', color: 'var(--accent-red)' }}
              >
                {t.settings.dangerZone}
              </h2>
              <div className={styles.card} style={{ borderColor: 'rgba(239, 68, 68, 0.3)' }}>
                <div className={styles.toggleRow}>
                  <div>
                    <span className={styles.toggleLabel} style={{ color: 'var(--accent-red)' }}>
                      {t.settings.deleteAccountTitle}
                    </span>
                    <span className={styles.toggleDesc}>{t.settings.deleteAccountDesc}</span>
                  </div>
                  <button
                    type="button"
                    className={styles.deleteAccBtn}
                    onClick={() => {
                      setDeleteConfirmInput('');
                      setShowDeleteModal(true);
                    }}
                  >
                    <Trash2 size={16} />
                    {t.settings.deleteAccountBtn}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {stickySaveBarNode}
      {deleteModalNode}
    </div>
  );
}
