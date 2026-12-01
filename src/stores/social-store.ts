import { create } from 'zustand';
import type {
  SocialPost,
  CommunityLeaderboardEntry,
  BlockedUserEntry,
  ReportTargetType,
  ReportReason,
} from '@/types';
import { socialService, type CreatePostInput } from '@/lib/services/social-service';
import { emitCrossTabSync } from '@/lib/cross-tab-sync';
import { useProfileStore } from './profile-store';

export type SocialFeedMode = 'global' | 'following';

interface SocialState {
  feed: SocialPost[];
  feedMode: SocialFeedMode;
  following: string[];
  followersCount: number;
  blockedUsers: BlockedUserEntry[];
  hasMore: boolean;
  isLoadingFeed: boolean;
  isLoadingMore: boolean;
  leaderboard: CommunityLeaderboardEntry[];
}

interface SocialActions {
  loadFeed: (mode?: SocialFeedMode) => Promise<void>;
  loadMore: () => Promise<void>;

  addPost: (post: CreatePostInput) => Promise<SocialPost>;
  toggleLike: (postId: string) => Promise<void>;
  addComment: (postId: string, content: string) => Promise<void>;
  loadAllComments: (postId: string) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  deleteComment: (postId: string, commentId: string) => Promise<void>;

  followUser: (followingId: string) => Promise<void>;
  unfollowUser: (followingId: string) => Promise<void>;
  loadFollows: (userId: string) => Promise<void>;

  loadBlockedUsers: (userId: string) => Promise<void>;
  blockUser: (blockedId: string) => Promise<void>;
  unblockUser: (blockedId: string) => Promise<void>;
  reportContent: (params: {
    targetType: ReportTargetType;
    targetPostId?: string;
    targetCommentId?: string;
    targetUserId?: string;
    reason: ReportReason;
    details?: string;
  }) => Promise<void>;

  setPosts: (posts: SocialPost[], hasMore?: boolean) => void;
  setFollowing: (userIds: string[]) => void;
  setFollowersCount: (count: number) => void;
  setLeaderboard: (entries: CommunityLeaderboardEntry[]) => void;
  loadLeaderboard: () => Promise<void>;
  resetSocialState: () => void;
}

type SocialStore = SocialState & SocialActions;

const pendingLikes = new Set<string>();
const pendingFollows = new Set<string>();
let feedRequestSeq = 0;

export const useSocialStore = create<SocialStore>()((set, get) => ({
  feed: [],
  feedMode: 'global',
  following: [],
  followersCount: 0,
  blockedUsers: [],
  hasMore: true,
  isLoadingFeed: false,
  isLoadingMore: false,
  leaderboard: [],

  loadFeed: async (mode) => {
    const targetMode = mode ?? get().feedMode;
    const currentUserId = useProfileStore.getState().profile?.id;
    const seq = ++feedRequestSeq;

    set({ feedMode: targetMode, isLoadingFeed: true });
    try {
      const { posts, hasMore } = await socialService.fetchFeed(
        targetMode,
        null,
        20,
        currentUserId,
      );
      if (seq !== feedRequestSeq) return;
      if (currentUserId && useProfileStore.getState().profile?.id !== currentUserId) return;

      set({
        feed: posts,
        hasMore,
        isLoadingFeed: false,
      });
    } catch (error) {
      if (seq === feedRequestSeq) {
        set({ isLoadingFeed: false });
      }
      console.error('Failed to load social feed:', error);
      throw error;
    }
  },

  loadMore: async () => {
    const { isLoadingMore, isLoadingFeed, hasMore, feed, feedMode } = get();
    if (isLoadingMore || isLoadingFeed || !hasMore || feed.length === 0) return;

    const lastPost = feed[feed.length - 1];
    const currentUserId = useProfileStore.getState().profile?.id;
    const seq = feedRequestSeq;

    set({ isLoadingMore: true });
    try {
      const { posts: morePosts, hasMore: nextHasMore } = await socialService.fetchFeed(
        feedMode,
        { createdAt: lastPost.createdAt, id: lastPost.id },
        20,
        currentUserId,
      );
      if (seq !== feedRequestSeq) return;
      if (currentUserId && useProfileStore.getState().profile?.id !== currentUserId) return;

      set((state) => {
        const existingIds = new Set(state.feed.map((p) => p.id));
        const uniqueNew = morePosts.filter((p) => !existingIds.has(p.id));
        return {
          feed: [...state.feed, ...uniqueNew],
          hasMore: nextHasMore,
          isLoadingMore: false,
        };
      });
    } catch (error) {
      if (seq === feedRequestSeq) {
        set({ isLoadingMore: false });
      }
      console.error('Failed to load more posts:', error);
      throw error;
    }
  },

  addPost: async (post) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const newPost = await socialService.createPost(userId, post);
      if (useProfileStore.getState().profile?.id !== userId) {
        return newPost;
      }

      set((state) => ({
        feed: [newPost, ...state.feed],
      }));
      emitCrossTabSync(userId, ['social']);
      return newPost;
    } catch (error) {
      console.error('Failed to add post:', error);
      throw error;
    }
  },

  toggleLike: async (postId) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId || pendingLikes.has(postId)) return;

    const post = get().feed.find((p) => p.id === postId);
    if (!post) return;

    const hasLiked = post.viewerHasKudoed || post.kudos.includes(userId);
    pendingLikes.add(postId);

    // Optimistic update (syncing both count/boolean and legacy `kudos` array)
    set((state) => ({
      feed: state.feed.map((p) => {
        if (p.id !== postId) return p;
        const nextKudos = hasLiked
          ? p.kudos.filter((id) => id !== userId)
          : Array.from(new Set([...p.kudos, userId]));
        return {
          ...p,
          viewerHasKudoed: !hasLiked,
          kudosCount: Math.max(0, p.kudosCount + (hasLiked ? -1 : 1)),
          kudos: nextKudos,
        };
      }),
    }));

    try {
      await socialService.toggleKudos(userId, postId, !hasLiked);
      emitCrossTabSync(userId, ['social']);
    } catch (error) {
      console.error('Failed to toggle like:', error);
      // Rollback optimistic update cleanly without duplicates
      set((state) => ({
        feed: state.feed.map((p) => {
          if (p.id !== postId) return p;
          const rolledBackKudos = hasLiked
            ? Array.from(new Set([...p.kudos, userId]))
            : p.kudos.filter((id) => id !== userId);
          return {
            ...p,
            viewerHasKudoed: hasLiked,
            kudosCount: Math.max(0, p.kudosCount + (hasLiked ? 1 : -1)),
            kudos: rolledBackKudos,
          };
        }),
      }));
      throw error;
    } finally {
      pendingLikes.delete(postId);
    }
  },

  addComment: async (postId, content) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const comment = await socialService.addComment(userId, postId, content);
      if (useProfileStore.getState().profile?.id !== userId) return;

      set((state) => ({
        feed: state.feed.map((p) => {
          if (p.id !== postId) return p;
          return {
            ...p,
            comments: [...p.comments, comment],
            commentsCount: p.commentsCount + 1,
          };
        }),
      }));
      emitCrossTabSync(userId, ['social']);
    } catch (error) {
      console.error('Failed to add comment:', error);
      throw error;
    }
  },

  loadAllComments: async (postId) => {
    const userId = useProfileStore.getState().profile?.id;
    try {
      const comments = await socialService.fetchPostComments(postId);
      if (userId && useProfileStore.getState().profile?.id !== userId) return;

      set((state) => {
        const blockedSet = new Set(state.blockedUsers.map((b) => b.id));
        const visibleComments = comments.filter((c) => !blockedSet.has(c.authorId));
        return {
          feed: state.feed.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  comments: visibleComments,
                  commentsCount: visibleComments.length,
                }
              : p,
          ),
        };
      });
    } catch (error) {
      console.error('Failed to load post comments:', error);
      throw error;
    }
  },

  deletePost: async (postId) => {
    const userId = useProfileStore.getState().profile?.id;
    try {
      await socialService.deletePost(postId);
      if (userId && useProfileStore.getState().profile?.id !== userId) return;
      set((state) => ({ feed: state.feed.filter((p) => p.id !== postId) }));
      emitCrossTabSync(userId, ['social']);
    } catch (error) {
      console.error('Failed to delete post:', error);
      throw error;
    }
  },

  deleteComment: async (postId, commentId) => {
    const userId = useProfileStore.getState().profile?.id;
    try {
      await socialService.deleteComment(commentId);
      if (userId && useProfileStore.getState().profile?.id !== userId) return;
      set((state) => ({
        feed: state.feed.map((p) => {
          if (p.id !== postId) return p;
          return {
            ...p,
            comments: p.comments.filter((c) => c.id !== commentId),
            commentsCount: Math.max(0, p.commentsCount - 1),
          };
        }),
      }));
      emitCrossTabSync(userId, ['social']);
    } catch (error) {
      console.error('Failed to delete comment:', error);
      throw error;
    }
  },

  followUser: async (followingId) => {
    const followerId = useProfileStore.getState().profile?.id;
    if (!followerId || followerId === followingId) return;
    if (pendingFollows.has(followingId) || get().following.includes(followingId)) return;

    pendingFollows.add(followingId);
    set((state) => ({ following: Array.from(new Set([...state.following, followingId])) }));

    try {
      await socialService.followUser(followerId, followingId);
      emitCrossTabSync(followerId, ['social']);
      if (
        get().feedMode === 'following' &&
        useProfileStore.getState().profile?.id === followerId
      ) {
        void get().loadFeed('following').catch(console.error);
      }
    } catch (error) {
      console.error('Failed to follow user:', error);
      set((state) => ({ following: state.following.filter((id) => id !== followingId) }));
      throw error;
    } finally {
      pendingFollows.delete(followingId);
    }
  },

  unfollowUser: async (followingId) => {
    const followerId = useProfileStore.getState().profile?.id;
    if (!followerId || pendingFollows.has(followingId)) return;

    const wasFollowing = get().following.includes(followingId);
    if (!wasFollowing) return;

    const prunedPosts =
      get().feedMode === 'following'
        ? get().feed.filter((p) => p.authorId === followingId)
        : [];

    pendingFollows.add(followingId);
    set((state) => ({
      following: state.following.filter((id) => id !== followingId),
      ...(state.feedMode === 'following'
        ? { feed: state.feed.filter((p) => p.authorId !== followingId) }
        : {}),
    }));

    try {
      await socialService.unfollowUser(followerId, followingId);
      emitCrossTabSync(followerId, ['social']);
    } catch (error) {
      console.error('Failed to unfollow user:', error);
      set((state) => {
        const nextFollowing = Array.from(new Set([...state.following, followingId]));
        if (state.feedMode === 'following' && prunedPosts.length > 0) {
          const existingIds = new Set(state.feed.map((p) => p.id));
          const restored = [
            ...state.feed,
            ...prunedPosts.filter((p) => !existingIds.has(p.id)),
          ].sort((a, b) => {
            const d = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            return d !== 0 ? d : b.id.localeCompare(a.id);
          });
          return { following: nextFollowing, feed: restored };
        }
        return { following: nextFollowing };
      });
      throw error;
    } finally {
      pendingFollows.delete(followingId);
    }
  },

  loadFollows: async (userId) => {
    try {
      const [followingIds, followersCount] = await Promise.all([
        socialService.fetchFollowing(userId),
        socialService.fetchFollowersCount(userId),
      ]);
      if (useProfileStore.getState().profile?.id !== userId) return;
      set({ following: followingIds, followersCount });
    } catch (error) {
      console.error('Failed to reload follows:', error);
    }
  },

  loadBlockedUsers: async (userId) => {
    try {
      const blockedUsers = await socialService.fetchBlockedUsers(userId);
      if (useProfileStore.getState().profile?.id !== userId) return;
      set({ blockedUsers });
    } catch (error) {
      console.error('Failed to load blocked users:', error);
    }
  },

  blockUser: async (blockedId) => {
    const blockerId = useProfileStore.getState().profile?.id;
    if (!blockerId || blockerId === blockedId) return;

    await socialService.blockUser(blockerId, blockedId);
    if (useProfileStore.getState().profile?.id !== blockerId) return;

    set((state) => ({
      following: state.following.filter((id) => id !== blockedId),
      feed: state.feed
        .filter((p) => p.authorId !== blockedId)
        .map((p) => {
          const remainingComments = p.comments.filter((c) => c.authorId !== blockedId);
          return remainingComments.length === p.comments.length
            ? p
            : {
                ...p,
                comments: remainingComments,
                commentsCount: Math.max(remainingComments.length, p.commentsCount - (p.comments.length - remainingComments.length)),
              };
        }),
    }));

    const currentPlayers = useProfileStore.getState().players;
    if (currentPlayers.some((p) => p.id === blockedId)) {
      useProfileStore.getState().setPlayers(currentPlayers.filter((p) => p.id !== blockedId));
    }

    void Promise.allSettled([
      get().loadBlockedUsers(blockerId),
      get().loadFollows(blockerId),
      get().loadLeaderboard(),
    ]);
    emitCrossTabSync(blockerId, ['social', 'profile']);
  },

  unblockUser: async (blockedId) => {
    const blockerId = useProfileStore.getState().profile?.id;
    if (!blockerId) return;

    await socialService.unblockUser(blockerId, blockedId);
    if (useProfileStore.getState().profile?.id !== blockerId) return;

    set((state) => ({
      blockedUsers: state.blockedUsers.filter((b) => b.id !== blockedId),
    }));
    void Promise.allSettled([get().loadFeed(), get().loadLeaderboard()]);
    emitCrossTabSync(blockerId, ['social']);
  },

  reportContent: async (params) => {
    const reporterId = useProfileStore.getState().profile?.id;
    if (!reporterId) throw new Error('User not authenticated');
    await socialService.submitReport({
      reporterId,
      ...params,
    });
  },

  setPosts: (posts, hasMore) =>
    set({ feed: posts, hasMore: hasMore !== undefined ? hasMore : posts.length >= 20 }),
  setFollowing: (userIds) => set({ following: userIds }),
  setFollowersCount: (count) => set({ followersCount: count }),
  setLeaderboard: (entries) => set({ leaderboard: entries }),

  loadLeaderboard: async () => {
    const userId = useProfileStore.getState().profile?.id;
    try {
      const entries = await socialService.fetchCommunityLeaderboard();
      if (userId && useProfileStore.getState().profile?.id !== userId) return;
      set({ leaderboard: entries });
    } catch (error) {
      console.error('Failed to fetch community leaderboard:', error);
      throw error;
    }
  },

  resetSocialState: () => {
    feedRequestSeq++;
    pendingLikes.clear();
    pendingFollows.clear();
    set({
      feed: [],
      feedMode: 'global',
      following: [],
      followersCount: 0,
      blockedUsers: [],
      hasMore: true,
      isLoadingFeed: false,
      isLoadingMore: false,
      leaderboard: [],
    });
  },
}));
