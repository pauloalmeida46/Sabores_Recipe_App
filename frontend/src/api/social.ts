import { apiDelete, apiGet, apiPost } from './client';
import type { Difficulty, PlaceholderGlyph, RecipeDetail } from './recipes';

/**
 * US-063 (RF109-110) — "Seguir usuários e receber novidades em feed". Local
 * mirrors of app/backend/src/modules/social/social.types.ts (same convention
 * as api/recipes.ts — we don't import types across the frontend/backend
 * package boundary).
 */

export interface DiscoverableUser {
  id: string;
  name: string;
  avatarUrl?: string;
  recipeCount: number;
  /** Whether the logged-in account already follows this one. */
  isFollowing: boolean;
}

/**
 * Reached by tapping a "Pessoas" row (not the follow button) — view-only.
 * Recipes are private per account, but this is the one deliberate exception:
 * browsing who someone is and what they've cooked is how you decide whether
 * to follow them (see backend social.types.ts's PublicUserProfile).
 */
export interface PublicUserProfile {
  id: string;
  name: string;
  avatarUrl?: string;
  recipeCount: number;
  followerCount: number;
  isFollowing: boolean;
  recipes: RecipeDetail[];
}

export interface FeedRecipeCard {
  id: string;
  title: string;
  cuisine: string;
  glyph: PlaceholderGlyph;
  imageUrl?: string | null;
  difficulty: Difficulty;
  totalTimeMin: number;
  authorId: string;
  authorName: string;
  createdAt: string;
  likeCount: number;
  myLike: boolean;
  commentCount: number;
  /** In-app "new since last visit" indicator only — this app has no real push notifications (see backend social.service.ts). */
  isNew: boolean;
}

export interface FeedDayGroup {
  date: string;
  recipes: FeedRecipeCard[];
}

export interface FeedResult {
  days: FeedDayGroup[];
  /** Only present when the account follows nobody yet (AC3 empty state). */
  suggestions?: DiscoverableUser[];
}

/** A lightweight, casual feed comment — distinct from the formal 1-5-star `RecipeRating.comment` (see api/recipes.ts). */
export interface FeedComment {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export async function listDiscoverableUsers(): Promise<DiscoverableUser[]> {
  const result = await apiGet<{ users: DiscoverableUser[] }>('/social/users');
  return result.users;
}

export function getPublicProfile(userId: string): Promise<PublicUserProfile> {
  return apiGet<PublicUserProfile>(`/social/users/${userId}`);
}

export function followUser(userId: string): Promise<void> {
  return apiPost<void>(`/social/follow/${userId}`);
}

export function unfollowUser(userId: string): Promise<void> {
  return apiDelete<void>(`/social/follow/${userId}`);
}

/** Fetching the feed also marks it "seen" server-side — see the backend's social.service.ts#getFeed doc comment. */
export function getFeed(): Promise<FeedResult> {
  return apiGet<FeedResult>('/social/feed');
}

export function likeRecipe(recipeId: string): Promise<void> {
  return apiPost<void>(`/social/recipes/${recipeId}/like`);
}

export function unlikeRecipe(recipeId: string): Promise<void> {
  return apiDelete<void>(`/social/recipes/${recipeId}/like`);
}

export async function getFeedComments(recipeId: string): Promise<FeedComment[]> {
  const result = await apiGet<{ comments: FeedComment[] }>(`/social/recipes/${recipeId}/comments`);
  return result.comments;
}

export function addFeedComment(recipeId: string, text: string): Promise<FeedComment> {
  return apiPost<FeedComment>(`/social/recipes/${recipeId}/comments`, { text });
}
