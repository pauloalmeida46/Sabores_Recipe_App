import { store } from '../../db/store';
import { FeedComment } from './social.types';

/**
 * US-063 — thin per-account "follow" set, per-recipe "like" set, and an
 * append-only feed-comments log, same minimal style as favorites.repository.ts
 * and notes.repository.ts. No cross-module logic here (no recipe/user
 * lookups) — that composition lives in social.service.ts.
 */
export const socialRepository = {
  follow(followerId: string, followedId: string): void {
    const set = store.follows.get(followerId) ?? new Set<string>();
    set.add(followedId);
    store.follows.set(followerId, set);
  },

  unfollow(followerId: string, followedId: string): void {
    store.follows.get(followerId)?.delete(followedId);
  },

  isFollowing(followerId: string, followedId: string): boolean {
    return store.follows.get(followerId)?.has(followedId) ?? false;
  },

  /** How many accounts follow `userId` — the reverse of `listFollowing`, computed by scanning every account's follow set (fine at this app's scale; same simplicity tradeoff as the rest of this in-memory store). */
  followerCount(userId: string): number {
    let count = 0;
    for (const followedSet of store.follows.values()) {
      if (followedSet.has(userId)) count += 1;
    }
    return count;
  },

  listFollowing(followerId: string): string[] {
    return Array.from(store.follows.get(followerId) ?? []);
  },

  like(recipeId: string, userId: string): void {
    const set = store.feedLikes.get(recipeId) ?? new Set<string>();
    set.add(userId);
    store.feedLikes.set(recipeId, set);
  },

  unlike(recipeId: string, userId: string): void {
    store.feedLikes.get(recipeId)?.delete(userId);
  },

  isLiked(recipeId: string, userId: string): boolean {
    return store.feedLikes.get(recipeId)?.has(userId) ?? false;
  },

  likeCount(recipeId: string): number {
    return store.feedLikes.get(recipeId)?.size ?? 0;
  },

  listComments(recipeId: string): FeedComment[] {
    return Array.from(store.feedComments.values())
      .filter((c) => c.recipeId === recipeId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  commentCount(recipeId: string): number {
    let count = 0;
    for (const c of store.feedComments.values()) {
      if (c.recipeId === recipeId) count += 1;
    }
    return count;
  },

  addComment(recipeId: string, userId: string, text: string): FeedComment {
    const comment: FeedComment = {
      id: crypto.randomUUID(),
      recipeId,
      userId,
      text,
      createdAt: new Date().toISOString(),
    };
    store.feedComments.set(comment.id, comment);
    return comment;
  },

  getLastFeedCheckAt(ownerId: string): string | undefined {
    return store.lastFeedCheckAt.get(ownerId);
  },

  setLastFeedCheckAt(ownerId: string, iso: string): void {
    store.lastFeedCheckAt.set(ownerId, iso);
  },
};
