'use client';

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageCircle,
  Send,
  Share2,
  Users,
  Trophy,
  X,
  Heart,
  Trash2,
  Target,
  Globe,
  UserCheck,
  Flame,
  Lock,
  Check,
  Flag,
  Ban,
  Search,
} from 'lucide-react';
import { useSocialStore } from '@/stores/social-store';
import { useProfileStore } from '@/stores/profile-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useSessionStore } from '@/stores/session-store';
import { Tooltip as UITooltip } from '@/components/ui/Tooltip';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n';
import {
  formatRelativeTime,
  formatCurrency,
  formatNumber,
  getSessionProfit,
  hasSessionProfit,
  formatDate,
  formatDuration,
  formatPercent,
  platformLabels,
} from '@/lib/utils';
import type {
  PostType,
  AggregatedMTTSession,
  PlayerProfile,
  PlayerStats,
  SocialPost,
  SocialAuthorSummary,
  PostComment,
  Currency,
  GoalType,
  ReportReason,
  ReportTargetType,
} from '@/types';
import { Avatar } from '@/components/ui/Avatar';
import { PublicProfileModal } from '@/components/ui/PublicProfileModal';
import { profileService } from '@/lib/services/profile-service';
import { sanitizeSessionSnapshot } from '@/lib/services/social-service';
import styles from './page.module.css';

// ── Constants ──
const MAX_POST_LENGTH = 500;

const POST_TYPE_EMOJI: Record<string, string> = {
  session_result: '🏆',
  milestone: '🚀',
  goal_completed: '🎯',
  text: '💬',
};

function PostTypeBadge({ type }: { type: PostType }) {
  const { t } = useI18n();
  const emoji = POST_TYPE_EMOJI[type];
  if (!emoji || type === 'text') return null;
  const labelMap: Record<string, string> = {
    session_result: t.social.sessionResult,
    milestone: t.social.milestone,
    goal_completed: t.social.goalCompleted,
    text: t.social.discussion,
  };
  return (
    <span className={styles.typeBadge}>
      <span className={styles.typeBadgeEmoji}>{emoji}</span>
      {labelMap[type] || type}
    </span>
  );
}

/**
 * SocialPage — Community feed, discussions, leaderboard, and profile discovery.
 */
export default function SocialPage() {
  const { t, locale, formatMessage } = useI18n();
  const { toast } = useToast();
  const posts = useSocialStore((s) => s.feed);
  const feedMode = useSocialStore((s) => s.feedMode);
  const loadFeed = useSocialStore((s) => s.loadFeed);
  const following = useSocialStore((s) => s.following);
  const leaderboard = useSocialStore((s) => s.leaderboard);
  const loadLeaderboard = useSocialStore((s) => s.loadLeaderboard);
  const addPost = useSocialStore((s) => s.addPost);
  const toggleLike = useSocialStore((s) => s.toggleLike);
  const addComment = useSocialStore((s) => s.addComment);
  const loadAllComments = useSocialStore((s) => s.loadAllComments);
  const deletePost = useSocialStore((s) => s.deletePost);
  const deleteComment = useSocialStore((s) => s.deleteComment);
  const hasMore = useSocialStore((s) => s.hasMore);
  const isLoadingFeed = useSocialStore((s) => s.isLoadingFeed);
  const isLoadingMore = useSocialStore((s) => s.isLoadingMore);
  const loadMore = useSocialStore((s) => s.loadMore);
  const follow = useSocialStore((s) => s.followUser);
  const blockedUsers = useSocialStore((s) => s.blockedUsers);
  const blockUser = useSocialStore((s) => s.blockUser);
  const reportContent = useSocialStore((s) => s.reportContent);

  const players = useProfileStore((s) => s.players);
  const profile = useProfileStore((s) => s.profile);
  const settings = useSettingsStore((s) => s.settings);
  const currency = settings?.currency || 'EUR';
  const mySessions = useSessionStore((s) => s.sessions);

  const isDemoActive = profile?.demoStatus === 'active';

  const [mobileSection, setMobileSection] = useState<'feed' | 'leaderboard' | 'discover'>('feed');
  const [newPost, setNewPost] = useState('');
  const [composerFocused, setComposerFocused] = useState(false);
  const [showSessionPicker, setShowSessionPicker] = useState(false);
  const [isSubmittingPost, setIsSubmittingPost] = useState(false);
  const [submittingCommentPostId, setSubmittingCommentPostId] = useState<string | null>(null);
  const [loadingCommentsPostId, setLoadingCommentsPostId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingFollowId, setPendingFollowId] = useState<string | null>(null);

  // Attached session state
  const [attachedSession, setAttachedSession] = useState<AggregatedMTTSession | null>(null);

  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  // Public Profile Modal & Moderation State
  const [selectedProfile, setSelectedProfile] = useState<{
    profile: PlayerProfile;
    stats: Partial<PlayerStats> | null;
  } | null>(null);
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [searchedPlayers, setSearchedPlayers] = useState<PlayerProfile[]>([]);
  const [isSearchingPlayers, setIsSearchingPlayers] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetPostId?: string;
    targetCommentId?: string;
    targetUserId?: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  const blockedIdSet = useMemo(() => new Set(blockedUsers.map((b) => b.id)), [blockedUsers]);

  useEffect(() => {
    const trimmed = discoverSearch.trim();
    if (!trimmed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsSearchingPlayers(false);
      setSearchedPlayers([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      setIsSearchingPlayers(true);
      try {
        const res = await profileService.searchPlayers(trimmed, profile?.id);
        if (!stale) setSearchedPlayers(res);
      } catch (err) {
        console.error('Failed to search players:', err);
      } finally {
        if (!stale) setIsSearchingPlayers(false);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [discoverSearch, profile?.id]);

  // Silent stale-while-revalidate leaderboard refresh on mount (reflects privacy/session edits)
  useEffect(() => {
    loadLeaderboard().catch((err) => console.error('Failed to load leaderboard:', err));
  }, [loadLeaderboard]);

  // Refresh Following feed on mount when returning to Social in 'following' mode
  useEffect(() => {
    if (useSocialStore.getState().feedMode === 'following') {
      loadFeed('following').catch((err) => console.error('Failed to refresh following feed:', err));
    }
  }, [loadFeed]);

  const handleSwitchFeedMode = useCallback(
    (mode: 'global' | 'following') => {
      setMobileSection('feed');
      if (mode !== feedMode || mode === 'following' || posts.length === 0) {
        loadFeed(mode).catch((err) => console.error('Failed to switch feed mode:', err));
      }
    },
    [feedMode, posts.length, loadFeed]
  );

  // Robust Author Resolution (always prioritize live own profile so Settings edits reflect immediately)
  const getPostAuthor = useCallback(
    (post: SocialPost): SocialAuthorSummary => {
      if (post.authorId === profile?.id && profile) {
        return {
          id: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          avatar: profile.avatar,
          currency: profile.displayCurrency || currency,
        };
      }
      if (post.author) return post.author;
      const match = players.find((p) => p.id === post.authorId);
      if (match) {
        return {
          id: match.id,
          username: match.username,
          displayName: match.displayName,
          avatar: match.avatar,
          currency: match.displayCurrency,
        };
      }
      return {
        id: post.authorId,
        username: t.social.grinderFallback.toLowerCase(),
        displayName: t.social.grinderFallback,
        avatar: '',
      };
    },
    [profile, currency, players, t.social.grinderFallback]
  );

  const getCommentAuthor = useCallback(
    (comment: PostComment): SocialAuthorSummary => {
      if (comment.authorId === profile?.id && profile) {
        return {
          id: profile.id,
          username: profile.username,
          displayName: profile.displayName,
          avatar: profile.avatar,
        };
      }
      if (comment.author) return comment.author;
      const match = players.find((p) => p.id === comment.authorId);
      if (match) {
        return {
          id: match.id,
          username: match.username,
          displayName: match.displayName,
          avatar: match.avatar,
        };
      }
      return {
        id: comment.authorId,
        username: t.social.grinderFallback.toLowerCase(),
        displayName: t.social.grinderFallback,
        avatar: '',
      };
    },
    [profile, players, t.social.grinderFallback]
  );

  const handleSharePost = useCallback(
    async (post: SocialPost) => {
      const author = getPostAuthor(post);
      const postCurrency = post.sessionData?.currency || author.currency || currency;
      let summary = `${author.displayName} (@${author.username}) ${t.social.sharePrefix}:\n`;
      if (post.content) summary += `"${post.content}"\n`;
      if (post.sessionData) {
        const eventsInfo = `${post.sessionData.eventCount || 0} ${t.social.mttsLabel} · ${post.sessionData.cashesCount || 0} ITM`;
        if (hasSessionProfit(post.sessionData)) {
          const profit = getSessionProfit(post.sessionData);
          summary += `${t.social.shareSessionPrefix}: ${formatCurrency(profit, postCurrency, true)} (${eventsInfo})`;
        } else {
          summary += `${t.social.shareSessionPrefix}: ${eventsInfo}`;
        }
      }
      try {
        await navigator.clipboard.writeText(summary.trim());
        toast.success(t.social.copiedPostToast);
      } catch {
        toast.error(t.social.copyErrorToast);
      }
    },
    [getPostAuthor, currency, toast, t.social]
  );

  // Suggested or searched players
  const suggestedPlayers = useMemo(() => {
    const source = discoverSearch.trim() ? searchedPlayers : players;
    return source
      .filter((p) => {
        if (p.id === profile?.id || p.isCurrentUser || blockedIdSet.has(p.id)) return false;
        if (!discoverSearch.trim() && following.includes(p.id)) return false;
        return true;
      })
      .slice(0, discoverSearch.trim() ? 10 : 5);
  }, [discoverSearch, searchedPlayers, players, following, profile?.id, blockedIdSet]);

  // Modal Escape key & scroll lock (Session Picker)
  useEffect(() => {
    if (!showSessionPicker) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSessionPicker(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showSessionPicker]);

  // Modal Escape key & scroll lock (DSA Report Modal)
  useEffect(() => {
    if (!reportTarget) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmittingReport) {
        setReportTarget(null);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [reportTarget, isSubmittingReport]);

  const handleOpenSessionPicker = () => {
    if (isDemoActive) {
      toast.info(t.social.demoShareBlocked);
      return;
    }
    setShowSessionPicker(true);
  };

  const handlePostSubmit = useCallback(async () => {
    if (isSubmittingPost) return;
    if (isDemoActive) {
      toast.info(t.social.demoBlockedPost);
      return;
    }
    if (!newPost.trim() && !attachedSession) return;
    if (newPost.length > MAX_POST_LENGTH) return;

    setIsSubmittingPost(true);
    try {
      const postType: PostType = attachedSession ? 'session_result' : 'text';
      const includeMonetary = profile?.privacy?.showProfit ?? false;
      const sanitizedSnapshot = attachedSession
        ? sanitizeSessionSnapshot(
            { ...attachedSession, currency },
            includeMonetary
          )
        : undefined;

      await addPost({
        authorId: profile?.id || '',
        type: postType,
        content: newPost.trim(),
        sessionData: sanitizedSnapshot,
        isPublic: true,
      });

      setNewPost('');
      setAttachedSession(null);
      setComposerFocused(false);
      toast.success(t.social.postPublishedToast);
    } catch (err) {
      console.error('Failed to submit post:', err);
      toast.error(t.social.postErrorToast);
    } finally {
      setIsSubmittingPost(false);
    }
  }, [isSubmittingPost, isDemoActive, newPost, attachedSession, profile, currency, addPost, toast, t.social]);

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

  const handleToggleLike = useCallback(
    async (postId: string) => {
      if (isDemoActive) {
        toast.info(t.social.demoBlockedPost);
        return;
      }
      try {
        await toggleLike(postId);
      } catch {
        toast.error(t.social.likeError);
      }
    },
    [isDemoActive, toggleLike, toast, t.social.demoBlockedPost, t.social.likeError]
  );

  const handleLoadMore = useCallback(async () => {
    try {
      await loadMore();
    } catch {
      toast.error(t.social.loadMoreError);
    }
  }, [loadMore, toast, t.social.loadMoreError]);

  const handleLoadAllComments = useCallback(
    async (postId: string) => {
      if (loadingCommentsPostId === postId) return;
      setLoadingCommentsPostId(postId);
      try {
        await loadAllComments(postId);
      } catch (err) {
        console.error('Failed to load all comments:', err);
        toast.error(t.social.loadMoreError);
      } finally {
        setLoadingCommentsPostId(null);
      }
    },
    [loadingCommentsPostId, loadAllComments, toast, t.social.loadMoreError]
  );

  const formatGoalTarget = useCallback(
    (data: Record<string, unknown>, fallbackCurrency: Currency): string | null => {
      if (data.target === undefined || data.target === null || data.target === '') {
        return null;
      }
      const numTarget = Number(data.target);
      if (!Number.isFinite(numTarget)) return String(data.target);

      const gType = data.goalType as GoalType | undefined;
      const gCurrency: Currency =
        data.currency === 'USD' || data.currency === 'GBP' || data.currency === 'EUR'
          ? data.currency
          : fallbackCurrency;

      switch (gType) {
        case 'profit':
        case 'bankroll':
          return formatCurrency(numTarget, gCurrency);
        case 'roi':
          return `${numTarget}%`;
        case 'volume':
          return `${formatNumber(numTarget, 0, locale)} ${t.social.mttsLabel}`;
        case 'time':
          return `${numTarget}h`;
        default:
          return formatNumber(numTarget, 0, locale);
      }
    },
    [locale, t.social.mttsLabel]
  );

  const handleComment = useCallback(
    async (postId: string) => {
      if (isDemoActive) {
        toast.info(t.social.demoBlockedPost);
        return;
      }
      const rawText = commentInputs[postId] || '';
      const text = rawText.trim();
      if (!text || submittingCommentPostId === postId) return;
      if (text.length > MAX_POST_LENGTH) {
        toast.error(t.social.commentTooLongErr);
        return;
      }

      setSubmittingCommentPostId(postId);
      try {
        await addComment(postId, text);
        setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      } catch (err) {
        console.error('Error submitting comment:', err);
        toast.error(t.social.commentErrorToast);
      } finally {
        setSubmittingCommentPostId(null);
      }
    },
    [isDemoActive, commentInputs, submittingCommentPostId, addComment, toast, t.social]
  );

  const handleDeletePost = useCallback(
    async (postId: string) => {
      if (deletingId === postId) return;
      setDeletingId(postId);
      try {
        await deletePost(postId);
        setConfirmDeletePostId(null);
      } catch (err) {
        console.error('Failed to delete post:', err);
        toast.error(t.social.deleteError);
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, deletePost, toast, t.social.deleteError]
  );

  const handleDeleteComment = useCallback(
    async (postId: string, commentId: string) => {
      if (deletingId === commentId) return;
      setDeletingId(commentId);
      try {
        await deleteComment(postId, commentId);
        setConfirmDeleteCommentId(null);
      } catch (err) {
        console.error('Failed to delete comment:', err);
        toast.error(t.social.deleteError);
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, deleteComment, toast, t.social.deleteError]
  );

  const handleFollowUser = useCallback(
    async (targetId: string) => {
      if (pendingFollowId === targetId) return;
      if (isDemoActive) {
        toast.info(t.social.demoBlockedPost);
        return;
      }
      setPendingFollowId(targetId);
      try {
        await follow(targetId);
      } catch (err) {
        console.error('Failed to follow user:', err);
        toast.error(t.social.followError);
      } finally {
        setPendingFollowId(null);
      }
    },
    [pendingFollowId, isDemoActive, follow, toast, t.social]
  );

  const toggleComments = useCallback((postId: string) => {
    setExpandedComments((prev) => ({ ...prev, [postId]: !prev[postId] }));
  }, []);

  const charCount = newPost.length;
  const charOverLimit = charCount > MAX_POST_LENGTH;

  const sessionPickerModalNode =
    showSessionPicker && typeof document !== 'undefined'
      ? createPortal(
          <div
            className={styles.modalOverlay}
            onClick={() => setShowSessionPicker(false)}
            role="dialog"
            aria-modal="true"
            aria-label={t.social.selectSessionModal}
          >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h2>{t.social.selectSessionModal}</h2>
                <button
                  type="button"
                  className={styles.modalClose}
                  onClick={() => setShowSessionPicker(false)}
                  aria-label={t.common.closeModal}
                >
                  <X size={20} />
                </button>
              </div>
              <div className={styles.sessionListPicker}>
                {mySessions.length === 0 ? (
                  <p className={styles.sidebarEmpty}>{t.social.noSessionsToShare}</p>
                ) : (
                  [...mySessions]
                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                    .slice(0, 15)
                    .map((s) => {
                      const prof = getSessionProfit(s);
                      return (
                        <button
                          type="button"
                          key={s.id}
                          className={styles.sessionPickerItem}
                          onClick={() => {
                            setAttachedSession(s);
                            setShowSessionPicker(false);
                          }}
                        >
                          <div className={styles.sessionPickerLeft}>
                            <span className={styles.sessionPickerDate}>
                              {formatDate(s.date, locale)}
                            </span>
                            <span className={styles.sessionPickerMeta}>
                              {s.eventCount} {t.profile.mttsUnit} ·{' '}
                              {s.platforms
                                .map((p) => platformLabels[p as keyof typeof platformLabels] || p)
                                .join(', ')}
                            </span>
                          </div>
                          <span
                            className={`${styles.sessionPickerRight} ${
                              prof >= 0 ? styles.profitPos : styles.profitNeg
                            }`}
                          >
                            {formatCurrency(prof, currency, true)}
                          </span>
                        </button>
                      );
                    })
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header">
        <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {t.social.title}
          <UITooltip content={t.tooltips.socialFeed} position="right" />
        </h1>
      </div>

      {/* Mobile/Tablet Section Switcher (<= 1024px) */}
      <div className={styles.mobileSectionTabs}>
        <button
          type="button"
          className={`${styles.mobileSectionTab} ${mobileSection === 'feed' ? styles.mobileSectionTabActive : ''}`}
          onClick={() => setMobileSection('feed')}
        >
          <Globe size={14} /> {t.social.communityFeedTab}
        </button>
        <button
          type="button"
          className={`${styles.mobileSectionTab} ${mobileSection === 'leaderboard' ? styles.mobileSectionTabActive : ''}`}
          onClick={() => setMobileSection('leaderboard')}
        >
          <Flame size={14} /> {t.social.leaderboardTab}
        </button>
        <button
          type="button"
          className={`${styles.mobileSectionTab} ${mobileSection === 'discover' ? styles.mobileSectionTabActive : ''}`}
          onClick={() => setMobileSection('discover')}
        >
          <Users size={14} /> {t.social.discoverTab}
        </button>
      </div>

      <div className={styles.layout}>
        {/* ── Main Column ── */}
        <main
          className={`${styles.mainColumn} ${mobileSection !== 'feed' ? styles.hideOnMobileTab : ''}`}
        >
          {/* ── Post Composer ── */}
          <div
            className={`${styles.composer} ${
              composerFocused || attachedSession ? styles.composerFocused : ''
            }`}
          >
            {isDemoActive && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'rgba(255, 184, 0, 0.1)',
                  border: '1px solid rgba(255, 184, 0, 0.3)',
                  color: 'var(--accent-gold)',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                {t.social.demoBlockedPost}
              </div>
            )}
            <div className={styles.composerTop}>
              <Avatar
                name={profile?.displayName || t.social.youLabel}
                src={profile?.avatar}
                size="md"
              />
              <div className={styles.composerInputWrap}>
                <textarea
                  className={styles.composerTextarea}
                  placeholder={t.social.whatsOnYourMind}
                  value={newPost}
                  disabled={isDemoActive}
                  onChange={(e) => setNewPost(e.target.value)}
                  onFocus={() => setComposerFocused(true)}
                  onBlur={() => {
                    if (!newPost.trim() && !attachedSession) setComposerFocused(false);
                  }}
                  rows={composerFocused || attachedSession ? 3 : 1}
                />

                {/* Attached Session Preview inside Composer */}
                {attachedSession && (
                  <div className={styles.sessionEmbed} style={{ marginTop: '12px' }}>
                    <div className={styles.sessionEmbedHeader}>
                      <span className={styles.sessionEmbedTitle}>
                        <Trophy size={16} className="text-gold" />
                        {t.social.aggregatedSession}
                      </span>
                      <button
                        type="button"
                        className={styles.modalClose}
                        onClick={() => setAttachedSession(null)}
                        aria-label={t.common.closeModal}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className={styles.sessionEmbedMetrics}>
                      <div className={styles.embedMetric}>
                        <span className={styles.embedMetricLabel}>{t.sessions.profit}</span>
                        {profile?.privacy?.showProfit ? (
                          <span
                            className={`${styles.embedMetricValue} ${
                              getSessionProfit(attachedSession) >= 0
                                ? styles.profitPos
                                : styles.profitNeg
                            }`}
                          >
                            {formatCurrency(getSessionProfit(attachedSession), currency, true)}
                          </span>
                        ) : (
                          <span className={styles.privateProfitBadge}>
                            <Lock size={13} /> {t.social.privateProfit}
                          </span>
                        )}
                      </div>
                      <div className={styles.embedMetric}>
                        <span className={styles.embedMetricLabel}>{t.social.eventsPlayed}</span>
                        <span className={styles.embedMetricValue}>
                          {attachedSession.eventCount}
                        </span>
                      </div>
                      <div className={styles.embedMetric}>
                        <span className={styles.embedMetricLabel}>{t.social.itmCashes}</span>
                        <span className={styles.embedMetricValue}>
                          {attachedSession.cashesCount}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={styles.composerBottom}>
              <div className={styles.composerTools}>
                <button
                  type="button"
                  disabled={isDemoActive}
                  className={`${styles.composerToolBtn} ${
                    attachedSession ? styles.composerToolBtnActive : ''
                  }`}
                  onClick={handleOpenSessionPicker}
                >
                  <Share2 size={14} />
                  {t.social.shareSession}
                </button>
              </div>

              <div className={styles.composerRight}>
                <span
                  className={`${styles.charCount} ${charOverLimit ? styles.charCountOver : ''}`}
                >
                  {charCount}/{MAX_POST_LENGTH}
                </span>
                <button
                  type="button"
                  className={styles.postBtn}
                  onClick={handlePostSubmit}
                  disabled={
                    isDemoActive ||
                    (!newPost.trim() && !attachedSession) ||
                    charOverLimit ||
                    isSubmittingPost
                  }
                >
                  <Send size={14} />
                  {isSubmittingPost ? t.social.posting : t.social.post}
                </button>
              </div>
            </div>
          </div>

          {/* ── Feed Mode Tabs (Global vs Following) ── */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleSwitchFeedMode('global')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                background: feedMode === 'global' ? 'var(--accent-blue-bg)' : 'var(--bg-glass)',
                color: feedMode === 'global' ? 'var(--accent-blue)' : 'var(--text-secondary)',
                border: `1px solid ${
                  feedMode === 'global' ? 'var(--accent-blue)' : 'var(--border-primary)'
                }`,
              }}
            >
              <Globe size={14} /> {t.social.communityFeedTab}
            </button>
            <button
              type="button"
              onClick={() => handleSwitchFeedMode('following')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 16px',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                background:
                  feedMode === 'following' ? 'var(--accent-purple-bg)' : 'var(--bg-glass)',
                color:
                  feedMode === 'following' ? 'var(--accent-purple)' : 'var(--text-secondary)',
                border: `1px solid ${
                  feedMode === 'following' ? 'var(--accent-purple)' : 'var(--border-primary)'
                }`,
              }}
            >
              <UserCheck size={14} /> {t.social.followingTab} ({following.length})
            </button>
          </div>

          {/* ── Feed ── */}
          <div className={styles.feed}>
            {isLoadingFeed ? (
              <div className={styles.empty}>
                <p className={styles.emptySubtitle}>{t.common.loading}</p>
              </div>
            ) : posts.length === 0 ? (
              <div className={styles.empty}>
                <div className={styles.emptyIcon}>♠</div>
                <p className={styles.emptyTitle}>
                  {feedMode === 'following' ? t.social.followingEmptyTitle : t.social.noPostsYet}
                </p>
                <p className={styles.emptySubtitle}>
                  {feedMode === 'following' ? t.social.followingEmptyDesc : t.social.followPlayers}
                </p>
              </div>
            ) : (
              posts
                .filter((post) => !blockedIdSet.has(post.authorId))
                .map((post, i) => {
                const author = getPostAuthor(post);
                const isLiked =
                  post.viewerHasKudoed || post.kudos.includes(profile?.id || '');
                const kudosCount = post.kudosCount ?? post.kudos.length;
                const commentsCount = post.commentsCount ?? post.comments.length;
                const isCommentsOpen = expandedComments[post.id] ?? false;
                const isAuthor = post.authorId === profile?.id;
                const canShowOwnProfit = !isAuthor || Boolean(profile?.privacy?.showProfit);
                const canShowOwnVolume = !isAuthor || Boolean(profile?.privacy?.showVolume ?? true);
                const canShowOwnITM = !isAuthor || Boolean(profile?.privacy?.showITM ?? true);
                const hasMonetaryProfit = canShowOwnProfit && hasSessionProfit(post.sessionData);
                const sessionProfit = hasMonetaryProfit
                  ? getSessionProfit(post.sessionData!)
                  : 0;
                const postCurrency =
                  post.sessionData?.currency || author.currency || currency;

                return (
                  <article
                    key={post.id}
                    id={`post-${post.id}`}
                    className={styles.postCard}
                    style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
                  >
                    {/* Header */}
                    <div className={styles.postHeader}>
                      <button
                        type="button"
                        className={styles.authorAvatarWrap}
                        onClick={() => handleViewProfile(post.authorId)}
                        aria-label={author.displayName}
                      >
                        <Avatar name={author.displayName} src={author.avatar} size="md" />
                      </button>
                      <div className={styles.postMeta}>
                        <div className={styles.postMetaTop}>
                          <button
                            type="button"
                            className={styles.authorName}
                            onClick={() => handleViewProfile(post.authorId)}
                          >
                            {author.displayName}
                          </button>
                          <span className={styles.authorUsername}>@{author.username}</span>
                          <PostTypeBadge type={post.type} />
                        </div>
                        <span className={styles.postTime}>
                          {formatRelativeTime(post.createdAt, locale)}
                        </span>
                      </div>
                      {isAuthor ? (
                        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {confirmDeletePostId === post.id ? (
                            <>
                              <button
                                type="button"
                                className={styles.actionBtn}
                                disabled={deletingId === post.id}
                                onClick={() => handleDeletePost(post.id)}
                                title={t.social.confirmDeletePost}
                                aria-label={t.common.confirm}
                                style={{ color: 'var(--accent-red)' }}
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className={styles.actionBtn}
                                onClick={() => setConfirmDeletePostId(null)}
                                title={t.common.cancel}
                                aria-label={t.common.cancel}
                              >
                                <X size={14} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={styles.actionBtn}
                              onClick={() => setConfirmDeletePostId(post.id)}
                              title={t.common.delete}
                              aria-label={t.common.delete}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      ) : (
                        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <button
                            type="button"
                            className={styles.actionBtn}
                            onClick={() => {
                              setReportReason('spam');
                              setReportDetails('');
                              setReportTarget({
                                targetType: 'post',
                                targetPostId: post.id,
                                targetUserId: post.authorId,
                              });
                            }}
                            title={t.social.reportBtn}
                            aria-label={t.social.reportBtn}
                          >
                            <Flag size={13} />
                          </button>
                          <button
                            type="button"
                            className={styles.actionBtn}
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  formatMessage('social.confirmBlockUser', {
                                    username: author.username,
                                  }),
                                )
                              ) {
                                return;
                              }
                              try {
                                await blockUser(post.authorId);
                                toast.success(t.social.blockedToast);
                              } catch {
                                toast.error(t.social.blockErrorToast);
                              }
                            }}
                            title={t.social.blockBtn}
                            aria-label={t.social.blockBtn}
                          >
                            <Ban size={13} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    {post.content && <p className={styles.postContent}>{post.content}</p>}

                    {/* Rich Session Embed */}
                    {post.sessionData && post.type === 'session_result' && (
                      <div
                        className={`${styles.sessionEmbed} ${
                          hasMonetaryProfit && sessionProfit < 0 ? styles.negativeProfit : ''
                        }`}
                      >
                        <div className={styles.sessionEmbedHeader}>
                          <span className={styles.sessionEmbedTitle}>
                            <Trophy size={16} className="text-gold" />
                            {t.social.sessionResultsTitle}
                          </span>
                          <span className={styles.sessionPickerMeta}>
                            {formatDate(
                              post.sessionData.date || new Date().toISOString(),
                              locale
                            )}
                            {post.sessionData.duration
                              ? ` · ${formatDuration(post.sessionData.duration)}`
                              : ''}
                          </span>
                        </div>
                        <div className={styles.sessionEmbedMetrics}>
                          <div className={styles.embedMetric}>
                            <span className={styles.embedMetricLabel}>{t.sessions.profit}</span>
                            {hasMonetaryProfit ? (
                              <span
                                className={`${styles.embedMetricValue} ${
                                  sessionProfit >= 0 ? styles.profitPos : styles.profitNeg
                                }`}
                              >
                                {formatCurrency(sessionProfit, postCurrency, true)}
                              </span>
                            ) : (
                              <span className={styles.privateProfitBadge}>
                                <Lock size={13} /> {t.social.privateProfit}
                              </span>
                            )}
                          </div>
                          <div className={styles.embedMetric}>
                            <span className={styles.embedMetricLabel}>
                              {t.social.eventsPlayed}
                            </span>
                            {canShowOwnVolume ? (
                              <span className={styles.embedMetricValue}>
                                {post.sessionData.eventCount || 0}
                              </span>
                            ) : (
                              <span className={styles.privateProfitBadge}>
                                <Lock size={13} />
                              </span>
                            )}
                          </div>
                          <div className={styles.embedMetric}>
                            <span className={styles.embedMetricLabel}>{t.social.itmCashes}</span>
                            {canShowOwnITM ? (
                              <span className={styles.embedMetricValue}>
                                {post.sessionData.cashesCount || 0}
                              </span>
                            ) : (
                              <span className={styles.privateProfitBadge}>
                                <Lock size={13} />
                              </span>
                            )}
                          </div>
                        </div>
                        {post.sessionData.platforms && post.sessionData.platforms.length > 0 && (
                          <div
                            style={{
                              marginTop: '12px',
                              paddingTop: '12px',
                              borderTop: '1px solid rgba(255,255,255,0.05)',
                              display: 'flex',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            {post.sessionData.platforms.map((p, idx) => (
                              <span
                                key={idx}
                                className={styles.typeBadge}
                                style={{ fontSize: '10px' }}
                              >
                                {platformLabels[p as keyof typeof platformLabels] || p}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Goal Completed Embed */}
                    {post.type === 'goal_completed' && post.data && (() => {
                      const formattedTarget = formatGoalTarget(post.data, postCurrency);
                      return (
                        <div
                          className={styles.sessionEmbed}
                          style={{
                            background:
                              'linear-gradient(to right, rgba(234, 179, 8, 0.1), rgba(234, 179, 8, 0.05))',
                            borderColor: 'rgba(234, 179, 8, 0.2)',
                          }}
                        >
                          <div className={styles.sessionEmbedHeader}>
                            <span className={styles.sessionEmbedTitle}>
                              <Target size={16} className="text-gold" />
                              {t.social.goalCompleted}
                            </span>
                          </div>
                          <div className={styles.sessionEmbedMetrics}>
                            <div className={styles.embedMetric} style={{ width: '100%' }}>
                              <span
                                className={styles.embedMetricValue}
                                style={{ fontSize: '16px', color: 'var(--text-primary)' }}
                              >
                                {String(post.data.goalTitle || '')}
                              </span>
                              <span
                                className={styles.embedMetricLabel}
                                style={{
                                  marginTop: '4px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                {formattedTarget !== null ? (
                                  <>
                                    {t.social.targetLabel} {formattedTarget}
                                  </>
                                ) : (
                                  <>
                                    <Lock size={11} /> {t.social.privateTarget}
                                  </>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Action Bar */}
                    <div className={styles.actionBar}>
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${
                          isLiked ? styles.actionBtnKudosActive : ''
                        }`}
                        onClick={() => handleToggleLike(post.id)}
                        aria-label={formatMessage('social.likeAria', { count: kudosCount })}
                      >
                        <Heart
                          size={16}
                          className={styles.actionIcon}
                          fill={isLiked ? 'currentColor' : 'none'}
                        />
                        {kudosCount > 0 && (
                          <span className={styles.actionCount}>{kudosCount}</span>
                        )}
                        <span className={styles.actionLabel}>
                          {kudosCount === 1 ? t.social.likeSingular : t.social.likePlural}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${
                          isCommentsOpen ? styles.actionBtnActive : ''
                        }`}
                        onClick={() => toggleComments(post.id)}
                        aria-label={formatMessage('social.commentAria', { count: commentsCount })}
                      >
                        <MessageCircle size={16} className={styles.actionIcon} />
                        {commentsCount > 0 && (
                          <span className={styles.actionCount}>{commentsCount}</span>
                        )}
                        <span className={styles.actionLabel}>{t.social.comment}</span>
                      </button>
                      <button
                        type="button"
                        className={styles.actionBtn}
                        style={{ marginLeft: 'auto' }}
                        onClick={() => handleSharePost(post)}
                        title={t.social.copyPostSummaryTitle}
                        aria-label={t.social.copyPostSummaryTitle}
                      >
                        <Share2 size={16} className={styles.actionIcon} />
                      </button>
                    </div>

                    {/* Comments */}
                    {isCommentsOpen && (
                      <div className={styles.commentsSection}>
                        {commentsCount > post.comments.length && (
                          <button
                            type="button"
                            onClick={() => handleLoadAllComments(post.id)}
                            disabled={loadingCommentsPostId === post.id}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--accent-blue-light)',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: loadingCommentsPostId === post.id ? 'wait' : 'pointer',
                              padding: '0 0 10px',
                              display: 'inline-block',
                            }}
                          >
                            {loadingCommentsPostId === post.id
                              ? t.common.loading
                              : formatMessage('social.viewAllComments', { count: commentsCount })}
                          </button>
                        )}
                        {post.comments.length > 0 && (
                          <div className={styles.commentsList}>
                            {post.comments
                              .filter((c) => !blockedIdSet.has(c.authorId))
                              .map((c) => {
                              const cAuthor = getCommentAuthor(c);
                              const isCommentAuthor = c.authorId === profile?.id;
                              return (
                                <div key={c.id} className={styles.commentItem}>
                                  <button
                                    type="button"
                                    className={styles.authorAvatarWrap}
                                    onClick={() => handleViewProfile(c.authorId)}
                                    aria-label={cAuthor.displayName}
                                  >
                                    <Avatar
                                      name={cAuthor.displayName}
                                      src={cAuthor.avatar}
                                      size="sm"
                                    />
                                  </button>
                                  <div className={styles.commentBubble}>
                                    <button
                                      type="button"
                                      className={styles.commentAuthorName}
                                      onClick={() => handleViewProfile(c.authorId)}
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        padding: 0,
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        alignSelf: 'flex-start',
                                      }}
                                    >
                                      {cAuthor.displayName}
                                    </button>
                                    <span className={styles.commentText}>{c.content}</span>
                                    <span className={styles.commentTime}>
                                      {formatRelativeTime(c.createdAt, locale)}
                                    </span>
                                  </div>
                                  {(isCommentAuthor || isAuthor) ? (
                                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '2px' }}>
                                      {confirmDeleteCommentId === c.id ? (
                                        <>
                                          <button
                                            type="button"
                                            className={styles.deleteCommentBtn}
                                            disabled={deletingId === c.id}
                                            onClick={() => handleDeleteComment(post.id, c.id)}
                                            title={t.social.confirmDeleteComment}
                                            aria-label={t.common.confirm}
                                            style={{ color: 'var(--accent-red)' }}
                                          >
                                            <Check size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            className={styles.deleteCommentBtn}
                                            onClick={() => setConfirmDeleteCommentId(null)}
                                            title={t.common.cancel}
                                            aria-label={t.common.cancel}
                                          >
                                            <X size={12} />
                                          </button>
                                        </>
                                      ) : (
                                        <button
                                          type="button"
                                          className={styles.deleteCommentBtn}
                                          onClick={() => setConfirmDeleteCommentId(c.id)}
                                          title={t.social.deleteCommentTitle}
                                          aria-label={t.social.deleteCommentTitle}
                                        >
                                          <Trash2 size={12} />
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className={styles.deleteCommentBtn}
                                      style={{ marginLeft: 'auto' }}
                                      onClick={() => {
                                        setReportReason('spam');
                                        setReportDetails('');
                                        setReportTarget({
                                          targetType: 'comment',
                                          targetCommentId: c.id,
                                          targetUserId: c.authorId,
                                        });
                                      }}
                                      title={t.social.reportBtn}
                                      aria-label={t.social.reportBtn}
                                    >
                                      <Flag size={11} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div className={styles.commentInputRow}>
                          <Avatar
                            name={profile?.displayName || t.social.youLabel}
                            src={profile?.avatar}
                            size="sm"
                          />
                          <div className={styles.commentInputWrap}>
                            <input
                              type="text"
                              className={styles.commentInput}
                              placeholder={t.social.writeComment}
                              maxLength={500}
                              disabled={isDemoActive}
                              value={commentInputs[post.id] || ''}
                              onChange={(e) =>
                                setCommentInputs((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleComment(post.id);
                              }}
                            />
                            <button
                              type="button"
                              className={styles.commentSendBtn}
                              onClick={() => handleComment(post.id)}
                              aria-label={t.social.comment}
                              disabled={
                                isDemoActive ||
                                !commentInputs[post.id]?.trim() ||
                                submittingCommentPostId === post.id
                              }
                            >
                              <Send size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
            {hasMore && posts.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '1.5rem 0' }}>
                <button
                  type="button"
                  className={styles.actionBtn}
                  style={{ padding: '8px 24px', fontSize: '13px' }}
                  disabled={isLoadingMore}
                  onClick={handleLoadMore}
                >
                  {isLoadingMore ? t.common.loading : t.social.loadMore}
                </button>
              </div>
            )}
          </div>
        </main>

        {/* ── Sidebar ── */}
        <aside
          className={`${styles.sidebar} ${
            mobileSection === 'leaderboard' || mobileSection === 'discover'
              ? styles.sidebarMobileVisible
              : ''
          }`}
        >
          <div
            className={`${styles.sidebarCard} ${
              mobileSection === 'discover' ? styles.hideOnMobileTab : ''
            }`}
          >
            <h3 className={styles.sidebarTitle}>
              <Flame size={16} style={{ color: 'var(--accent-gold)' }} />
              {t.social.grindersLeaderboard}
            </h3>
            <div className={styles.trendingList}>
              {leaderboard.length === 0 ? (
                <div className={styles.sidebarEmpty}>{t.social.noRankingsYet}</div>
              ) : (
                leaderboard.slice(0, 10).map((entry, i) => {
                  const entryCurrency = entry.currency || currency;
                  return (
                    <button
                      type="button"
                      key={entry.id}
                      className={styles.trendingItem}
                      onClick={() => handleViewProfile(entry.id)}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: 0,
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            width: '22px',
                            fontSize: '12px',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 800,
                            color:
                              i === 0
                                ? 'var(--accent-gold)'
                                : i === 1
                                  ? 'var(--accent-blue)'
                                  : 'var(--text-muted)',
                          }}
                        >
                          #{i + 1}
                        </span>
                        <Avatar name={entry.name} src={entry.avatar} size="sm" />
                        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {entry.name}{' '}
                            {entry.id === profile?.id && (
                              <small style={{ color: 'var(--accent-blue)' }}>
                                {t.social.youBadge}
                              </small>
                            )}
                          </span>
                          <span
                            style={{
                              fontSize: '11px',
                              fontFamily: 'var(--font-mono)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {entry.mttsLogged} {t.social.mttsLabel} · {entry.sessionsLogged}{' '}
                            {t.social.sessionsLabel}
                            {entry.roi !== null && entry.roi !== undefined
                              ? ` · ${formatPercent(entry.roi)} ROI`
                              : ''}
                          </span>
                        </div>
                      </div>
                      {entry.netProfit !== null ? (
                        <span
                          style={{
                            fontSize: '12px',
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            flexShrink: 0,
                            color:
                              entry.netProfit >= 0 ? 'var(--accent-green)' : 'var(--accent-red)',
                          }}
                        >
                          {formatCurrency(entry.netProfit, entryCurrency, true)}
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '11px',
                            color: 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            flexShrink: 0,
                          }}
                        >
                          <Lock size={10} /> {t.social.privateProfit}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div
            className={`${styles.sidebarCard} ${
              mobileSection === 'leaderboard' ? styles.hideOnMobileTab : ''
            }`}
          >
            <h3 className={styles.sidebarTitle}>
              <Users size={16} className="text-purple" />
              {t.social.suggestedPlayers}
            </h3>
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                value={discoverSearch}
                onChange={(e) => setDiscoverSearch(e.target.value)}
                placeholder={t.social.discoverSearchPlaceholder}
                style={{ paddingLeft: '32px' }}
              />
            </div>
            {isSearchingPlayers ? (
              <div className={styles.sidebarEmpty}>{t.common.loading}</div>
            ) : suggestedPlayers.length === 0 ? (
              <div className={styles.sidebarEmpty}>{t.social.noNewPlayers}</div>
            ) : (
              <div className={styles.suggestedList}>
                {suggestedPlayers.map((p) => {
                  const isFollowed = following.includes(p.id);
                  return (
                    <div key={p.id} className={styles.suggestedItem}>
                      <button
                        type="button"
                        className={styles.authorAvatarWrap}
                        onClick={() => handleViewProfile(p.id)}
                        aria-label={p.displayName}
                      >
                        <Avatar name={p.displayName} src={p.avatar} size="md" />
                      </button>
                      <div className={styles.suggestedInfo}>
                        <button
                          type="button"
                          className={styles.suggestedName}
                          onClick={() => handleViewProfile(p.id)}
                        >
                          {p.displayName}
                        </button>
                        <span className={styles.suggestedUsername}>@{p.username}</span>
                      </div>
                      <button
                        type="button"
                        disabled={pendingFollowId === p.id || isFollowed}
                        className={styles.followBtn}
                        onClick={() => handleFollowUser(p.id)}
                      >
                        {isFollowed ? t.profile.following : t.profile.follow}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {sessionPickerModalNode}

      {selectedProfile && (
        <PublicProfileModal
          selectedProfile={selectedProfile}
          onClose={() => setSelectedProfile(null)}
        />
      )}

      {reportTarget && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => !isSubmittingReport && setReportTarget(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t.social.reportModalTitle}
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
              maxHeight: '90dvh',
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
                {t.social.reportModalTitle}
              </h3>
              <button
                type="button"
                disabled={isSubmittingReport}
                aria-label={t.common.closeModal}
                onClick={() => setReportTarget(null)}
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

            <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {t.social.reportReasonLabel}
            </label>
            <select
              value={reportReason}
              disabled={isSubmittingReport}
              onChange={(e) => setReportReason(e.target.value as ReportReason)}
            >
              {(Object.keys(t.social.reportReasons) as ReportReason[]).map((r) => (
                <option key={r} value={r}>
                  {t.social.reportReasons[r]}
                </option>
              ))}
            </select>

            <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {t.social.reportDetailsLabel}
            </label>
            <textarea
              maxLength={500}
              rows={3}
              disabled={isSubmittingReport}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder={t.social.reportDetailsPlaceholder}
            />

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
              <button
                type="button"
                disabled={isSubmittingReport}
                onClick={() => setReportTarget(null)}
                style={{
                  padding: '8px 14px',
                  minHeight: '40px',
                  borderRadius: 'var(--radius-md)',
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
                disabled={isSubmittingReport}
                onClick={async () => {
                  if (!reportTarget) return;
                  setIsSubmittingReport(true);
                  try {
                    await reportContent({
                      ...reportTarget,
                      reason: reportReason,
                      details: reportDetails,
                    });
                    toast.success(t.social.reportSuccessToast);
                    setReportTarget(null);
                    setReportDetails('');
                  } catch {
                    toast.error(t.social.reportErrorToast);
                  } finally {
                    setIsSubmittingReport(false);
                  }
                }}
                style={{
                  padding: '8px 16px',
                  minHeight: '40px',
                  borderRadius: 'var(--radius-md)',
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
        </div>,
        document.body,
      )}
    </div>
  );
}
