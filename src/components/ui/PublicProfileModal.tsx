'use client';

import React, { useEffect, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  CalendarDays,
  Gamepad2,
  Layers,
  Monitor,
  Trophy,
  UserPlus,
  UserCheck,
  Flame,
  Calendar,
  Ban,
  Flag,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { formatCurrency, formatNumber, formatPercent, formatDate, platformLabels } from '@/lib/utils';
import { socialService } from '@/lib/services/social-service';
import { useSettingsStore } from '@/stores/settings-store';
import { useSocialStore } from '@/stores/social-store';
import { useProfileStore } from '@/stores/profile-store';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n';
import { ACHIEVEMENT_DEFINITIONS } from '@/stores/goals-store';
import styles from './PublicProfileModal.module.css';
import type { PlayerProfile, PlayerStats, Currency, ReportReason } from '@/types';

interface PublicProfileModalProps {
  selectedProfile: { profile: PlayerProfile; stats: Partial<PlayerStats> | null };
  onClose: () => void;
}

export function PublicProfileModal({ selectedProfile, onClose }: PublicProfileModalProps) {
  const { t, locale, formatMessage } = useI18n();
  const { toast } = useToast();
  const settings = useSettingsStore((s) => s.settings);
  const viewerCurrency = settings?.currency || 'EUR';

  const myProfile = useProfileStore((s) => s.profile);
  const targetId = selectedProfile?.profile?.id;
  const following = useSocialStore((s) => Boolean(targetId && s.following.includes(targetId)));
  const follow = useSocialStore((s) => s.followUser);
  const unfollow = useSocialStore((s) => s.unfollowUser);
  const blockUser = useSocialStore((s) => s.blockUser);
  const reportContent = useSocialStore((s) => s.reportContent);

  const [isUpdatingFollow, setIsUpdatingFollow] = useState(false);
  const [followCounts, setFollowCounts] = useState<{ followers: number; following: number } | null>(
    null,
  );
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingMod, setIsSubmittingMod] = useState(false);

  const isMe = myProfile?.id === targetId;

  useEffect(() => {
    if (!targetId) return;
    let cancelled = false;
    void socialService
      .fetchFollowSummary(targetId)
      .then((summary) => {
        if (!cancelled) {
          setFollowCounts({
            followers: summary.followersCount,
            following: summary.followingCount,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [targetId]);

  // Escape key & scroll lock
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleToggleFollow = useCallback(async () => {
    if (!targetId || isMe || isUpdatingFollow) return;
    if (myProfile?.demoStatus === 'active') {
      toast.info(t.social.demoBlockedPost);
      return;
    }
    setIsUpdatingFollow(true);
    try {
      if (following) {
        await unfollow(targetId);
        setFollowCounts((prev) =>
          prev ? { ...prev, followers: Math.max(0, prev.followers - 1) } : prev,
        );
      } else {
        await follow(targetId);
        setFollowCounts((prev) =>
          prev ? { ...prev, followers: prev.followers + 1 } : prev,
        );
      }
    } catch (err) {
      console.error('Failed to toggle follow status:', err);
      toast.error(t.social.followError);
    } finally {
      setIsUpdatingFollow(false);
    }
  }, [targetId, isMe, isUpdatingFollow, myProfile?.demoStatus, following, unfollow, follow, toast, t.social]);

  if (!selectedProfile || typeof document === 'undefined') return null;

  const { profile, stats } = selectedProfile;
  const effectiveStats = profile.demoStatus === 'active' ? null : stats;
  const playerCurrency: Currency =
    profile.displayCurrency || profile.preferences?.currency || viewerCurrency;

  return createPortal(
    <div
      className={styles.profileModalOverlay}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={profile.displayName}
    >
      <div className={styles.profileModal} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={styles.modalClose}
          onClick={onClose}
          aria-label={t.common.closeModal}
        >
          <X size={16} />
        </button>

        <div className={styles.profileModalHeader}>
          <Avatar name={profile.displayName} src={profile.avatar} size="lg" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <span className={styles.profileModalName}>{profile.displayName}</span>
              {!isMe && targetId && (
                <button
                  type="button"
                  disabled={isUpdatingFollow}
                  onClick={handleToggleFollow}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '5px 12px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: isUpdatingFollow ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s ease',
                    background: following ? 'var(--bg-tertiary)' : 'var(--accent-blue)',
                    color: following ? 'var(--text-secondary)' : '#fff',
                    border: `1px solid ${following ? 'var(--border-primary)' : 'var(--accent-blue)'}`,
                  }}
                >
                  {following ? (
                    <>
                      <UserCheck size={13} /> {t.profile.unfollow}
                    </>
                  ) : (
                    <>
                      <UserPlus size={13} /> {t.profile.follow}
                    </>
                  )}
                </button>
              )}
            </div>
            <span className={styles.profileModalUser}>
              @{profile.username} • {profile.country || t.profile.globalCountry}
              {followCounts !== null
                ? ` · ${followCounts.followers} ${t.profile.followers} · ${followCounts.following} ${t.profile.following}`
                : ''}
            </span>
            {!isMe && targetId && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                <button
                  type="button"
                  disabled={isSubmittingMod}
                  onClick={() => setShowReportForm((v) => !v)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    minHeight: '32px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '12px',
                    background: 'var(--bg-glass)',
                    border: '1px solid var(--border-primary)',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  <Flag size={12} /> {t.social.reportBtn}
                </button>
                <button
                  type="button"
                  disabled={isSubmittingMod}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        formatMessage('social.confirmBlockUser', {
                          username: profile.username,
                        }),
                      )
                    ) {
                      return;
                    }
                    setIsSubmittingMod(true);
                    try {
                      await blockUser(targetId);
                      toast.success(t.social.blockedToast);
                      onClose();
                    } catch {
                      toast.error(t.social.blockErrorToast);
                    } finally {
                      setIsSubmittingMod(false);
                    }
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    minHeight: '32px',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: '12px',
                    background: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: 'var(--accent-red)',
                    cursor: 'pointer',
                  }}
                >
                  <Ban size={12} /> {t.social.blockBtn}
                </button>
              </div>
            )}
          </div>
        </div>

        {showReportForm && !isMe && targetId && (
          <div
            style={{
              marginBottom: '14px',
              padding: '12px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-tertiary)',
              border: '1px solid var(--border-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {t.social.reportModalTitle} — {t.social.reportReasonLabel}
            </label>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as ReportReason)}
              className={styles.reportField}
            >
              {(Object.keys(t.social.reportReasons) as ReportReason[]).map((r) => (
                <option key={r} value={r}>
                  {t.social.reportReasons[r]}
                </option>
              ))}
            </select>
            <textarea
              maxLength={500}
              rows={2}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder={t.social.reportDetailsPlaceholder}
              className={styles.reportField}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setShowReportForm(false)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '12px',
                  background: 'transparent',
                  border: '1px solid var(--border-primary)',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isSubmittingMod}
                onClick={async () => {
                  setIsSubmittingMod(true);
                  try {
                    await reportContent({
                      targetType: 'user',
                      targetUserId: targetId,
                      reason: reportReason,
                      details: reportDetails,
                    });
                    toast.success(t.social.reportSuccessToast);
                    setShowReportForm(false);
                    setReportDetails('');
                  } catch {
                    toast.error(t.social.reportErrorToast);
                  } finally {
                    setIsSubmittingMod(false);
                  }
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '12px',
                  fontWeight: 600,
                  background: 'var(--accent-blue)',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                {t.social.submitReportBtn}
              </button>
            </div>
          </div>
        )}

        {profile.bio && <div className={styles.profileModalBio}>{profile.bio}</div>}

        <div className={styles.profileDetailsList}>
          {profile.joinedAt && (
            <div className={styles.profileDetailItem}>
              <span className={styles.profileDetailLabel}>
                <Calendar size={14} /> {t.profile.joined}
              </span>
              <span className={styles.profileDetailValue}>
                {formatDate(profile.joinedAt, locale)}
              </span>
            </div>
          )}

          <div className={styles.profileDetailItem}>
            <span className={styles.profileDetailLabel}>
              <CalendarDays size={14} /> {t.profile.experienceLabel}
            </span>
            <span className={styles.profileDetailValue}>
              {profile.yearsPlaying > 0
                ? `${profile.yearsPlaying} ${t.profile.yearsPlaying}`
                : t.profile.notSpecified}
            </span>
          </div>

          <div className={styles.profileDetailItem}>
            <span className={styles.profileDetailLabel}>
              <Gamepad2 size={14} /> {t.profile.mainGameLabel}
            </span>
            <span className={styles.profileDetailValue} style={{ textTransform: 'uppercase' }}>
              {profile.primaryGameType || 'MTT'}
            </span>
          </div>

          <div className={styles.profileDetailItem}>
            <span className={styles.profileDetailLabel}>
              <Layers size={14} /> {t.profile.stakesLabel}
            </span>
            <span className={styles.profileDetailValue}>
              {profile.preferredStakes || t.profile.anyStakes}
            </span>
          </div>

          {profile.platforms && profile.platforms.length > 0 && (
            <div
              className={styles.profileDetailItem}
              style={{ alignItems: 'flex-start', marginTop: '4px' }}
            >
              <span className={styles.profileDetailLabel}>
                <Monitor size={14} /> {t.profile.platformsLabel}
              </span>
              <div className={styles.platformBadges}>
                {profile.platforms.map((p: string) => (
                  <span key={p} className={styles.platformBadge}>
                    {platformLabels[p as keyof typeof platformLabels] || p}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <h4 style={{ marginBottom: '12px', fontSize: '14px', color: 'var(--text-secondary)' }}>
          {t.profile.publicStatsTitle}
        </h4>

        <div className={styles.publicStatsGrid}>
          {effectiveStats?.totalTournaments != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.volume}</span>
              <span className={styles.embedMetricValue}>
                {formatNumber(effectiveStats.totalTournaments, 0, locale)} {t.profile.mttsUnit}
                {effectiveStats.totalSessions != null
                  ? ` (${formatNumber(effectiveStats.totalSessions, 0, locale)}s)`
                  : ''}
              </span>
            </div>
          )}
          {effectiveStats?.totalProfit != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.totalProfit}</span>
              <span
                className={`${styles.embedMetricValue} ${
                  effectiveStats.totalProfit > 0
                    ? styles.profitPos
                    : effectiveStats.totalProfit < 0
                      ? styles.profitNeg
                      : ''
                }`}
              >
                {formatCurrency(effectiveStats.totalProfit, playerCurrency, true)}
              </span>
            </div>
          )}
          {effectiveStats?.roi != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.roi}</span>
              <span
                className={`${styles.embedMetricValue} ${
                  effectiveStats.roi > 0
                    ? styles.profitPos
                    : effectiveStats.roi < 0
                      ? styles.profitNeg
                      : ''
                }`}
              >
                {formatPercent(effectiveStats.roi)}
              </span>
            </div>
          )}
          {effectiveStats?.itm != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.itm}</span>
              <span className={styles.embedMetricValue}>{effectiveStats.itm.toFixed(1)}%</span>
            </div>
          )}
          {effectiveStats?.avgBuyIn != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.avgBuyIn}</span>
              <span className={styles.embedMetricValue}>
                {formatCurrency(effectiveStats.avgBuyIn, playerCurrency)}
              </span>
            </div>
          )}
          {effectiveStats?.hourlyRate != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.hourlyRate}</span>
              <span
                className={`${styles.embedMetricValue} ${
                  effectiveStats.hourlyRate > 0
                    ? styles.profitPos
                    : effectiveStats.hourlyRate < 0
                      ? styles.profitNeg
                      : ''
                }`}
              >
                {formatCurrency(effectiveStats.hourlyRate, playerCurrency, true)}/h
              </span>
            </div>
          )}
          {effectiveStats?.biggestWin != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.biggestWin}</span>
              <span
                className={`${styles.embedMetricValue} ${
                  effectiveStats.biggestWin > 0 ? styles.profitPos : ''
                }`}
              >
                {formatCurrency(effectiveStats.biggestWin, playerCurrency, true)}
              </span>
            </div>
          )}
          {effectiveStats?.currentStreak != null && (
            <div className={styles.publicStatCard}>
              <span className={styles.embedMetricLabel}>{t.analytics.currentStreak}</span>
              <span
                className={`${styles.embedMetricValue} ${
                  effectiveStats.currentStreak > 0
                    ? styles.profitPos
                    : effectiveStats.currentStreak < 0
                      ? styles.profitNeg
                      : ''
                }`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <Flame size={14} />
                {effectiveStats.currentStreak > 0
                  ? `+${effectiveStats.currentStreak}`
                  : effectiveStats.currentStreak}
              </span>
            </div>
          )}
        </div>

        {(!effectiveStats ||
          Object.values(effectiveStats).every((v) => v === null || v === undefined)) && (
          <div
            style={{
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: '13px',
              padding: '20px 0',
            }}
          >
            {t.profile.allStatsPrivate}
          </div>
        )}

        {profile.demoStatus !== 'active' &&
          profile.achievements &&
          profile.achievements.length > 0 && (
            <>
              <h4
                style={{
                  margin: '20px 0 12px',
                  fontSize: '14px',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Trophy size={14} style={{ color: 'var(--accent-gold)' }} />{' '}
                {t.profile.trophyCabinet} ({profile.achievements.length})
              </h4>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {profile.achievements.map((achId) => {
                  const def = ACHIEVEMENT_DEFINITIONS.find((d) => d.id === achId);
                  const achLoc =
                    t.goals.achievementList[achId as keyof typeof t.goals.achievementList];
                  const achName = achLoc?.name || def?.name || achId.replace(/_/g, ' ');
                  const achDesc = achLoc?.description || def?.description || '';
                  return (
                    <div
                      key={achId}
                      title={achDesc ? `${achName}: ${achDesc}` : achName}
                      style={{
                        background: 'var(--accent-gold-bg)',
                        border: '1px solid rgba(255, 184, 0, 0.3)',
                        borderRadius: 'var(--radius-md)',
                        padding: '6px 10px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--accent-gold)',
                      }}
                    >
                      <span>🏅</span>
                      <span>{achName}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
      </div>
    </div>,
    document.body
  );
}
