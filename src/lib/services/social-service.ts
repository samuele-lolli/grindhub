import { supabase } from '../supabase';
import type {
  SocialPost,
  SocialSessionSnapshot,
  PostComment,
  PostType,
  SocialAuthorSummary,
  CommunityLeaderboardEntry,
  Currency,
  FollowSummary,
  BlockedUserEntry,
  ReportTargetType,
  ReportReason,
} from '@/types';

function normalizeCurrency(raw: unknown): Currency | undefined {
  return raw === 'USD' || raw === 'GBP' || raw === 'EUR' ? raw : undefined;
}

function mapJoinedAuthor(raw: unknown): SocialAuthorSummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = Array.isArray(raw)
    ? (raw[0] as Record<string, unknown> | undefined)
    : (raw as Record<string, unknown>);
  if (!p || !p.id) return undefined;
  return {
    id: String(p.id),
    username: String(p.username || 'player'),
    displayName: String(p.displayName ?? p.display_name ?? 'Grinder'),
    avatar: String(p.avatar ?? p.avatar_url ?? ''),
    currency: normalizeCurrency(p.currency ?? p.display_currency),
  };
}

/**
 * Strips non-whitelisted fields (especially private `notes`) from session snapshots
 * before persisting to `social_posts.session_data`.
 */
export function sanitizeSessionSnapshot(
  raw?: SocialSessionSnapshot | null,
  includeMonetary = true,
): SocialSessionSnapshot | undefined {
  if (!raw) return undefined;
  const clean: SocialSessionSnapshot = {};
  if (raw.id !== undefined) clean.id = raw.id;
  if (raw.date !== undefined) clean.date = raw.date;
  if (Array.isArray(raw.platforms)) clean.platforms = raw.platforms;
  if (typeof raw.duration === 'number' && Number.isFinite(raw.duration)) {
    clean.duration = raw.duration;
  }
  if (typeof raw.eventCount === 'number' && Number.isFinite(raw.eventCount)) {
    clean.eventCount = raw.eventCount;
  }
  if (typeof raw.cashesCount === 'number' && Number.isFinite(raw.cashesCount)) {
    clean.cashesCount = raw.cashesCount;
  }
  if (raw.currency) {
    clean.currency = raw.currency;
  }
  if (includeMonetary) {
    if (typeof raw.totalBuyIns === 'number' && Number.isFinite(raw.totalBuyIns)) {
      clean.totalBuyIns = raw.totalBuyIns;
    }
    if (typeof raw.totalCashes === 'number' && Number.isFinite(raw.totalCashes)) {
      clean.totalCashes = raw.totalCashes;
    }
  }
  return clean;
}

function mapFeedPost(d: Record<string, unknown>, currentUserId?: string): SocialPost {
  const rawComments = Array.isArray(d.comments)
    ? (d.comments as Record<string, unknown>[])
    : Array.isArray(d.social_comments)
      ? (d.social_comments as Record<string, unknown>[])
      : [];

  const comments: PostComment[] = rawComments
    .map((c) => ({
      id: String(c.id),
      authorId: String(c.authorId ?? c.author_id),
      author: mapJoinedAuthor(c.author),
      content: String(c.content || ''),
      createdAt: String(c.createdAt ?? c.created_at ?? new Date().toISOString()),
    }))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const kudosCount = Number(d.kudosCount ?? d.kudos_count ?? 0);
  const viewerHasKudoed = Boolean(d.viewerHasKudoed ?? d.viewer_has_kudoed ?? false);
  const commentsCount = Number(d.commentsCount ?? d.comments_count ?? comments.length);

  // Keep `kudos` array populated for smooth backward compatibility alongside `kudosCount`/`viewerHasKudoed`
  const kudos: string[] = Array.isArray(d.kudos)
    ? (d.kudos as string[])
    : viewerHasKudoed && currentUserId
      ? [currentUserId]
      : [];

  const rawSessionData = (d.sessionData ?? d.session_data) as SocialSessionSnapshot | null | undefined;
  const author = mapJoinedAuthor(d.author);

  const sessionData: SocialSessionSnapshot | undefined = rawSessionData
    ? {
        ...rawSessionData,
        currency: rawSessionData.currency ?? author?.currency,
      }
    : undefined;

  return {
    id: String(d.id),
    authorId: String(d.authorId ?? d.author_id),
    author,
    type: (d.type as PostType) || 'text',
    content: String(d.content || ''),
    data: (d.data as Record<string, unknown> | undefined) || undefined,
    sessionData,
    isPublic: Boolean(d.isPublic ?? d.is_public ?? true),
    kudos,
    kudosCount,
    viewerHasKudoed,
    comments,
    commentsCount,
    createdAt: String(d.createdAt ?? d.created_at ?? new Date().toISOString()),
  };
}

export interface FeedCursor {
  createdAt: string;
  id: string;
}

export interface UserSocialExport {
  posts: Record<string, unknown>[];
  comments: Record<string, unknown>[];
  kudos: Record<string, unknown>[];
  following: Record<string, unknown>[];
  blockedUsers: Record<string, unknown>[];
}

export type CreatePostInput = Omit<
  SocialPost,
  'id' | 'createdAt' | 'kudos' | 'kudosCount' | 'viewerHasKudoed' | 'comments' | 'commentsCount'
>;

/**
 * Service for managing social posts, keyset-paginated feed, kudos, leaderboard,
 * follows, and GDPR social export via Supabase.
 */
export const socialService = {
  /**
   * Fetches keyset-paginated social posts via `fetch_social_feed` RPC
   * supporting `'global'` and server-side `'following'` modes.
   */
  async fetchFeed(
    mode: 'global' | 'following' = 'global',
    cursor?: FeedCursor | null,
    limit = 20,
    currentUserId?: string,
  ): Promise<{ posts: SocialPost[]; hasMore: boolean }> {
    const { data, error } = await supabase.rpc('fetch_social_feed', {
      p_mode: mode,
      p_cursor_created_at: cursor?.createdAt ?? null,
      p_cursor_id: cursor?.id ?? null,
      p_limit: limit,
    });

    if (error) throw error;
    if (!data) return { posts: [], hasMore: false };

    if (Array.isArray(data)) {
      const posts = (data as Record<string, unknown>[]).map((row) =>
        mapFeedPost(row, currentUserId),
      );
      return { posts, hasMore: posts.length >= limit };
    }

    const payload = data as {
      posts?: Record<string, unknown>[];
      hasMore?: boolean;
      has_more?: boolean;
    };
    const rawPosts = Array.isArray(payload.posts) ? payload.posts : [];
    const posts = rawPosts.map((row) => mapFeedPost(row, currentUserId));

    return {
      posts,
      hasMore: Boolean(payload.hasMore ?? payload.has_more ?? posts.length >= limit),
    };
  },

  async createPost(userId: string, post: CreatePostInput): Promise<SocialPost> {
    const safeSessionData = post.sessionData
      ? sanitizeSessionSnapshot(post.sessionData, true)
      : null;

    const { data, error } = await supabase
      .from('social_posts')
      .insert({
        author_id: userId,
        type: post.type,
        content: post.content,
        data: post.data || null,
        session_data: safeSessionData || null,
        is_public: post.isPublic,
      })
      .select(`
        *,
        author:profiles!social_posts_author_id_fkey ( id, username, display_name, avatar_url, display_currency )
      `)
      .single();

    if (error) throw error;

    const author = mapJoinedAuthor(data.author);
    return {
      id: data.id,
      authorId: data.author_id,
      author,
      type: data.type as PostType,
      content: data.content,
      data: data.data || undefined,
      sessionData: data.session_data
        ? {
            ...(data.session_data as SocialSessionSnapshot),
            currency: (data.session_data as SocialSessionSnapshot).currency ?? author?.currency,
          }
        : undefined,
      isPublic: data.is_public,
      kudos: [],
      kudosCount: 0,
      viewerHasKudoed: false,
      comments: [],
      commentsCount: 0,
      createdAt: data.created_at,
    };
  },

  async toggleKudos(userId: string, postId: string, isAdding: boolean): Promise<void> {
    if (isAdding) {
      const { error } = await supabase
        .from('social_kudos')
        .insert({ post_id: postId, user_id: userId });
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('social_kudos')
        .delete()
        .match({ post_id: postId, user_id: userId });
      if (error) throw error;
    }
  },

  async addComment(userId: string, postId: string, content: string): Promise<PostComment> {
    const { data, error } = await supabase
      .from('social_comments')
      .insert({
        post_id: postId,
        author_id: userId,
        content,
      })
      .select(`
        *,
        author:profiles!social_comments_author_id_fkey ( id, username, display_name, avatar_url, display_currency )
      `)
      .single();

    if (error) throw error;

    return {
      id: data.id,
      authorId: data.author_id,
      author: mapJoinedAuthor(data.author),
      content: data.content,
      createdAt: data.created_at,
    };
  },

  async deletePost(postId: string): Promise<void> {
    const { error } = await supabase.from('social_posts').delete().eq('id', postId);
    if (error) throw error;
  },

  async deleteComment(commentId: string): Promise<void> {
    const { error } = await supabase.from('social_comments').delete().eq('id', commentId);
    if (error) throw error;
  },

  /**
   * Fetches all comments for a specific post (paginated) ordered oldest-first (`created_at ASC, id ASC`)
   * with joined author summary including `display_currency`.
   */
  async fetchPostComments(postId: string): Promise<PostComment[]> {
    const PAGE_SIZE = 1000;
    const allRows: Record<string, unknown>[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('social_comments')
        .select(`
          id,
          post_id,
          author_id,
          content,
          created_at,
          author:profiles!social_comments_author_id_fkey ( id, username, display_name, avatar_url, display_currency )
        `)
        .eq('post_id', postId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allRows.push(...(data as Record<string, unknown>[]));
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return allRows.map((c) => ({
      id: String(c.id),
      authorId: String(c.author_id),
      author: mapJoinedAuthor(c.author),
      content: String(c.content || ''),
      createdAt: String(c.created_at ?? new Date().toISOString()),
    }));
  },

  async fetchFollowing(userId: string): Promise<string[]> {
    const PAGE_SIZE = 1000;
    const ids: string[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('social_follows')
        .select('following_id')
        .eq('follower_id', userId)
        .order('following_id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      ids.push(...data.map((d) => String(d.following_id)));
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return ids;
  },

  async fetchFollowersCount(userId: string): Promise<number> {
    const { count, error } = await supabase
      .from('social_follows')
      .select('*', { count: 'exact', head: true })
      .eq('following_id', userId);

    if (error) throw error;
    return count ?? 0;
  },

  async followUser(followerId: string, followingId: string): Promise<void> {
    const { error } = await supabase
      .from('social_follows')
      .insert({ follower_id: followerId, following_id: followingId });
    if (error) throw error;
  },

  async unfollowUser(followerId: string, followingId: string): Promise<void> {
    const { error } = await supabase
      .from('social_follows')
      .delete()
      .match({ follower_id: followerId, following_id: followingId });
    if (error) throw error;
  },

  async fetchCommunityLeaderboard(): Promise<CommunityLeaderboardEntry[]> {
    const { data, error } = await supabase.rpc('get_community_leaderboard');
    if (error) throw error;
    if (!data) return [];

    return (data as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      name: String(row.name || ''),
      username: String(row.username || ''),
      avatar: String(row.avatar || ''),
      currency: normalizeCurrency(row.currency ?? row.display_currency) ?? 'EUR',
      sessionsLogged: Number(row.sessionsLogged ?? row.sessions_logged ?? 0),
      mttsLogged: Number(row.mttsLogged ?? row.mtts_logged ?? 0),
      netProfit:
        row.netProfit !== null && row.netProfit !== undefined
          ? Number(row.netProfit)
          : row.net_profit !== null && row.net_profit !== undefined
            ? Number(row.net_profit)
            : null,
      roi: row.roi !== null && row.roi !== undefined ? Number(row.roi) : null,
      kudosReceived: Number(row.kudosReceived ?? row.kudos_received ?? 0),
    }));
  },

  /**
   * Retrieves all social records authored by the user (fully paginated across all 4 tables)
   * for complete GDPR Art. 20 JSON export without PostgREST 1,000-row truncation.
   */
  async fetchUserSocialExport(userId: string): Promise<UserSocialExport> {
    const PAGE_SIZE = 1000;

    const fetchAllPosts = async (): Promise<Record<string, unknown>[]> => {
      const rows: Record<string, unknown>[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from('social_posts')
          .select('id, type, content, data, session_data, is_public, created_at')
          .eq('author_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...(data as Record<string, unknown>[]));
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      return rows;
    };

    const fetchAllComments = async (): Promise<Record<string, unknown>[]> => {
      const rows: Record<string, unknown>[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from('social_comments')
          .select('id, post_id, content, created_at')
          .eq('author_id', userId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...(data as Record<string, unknown>[]));
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      return rows;
    };

    const fetchAllKudos = async (): Promise<Record<string, unknown>[]> => {
      const rows: Record<string, unknown>[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from('social_kudos')
          .select('post_id, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .order('post_id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...(data as Record<string, unknown>[]));
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      return rows;
    };

    const fetchAllFollows = async (): Promise<Record<string, unknown>[]> => {
      const rows: Record<string, unknown>[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from('social_follows')
          .select('following_id, created_at')
          .eq('follower_id', userId)
          .order('created_at', { ascending: false })
          .order('following_id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...(data as Record<string, unknown>[]));
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      return rows;
    };

    const fetchAllBlocks = async (): Promise<Record<string, unknown>[]> => {
      const rows: Record<string, unknown>[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from('user_blocks')
          .select('blocked_id, created_at')
          .eq('blocker_id', userId)
          .order('created_at', { ascending: false })
          .order('blocked_id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        rows.push(...(data as Record<string, unknown>[]));
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      return rows;
    };

    const [posts, comments, kudos, following, blockedUsers] = await Promise.all([
      fetchAllPosts(),
      fetchAllComments(),
      fetchAllKudos(),
      fetchAllFollows(),
      fetchAllBlocks(),
    ]);

    return { posts, comments, kudos, following, blockedUsers };
  },

  /**
   * Retrieves follower/following counts (and member lists for the caller's own profile)
   * via `get_follow_summary` SECURITY DEFINER RPC.
   */
  async fetchFollowSummary(targetUserId: string): Promise<FollowSummary> {
    const { data, error } = await supabase.rpc('get_follow_summary', {
      target_user_id: targetUserId,
    });
    if (error) throw error;

    const payload = (data || {}) as {
      followersCount?: number;
      followingCount?: number;
      followers?: Array<Record<string, unknown>>;
      following?: Array<Record<string, unknown>>;
    };

    const mapSummaryList = (items: Array<Record<string, unknown>> | undefined): SocialAuthorSummary[] =>
      (items ?? [])
        .map((item) => mapJoinedAuthor(item))
        .filter((x): x is SocialAuthorSummary => Boolean(x));

    return {
      followersCount: Number(payload.followersCount ?? 0),
      followingCount: Number(payload.followingCount ?? 0),
      followers: mapSummaryList(payload.followers),
      following: mapSummaryList(payload.following),
    };
  },

  /**
   * Fetches all users currently blocked by `blockerId`, resolving safe display metadata
   * via `get_blocked_users` RPC (with table fallback if migration is pending).
   */
  async fetchBlockedUsers(blockerId: string): Promise<BlockedUserEntry[]> {
    const rpcRes = await supabase.rpc('get_blocked_users');
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      return (rpcRes.data as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        username: String(row.username ?? 'player'),
        displayName: String(row.displayName ?? row.display_name ?? 'Blocked Player'),
        avatar: String(row.avatar ?? ''),
        blockedAt: String(row.blockedAt ?? row.blocked_at ?? ''),
      }));
    }
    if (rpcRes.error && rpcRes.error.code !== 'PGRST202') {
      throw rpcRes.error;
    }

    const { data, error } = await supabase
      .from('user_blocks')
      .select('blocked_id, created_at')
      .eq('blocker_id', blockerId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    if (!data || data.length === 0) return [];

    const blockedIds = data.map((row) => String(row.blocked_id));
    const { data: profilesData } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .in('id', blockedIds);

    const profileMap = new Map<string, Record<string, unknown>>(
      (profilesData ?? []).map((p) => [String(p.id), p as unknown as Record<string, unknown>]),
    );

    return data.map((row) => {
      const id = String(row.blocked_id);
      const prof = profileMap.get(id);
      return {
        id,
        username: String(prof?.username ?? 'player'),
        displayName: String(prof?.display_name ?? 'Blocked Player'),
        avatar: String(prof?.avatar_url ?? ''),
        blockedAt: String(row.created_at),
      };
    });
  },

  /**
   * Atomically blocks `blockedId` for `blockerId` and removes both follow directions via `block_user` RPC.
   */
  async blockUser(blockerId: string, blockedId: string): Promise<void> {
    if (!blockerId || !blockedId || blockerId === blockedId) return;

    const rpcRes = await supabase.rpc('block_user', { p_blocked_id: blockedId });
    if (!rpcRes.error) return;
    if (rpcRes.error.code !== 'PGRST202') {
      throw rpcRes.error;
    }

    const { error } = await supabase
      .from('user_blocks')
      .upsert(
        { blocker_id: blockerId, blocked_id: blockedId },
        { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true },
      );

    if (error) throw error;

    await Promise.allSettled([
      supabase
        .from('social_follows')
        .delete()
        .eq('follower_id', blockerId)
        .eq('following_id', blockedId),
    ]);
  },

  /**
   * Removes an existing block between `blockerId` and `blockedId`.
   */
  async unblockUser(blockerId: string, blockedId: string): Promise<void> {
    const { error } = await supabase
      .from('user_blocks')
      .delete()
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId);

    if (error) throw error;
  },

  /**
   * Submits a community / EU DSA Art. 16 moderation report for a post, comment, or user.
   */
  async submitReport(params: {
    reporterId: string;
    targetType: ReportTargetType;
    targetPostId?: string;
    targetCommentId?: string;
    targetUserId?: string;
    reason: ReportReason;
    details?: string;
  }): Promise<void> {
    const trimmedDetails = params.details?.trim().slice(0, 500) || null;
    const { error } = await supabase.from('content_reports').insert({
      reporter_id: params.reporterId,
      target_type: params.targetType,
      target_post_id: params.targetType === 'post' ? params.targetPostId ?? null : null,
      target_comment_id: params.targetType === 'comment' ? params.targetCommentId ?? null : null,
      target_user_id: params.targetUserId ?? null,
      reason: params.reason,
      details: trimmedDetails,
    });

    if (error) throw error;
  },
};
