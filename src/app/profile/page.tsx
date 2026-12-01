'use client';

import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  MapPin,
  Calendar,
  Gamepad2,
  Star,
  Users,
  UserPlus,
  UserCheck,
  BarChart3,
  Edit3,
  Share2,
  Trophy,
  Eye,
  Lock,
  X,
} from 'lucide-react';
import { useProfileStore } from '@/stores/profile-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useSessionStore } from '@/stores/session-store';
import { useSocialStore } from '@/stores/social-store';
import { useGoalsStore, ACHIEVEMENT_DEFINITIONS } from '@/stores/goals-store';
import { profileService } from '@/lib/services/profile-service';
import { socialService } from '@/lib/services/social-service';
import type { FollowSummary, PlayerProfile, PlayerStats } from '@/types';
import { useI18n } from '@/i18n';
import {
  formatCurrency,
  formatPercent,
  formatDate,
  formatNumber,
  platformLabels,
  getSessionProfit,
  formatDuration,
} from '@/lib/utils';
import { Tooltip } from '@/components/ui/Tooltip';
import { useToast } from '@/components/ui/Toast';
import { Avatar } from '@/components/ui/Avatar';
import { PublicProfileModal } from '@/components/ui/PublicProfileModal';
import styles from './page.module.css';

/**
 * ProfilePage — User Player Card, Trophy Cabinet, and player discovery.
 * Displays all statistics with clear Public/Private badges for the authenticated user,
 * allows sharing formatted player cards, and enables searching and following other grinders.
 */
export default function ProfilePage() {
  const { t, locale } = useI18n();
  const { toast } = useToast();
  const profile = useProfileStore((s) => s.profile);
  const storePlayers = useProfileStore((s) => s.players);
  const settings = useSettingsStore((s) => s.settings);
  const currency = settings?.currency || 'EUR';

  const sessions = useSessionStore((s) => s.sessions);
  const getStats = useSessionStore((s) => s.getStats);
  const following = useSocialStore((s) => s.following);
  const followersCount = useSocialStore((s) => s.followersCount);
  const blockedUsers = useSocialStore((s) => s.blockedUsers);
  const follow = useSocialStore((s) => s.followUser);
  const unfollow = useSocialStore((s) => s.unfollowUser);
  const achievements = useGoalsStore((s) => s.achievements);

  const blockedIdSet = useMemo(() => new Set(blockedUsers.map((b) => b.id)), [blockedUsers]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchedPlayers, setSearchedPlayers] = useState<PlayerProfile[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [pendingFollowId, setPendingFollowId] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<{
    profile: PlayerProfile;
    stats: Partial<PlayerStats> | null;
  } | null>(null);
  const [followListModal, setFollowListModal] = useState<'followers' | 'following' | null>(null);
  const [followSummary, setFollowSummary] = useState<FollowSummary | null>(null);
  const [isLoadingFollowList, setIsLoadingFollowList] = useState(false);

  const profileId = profile?.id;

  const openFollowListModal = useCallback(
    async (kind: 'followers' | 'following') => {
      if (!profileId) return;
      setFollowListModal(kind);
      setIsLoadingFollowList(true);
      try {
        const summary = await socialService.fetchFollowSummary(profileId);
        setFollowSummary(summary);
      } catch (err) {
        console.error('Failed to fetch follow summary:', err);
        toast.error(t.common.error);
      } finally {
        setIsLoadingFollowList(false);
      }
    },
    [profileId, toast, t.common.error],
  );

  const handleViewProfile = useCallback(
    async (userId: string) => {
      try {
        const data = await profileService.fetchPublicProfile(userId);
        if (data && data.profile) {
          setSelectedProfile(data);
        }
      } catch (err) {
        console.error('Error fetching public profile:', err);
        toast.error(t.common.error);
      }
    },
    [toast, t.common.error]
  );

  const handleToggleFollow = useCallback(
    async (targetId: string, isCurrentlyFollowed: boolean) => {
      if (pendingFollowId === targetId) return;
      if (profile?.demoStatus === 'active') {
        toast.info(t.social.demoBlockedPost);
        return;
      }
      setPendingFollowId(targetId);
      try {
        if (isCurrentlyFollowed) {
          await unfollow(targetId);
          setFollowSummary((prev) =>
            prev
              ? {
                  ...prev,
                  followingCount: Math.max(0, prev.followingCount - 1),
                  following: prev.following.filter((u) => u.id !== targetId),
                }
              : prev,
          );
        } else {
          await follow(targetId);
          setFollowSummary((prev) =>
            prev
              ? {
                  ...prev,
                  followingCount: prev.followingCount + 1,
                }
              : prev,
          );
        }
      } catch (err) {
        console.error('Failed to update follow status:', err);
        toast.error(t.social.followError);
      } finally {
        setPendingFollowId(null);
      }
    },
    [pendingFollowId, profile?.demoStatus, unfollow, follow, toast, t.social]
  );

  const stats = useMemo(() => getStats(sessions), [getStats, sessions]);

  const unlockedTrophies = useMemo(() => {
    const unlockedIds = new Set([
      ...(profile?.achievements || []),
      ...achievements.filter((a) => a.unlockedAt).map((a) => a.id),
    ]);
    return ACHIEVEMENT_DEFINITIONS.filter((d) => unlockedIds.has(d.id)).map((d) => {
      const loc = t.goals.achievementList[d.id as keyof typeof t.goals.achievementList];
      return {
        ...d,
        name: loc?.name || d.name,
        description: loc?.description || d.description,
      };
    });
  }, [profile?.achievements, achievements, t]);

  const handleSharePlayerCard = useCallback(async () => {
    if (!profile) return;
    if (profile.demoStatus === 'active') {
      toast.info(t.profile.shareDemoBlocked);
      return;
    }
    const lines: string[] = [
      `♠ ${profile.displayName} (@${profile.username}) — ${t.profile.cardTitleSuffix}`,
      `${t.profile.shareGamePrefix}: ${(profile.primaryGameType || 'mtt').toUpperCase()} · ${t.profile.shareStakesPrefix}: ${profile.preferredStakes || t.profile.anyStakes} · ${t.profile.shareCountryPrefix}: ${profile.country || t.profile.globalCountry}`,
    ];
    if (profile.privacy.showProfit) {
      lines.push(`${t.profile.shareProfitPrefix}: ${formatCurrency(stats.totalProfit, currency, true)}`);
    }
    if (profile.privacy.showROI) {
      lines.push(`ROI: ${formatPercent(stats.roi)}`);
    }
    if (profile.privacy.showITM) {
      lines.push(`ITM: ${stats.itm.toFixed(1)}%`);
    }
    if (profile.privacy.showVolume) {
      lines.push(
        `${t.profile.shareVolumePrefix}: ${formatNumber(stats.totalTournaments, 0, locale)} ${t.profile.mttsUnit} (${stats.totalSessions} ${t.profile.sessionsCountLabel})`
      );
    }
    if (profile.privacy.showAvgBuyIn) {
      lines.push(`${t.analytics.avgBuyIn}: ${formatCurrency(stats.avgBuyIn, currency)}`);
    }
    if (profile.privacy.showHourlyRate) {
      lines.push(`${t.analytics.hourlyRate}: ${formatCurrency(stats.hourlyRate, currency, true)}/h`);
    }
    if (profile.privacy.showBiggestWin) {
      lines.push(`${t.analytics.biggestWin}: ${formatCurrency(stats.biggestWin, currency, true)}`);
    }
    if (profile.privacy.showCurrentStreak) {
      lines.push(
        `${t.analytics.currentStreak}: ${stats.currentStreak > 0 ? `+${stats.currentStreak}` : stats.currentStreak}`
      );
    }
    if (unlockedTrophies.length > 0) {
      lines.push(
        `${t.profile.shareTrophiesPrefix} (${unlockedTrophies.length}): ${unlockedTrophies.map((tr) => tr.name).join(', ')}`
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success(t.profile.copiedCardToast);
    } catch {
      toast.error(t.profile.copyErrorToast);
    }
  }, [profile, stats, currency, locale, unlockedTrophies, toast, t.profile, t.analytics]);

  // Recent sessions for activity feed
  const recentSessions = useMemo(() => sessions.slice(0, 8), [sessions]);

  // Escape key & scroll lock for Followers / Following modal
  useEffect(() => {
    if (!followListModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFollowListModal(null);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [followListModal]);

  // Filter players by search (reuses storePlayers when query is empty)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed && storePlayers.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsSearching(false);
      setSearchedPlayers([]);
      return;
    }

    let stale = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await profileService.searchPlayers(trimmed, profile?.id);
        if (!stale) {
          setSearchedPlayers(results.filter((p) => p.id !== profile?.id));
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!stale) setIsSearching(false);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [searchQuery, profile?.id, storePlayers.length]);

  const displayedPlayers = useMemo(() => {
    const source = !searchQuery.trim() && storePlayers.length > 0 ? storePlayers : searchedPlayers;
    return source.filter((p) => p.id !== profile?.id && !blockedIdSet.has(p.id));
  }, [searchQuery, storePlayers, profile?.id, searchedPlayers, blockedIdSet]);

  if (!profile) {
    return (
      <div
        className="page-container"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '50vh',
          gap: 'var(--space-4)',
        }}
      >
        <Users size={48} style={{ color: 'var(--text-muted)' }} />
        <h2 style={{ color: 'var(--text-secondary)' }}>{t.profile.settingUp}</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>{t.profile.pleaseWait}</p>
      </div>
    );
  }

  // All 8 statistics displayed for the owner, with individual Public/Private status indicators
  const statItems = [
    {
      label: t.analytics.totalProfit,
      value: formatCurrency(stats.totalProfit, currency, true),
      isPublic: profile.privacy?.showProfit ?? false,
      color: stats.totalProfit >= 0 ? 'green' : 'red',
      tooltip: t.tooltips.totalProfit,
    },
    {
      label: t.analytics.roi,
      value: formatPercent(stats.roi),
      isPublic: profile.privacy?.showROI ?? false,
      color: 'blue',
      tooltip: t.tooltips.roi,
    },
    {
      label: t.analytics.itm,
      value: `${stats.itm.toFixed(1)}%`,
      isPublic: profile.privacy?.showITM ?? false,
      color: 'purple',
      tooltip: t.tooltips.itm,
    },
    {
      label: t.profile.volumeCardLabel,
      value: `${formatNumber(stats.totalTournaments, 0, locale)} ${t.profile.mttsUnit} (${stats.totalSessions}s)`,
      isPublic: profile.privacy?.showVolume ?? false,
      color: 'gold',
      tooltip: t.tooltips.volume,
    },
    {
      label: t.analytics.avgBuyIn,
      value: formatCurrency(stats.avgBuyIn, currency),
      isPublic: profile.privacy?.showAvgBuyIn ?? false,
      color: 'blue',
      tooltip: t.tooltips.avgBuyIn,
    },
    {
      label: t.analytics.hourlyRate,
      value: `${formatCurrency(stats.hourlyRate, currency, true)}/h`,
      isPublic: profile.privacy?.showHourlyRate ?? false,
      color: stats.hourlyRate >= 0 ? 'green' : 'red',
      tooltip: t.tooltips.hourlyRate,
    },
    {
      label: t.analytics.biggestWin,
      value: formatCurrency(stats.biggestWin, currency, true),
      isPublic: profile.privacy?.showBiggestWin ?? false,
      color: 'gold',
      tooltip: t.tooltips.biggestWin,
    },
    {
      label: t.analytics.currentStreak,
      value: stats.currentStreak > 0 ? `+${stats.currentStreak}` : `${stats.currentStreak}`,
      isPublic: profile.privacy?.showCurrentStreak ?? false,
      color: stats.currentStreak >= 0 ? 'green' : 'red',
      tooltip: t.tooltips.currentStreak,
    },
  ];

  return (
    <div className="page-container">
      {/* Hero Card */}
      <div className={styles.hero}>
        <div className={styles.heroLeft}>
          <div className={styles.avatarLargeWrap}>
            <Avatar name={profile.displayName} src={profile.avatar} size="xl" showBorder />
          </div>
          <div className={styles.heroInfo}>
            <div className={styles.nameRow}>
              <h1 className={styles.displayName}>{profile.displayName}</h1>
              <Link href="/settings" className={styles.editBtn}>
                <Edit3 size={14} /> {t.profile.editProfile}
              </Link>
              <button
                type="button"
                onClick={handleSharePlayerCard}
                className={styles.editBtn}
                style={{
                  cursor: 'pointer',
                  borderColor: 'rgba(0, 210, 255, 0.35)',
                  color: 'var(--accent-blue)',
                }}
              >
                <Share2 size={14} /> {t.profile.sharePlayerCard}
              </button>
            </div>
            <span className={styles.username}>@{profile.username}</span>
            {profile.bio && <p className={styles.bio}>{profile.bio}</p>}
            <div className={styles.metaRow}>
              <span className={styles.meta}>
                <MapPin size={14} /> {profile.country || t.profile.globalCountry}
              </span>
              <span className={styles.meta}>
                <Calendar size={14} /> {t.profile.memberSince} {formatDate(profile.joinedAt, locale)}
              </span>
              <span className={styles.meta}>
                <Gamepad2 size={14} /> {t.profile.mttPlayer}
              </span>
              <span className={styles.meta}>
                <Star size={14} />{' '}
                {profile.yearsPlaying > 0
                  ? `${profile.yearsPlaying} ${t.profile.yearsPlaying}`
                  : t.profile.notSpecified}
              </span>
              <span className={styles.meta}>
                <BarChart3 size={14} /> {profile.preferredStakes || t.profile.anyStakes}
              </span>
            </div>
            {profile.platforms && profile.platforms.length > 0 && (
              <div className={styles.platformTags}>
                {profile.platforms.map((p) => (
                  <span key={p} className={styles.platformTag}>
                    {platformLabels[p] || p}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className={styles.heroRight}>
          <div className={styles.followStats}>
            <button
              type="button"
              onClick={() => void openFollowListModal('following')}
              className={styles.followStat}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 8px' }}
            >
              <span className={styles.followCount}>{following.length}</span>
              <span className={styles.followLabel}>{t.profile.following}</span>
            </button>
            <div className={styles.followDivider} />
            <button
              type="button"
              onClick={() => void openFollowListModal('followers')}
              className={styles.followStat}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px 8px' }}
            >
              <span className={styles.followCount}>{followersCount}</span>
              <span className={styles.followLabel}>{t.profile.followers}</span>
            </button>
            <div className={styles.followDivider} />
            <div className={styles.followStat}>
              <span className={styles.followCount}>
                {formatNumber(stats.totalTournaments, 0, locale)}
              </span>
              <span className={styles.followLabel}>{t.profile.mttsUnit}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Trophy Cabinet */}
      {unlockedTrophies.length > 0 && (
        <div style={{ marginBottom: 'var(--space-6)' }}>
          <h2
            className="section-title"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}
          >
            <Trophy size={18} style={{ color: 'var(--accent-gold)' }} /> {t.profile.trophyCabinet} (
            {unlockedTrophies.length}/{ACHIEVEMENT_DEFINITIONS.length})
          </h2>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {unlockedTrophies.map((trophy) => (
              <div
                key={trophy.id}
                title={trophy.description}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-gold-bg)',
                  border: '1px solid rgba(255, 184, 0, 0.3)',
                  color: 'var(--accent-gold)',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                <span>🏅</span>
                <span>{trophy.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stats Grid */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <h2 className="section-title" style={{ margin: 0 }}>
          {t.profile.stats}
        </h2>
        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
          {t.profile.privacySettings}:{' '}
          <Link href="/settings" style={{ color: 'var(--accent-blue)', textDecoration: 'underline' }}>
            {t.settings.privacy}
          </Link>
        </span>
      </div>

      <div className={styles.statsGrid}>
        {statItems.map((stat, i) => (
          <div
            key={i}
            className={`${styles.statItem} ${styles[`c${stat.color}`]}`}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
              }}
            >
              <span
                className={styles.statLabel}
                style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
              >
                {stat.label}
                {stat.tooltip && <Tooltip content={stat.tooltip} position="top" />}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '2px 6px',
                  borderRadius: 'var(--radius-sm)',
                  background: stat.isPublic
                    ? 'rgba(16, 185, 129, 0.15)'
                    : 'rgba(255, 255, 255, 0.08)',
                  color: stat.isPublic ? 'var(--accent-green)' : 'var(--text-muted)',
                  border: `1px solid ${stat.isPublic ? 'rgba(16, 185, 129, 0.3)' : 'rgba(255, 255, 255, 0.1)'}`,
                }}
                title={stat.isPublic ? t.profile.publicBadge : t.profile.privateBadge}
              >
                {stat.isPublic ? <Eye size={10} /> : <Lock size={10} />}
                {stat.isPublic ? t.profile.publicBadge : t.profile.privateBadge}
              </span>
            </div>
            <span className={styles.statValue}>{stat.value}</span>
          </div>
        ))}
      </div>

      <div className={styles.contentGrid}>
        {/* Recent Activity */}
        <div className={styles.activitySection}>
          <h2 className="section-title">{t.profile.recentActivity}</h2>
          <div className={styles.activityList}>
            {recentSessions.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', padding: '16px' }}>
                {t.profile.noSessionsYet}
              </p>
            ) : (
              recentSessions.map((session, i) => {
                const profit = getSessionProfit(session);
                return (
                  <div
                    key={session.id}
                    className={styles.activityRow}
                    style={{ animationDelay: `${i * 40}ms` }}
                  >
                    <div className={styles.activityDot} data-profit={profit >= 0 ? 'pos' : 'neg'} />
                    <div className={styles.activityInfo}>
                      <span className={styles.activityName}>
                        {session.eventCount} {t.profile.mttsUnit} · {session.cashesCount} ITM
                      </span>
                      <span className={styles.activityMeta}>
                        {formatDate(session.date, locale)} · {formatDuration(session.duration)}
                      </span>
                    </div>
                    <span
                      className={`${styles.activityProfit} ${
                        profit >= 0 ? styles.pos : styles.neg
                      }`}
                    >
                      {formatCurrency(profit, currency, true)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Discover Grinders */}
        <div className={styles.discoverSection}>
          <h2 className="section-title">{t.profile.discoverPlayers}</h2>
          <div style={{ marginBottom: '16px' }}>
            <input
              type="text"
              placeholder={t.profile.searchPlayersPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.discoverSearchInput}
            />
          </div>

          <div className={styles.playersList}>
            {isSearching && (searchQuery.trim() || storePlayers.length === 0) ? (
              <div
                style={{
                  color: 'var(--text-muted)',
                  fontSize: '13px',
                  textAlign: 'center',
                  padding: '16px 0',
                }}
              >
                {t.profile.searchingPlayers}
              </div>
            ) : displayedPlayers.length === 0 ? (
              <div
                style={{
                  color: 'var(--text-muted)',
                  fontSize: '13px',
                  textAlign: 'center',
                  padding: '16px 0',
                }}
              >
                {t.profile.noPlayersFound}
              </div>
            ) : (
              displayedPlayers.map((p) => {
                const isFollowed = following.includes(p.id);
                return (
                  <div key={p.id} className={styles.playerCard}>
                    <button
                      type="button"
                      onClick={() => handleViewProfile(p.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        minWidth: 0,
                        flex: 1,
                        cursor: 'pointer',
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                      }}
                    >
                      <Avatar name={p.displayName} src={p.avatar} size="md" />
                      <div style={{ minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: '14px',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                            display: 'block',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {p.displayName}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          @{p.username}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={pendingFollowId === p.id}
                      onClick={() => handleToggleFollow(p.id, isFollowed)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 12px',
                        borderRadius: 'var(--radius-md)',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: pendingFollowId === p.id ? 'not-allowed' : 'pointer',
                        transition: 'all 0.15s ease',
                        background: isFollowed ? 'var(--bg-tertiary)' : 'var(--accent-blue)',
                        color: isFollowed ? 'var(--text-secondary)' : '#fff',
                        border: `1px solid ${isFollowed ? 'var(--border-primary)' : 'var(--accent-blue)'}`,
                        flexShrink: 0,
                      }}
                    >
                      {isFollowed ? (
                        <>
                          <UserCheck size={13} /> {t.profile.unfollow}
                        </>
                      ) : (
                        <>
                          <UserPlus size={13} /> {t.profile.follow}
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {selectedProfile && (
        <PublicProfileModal
          selectedProfile={selectedProfile}
          onClose={() => setSelectedProfile(null)}
        />
      )}

      {followListModal && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setFollowListModal(null)}
          role="dialog"
          aria-modal="true"
          aria-label={
            followListModal === 'followers'
              ? t.profile.followersListTitle
              : t.profile.followingListTitle
          }
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 'var(--z-modal)',
            background: 'rgba(5, 8, 17, 0.8)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '420px',
              maxHeight: '85dvh',
              overflowY: 'auto',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-primary)',
              borderRadius: 'var(--radius-lg)',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {followListModal === 'followers'
                  ? `${t.profile.followersListTitle} (${followSummary?.followersCount ?? followersCount})`
                  : `${t.profile.followingListTitle} (${followSummary?.followingCount ?? following.length})`}
              </h3>
              <button
                type="button"
                aria-label={t.common.closeModal}
                onClick={() => setFollowListModal(null)}
                style={{
                  minWidth: '40px',
                  minHeight: '40px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {isLoadingFollowList ? (
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', padding: '16px 0', textAlign: 'center' }}>
                {t.common.loading}
              </p>
            ) : (
              (() => {
                const items =
                  followListModal === 'followers'
                    ? (followSummary?.followers ?? [])
                    : (followSummary?.following ?? []);
                if (items.length === 0) {
                  return (
                    <p style={{ color: 'var(--text-muted)', fontSize: '13px', padding: '16px 0', textAlign: 'center' }}>
                      {t.profile.emptyFollowList}
                    </p>
                  );
                }
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {items.map((person) => {
                      const isCurrentlyFollowed = following.includes(person.id);
                      return (
                        <div
                          key={person.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            padding: '8px 10px',
                            borderRadius: 'var(--radius-md)',
                            background: 'var(--bg-glass)',
                            border: '1px solid var(--border-secondary)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setFollowListModal(null);
                              void handleViewProfile(person.id);
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              minWidth: 0,
                              flex: 1,
                              background: 'transparent',
                              border: 'none',
                              padding: 0,
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <Avatar name={person.displayName} src={person.avatar} size="sm" />
                            <div style={{ minWidth: 0 }}>
                              <span style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                                {person.displayName}
                              </span>
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                @{person.username}
                              </span>
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={pendingFollowId === person.id}
                            onClick={() => handleToggleFollow(person.id, isCurrentlyFollowed)}
                            style={{
                              padding: '6px 10px',
                              minHeight: '36px',
                              borderRadius: 'var(--radius-md)',
                              fontSize: '12px',
                              fontWeight: 600,
                              background: isCurrentlyFollowed ? 'var(--bg-tertiary)' : 'var(--accent-blue)',
                              color: isCurrentlyFollowed ? 'var(--text-secondary)' : '#fff',
                              border: '1px solid var(--border-primary)',
                              cursor: 'pointer',
                            }}
                          >
                            {isCurrentlyFollowed ? t.profile.unfollow : t.profile.follow}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
