import type { Difficulty, PlaceholderGlyph } from '../recipes/recipes.types';

/**
 * US-063 (RF109-110) — "Seguir usuários e receber novidades em feed".
 *
 * NOTE on `FeedComment` vs `RecipeRating.comment` (recipes.types.ts): this is
 * a lightweight, casual, timeline-style comment on a feed post — free-form
 * text, many per recipe, no star rating attached, visible to anyone who can
 * see the feed. `RecipeRating.comment` is the single formal 1-5-star review
 * comment an account leaves when rating a recipe (one per account, always
 * tied to a star rating). They are deliberately separate features backed by
 * separate stores — this is NOT a duplicate of the ratings feature.
 */
export interface FeedComment {
  id: string;
  recipeId: string;
  userId: string;
  text: string;
  createdAt: string;
}

/** One comment as returned to clients, with the author's display name joined in. */
export interface FeedCommentView {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

/** An account the requester could follow, for the "Pessoas"/discovery list and the empty-state suggestions. */
export interface DiscoverableUser {
  id: string;
  name: string;
  recipeCount: number;
  /** Whether the REQUESTING account already follows this one. */
  isFollowing: boolean;
}

/** One recipe card in the feed timeline, joined with author/like/comment info. */
export interface FeedRecipeCard {
  id: string;
  title: string;
  cuisine: string;
  glyph: PlaceholderGlyph;
  imageUrl?: string | null;
  coverBucket: string;
  difficulty: Difficulty;
  totalTimeMin: number;
  authorId: string;
  authorName: string;
  createdAt: string;
  likeCount: number;
  myLike: boolean;
  commentCount: number;
  /**
   * In-app "new since last visit" indicator only — see social.service.ts's
   * `getFeed` doc comment. This app has no push-notification infrastructure.
   */
  isNew: boolean;
}

export interface FeedDayGroup {
  /** Calendar date (YYYY-MM-DD) the grouped recipes were created on. */
  date: string;
  recipes: FeedRecipeCard[];
}

export interface FeedResult {
  days: FeedDayGroup[];
  /** Only present (AC3) when the requester follows nobody yet — concrete accounts to follow instead of a blank screen. */
  suggestions?: DiscoverableUser[];
}
