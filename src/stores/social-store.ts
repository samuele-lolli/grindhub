import { create } from 'zustand';
import type { SocialPost, CommunityLeaderboardEntry } from '@/types';
import { socialService, type CreatePostInput } from '@/lib/services/social-service';
import { useProfileStore } from './profile-store';

export type SocialFeedMode = 'global' | 'following';

interface SocialState {
  feed: SocialPost[];
  feedMode: SocialFeedMode;
  following: string[];
  followersCount: number;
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
  isFollowing: (userId: string) => boolean;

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

      set((state) => ({
        feed: state.feed.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments,
                commentsCount: comments.length,
              }
            : p,
        ),
      }));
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

  isFollowing: (userId) => get().following.includes(userId),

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
      hasMore: true,
      isLoadingFeed: false,
      isLoadingMore: false,
      leaderboard: [],
    });
  },
}));
