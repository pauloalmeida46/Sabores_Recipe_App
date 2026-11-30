import { AppError } from '../../utils/AppError';
import { socialRepository } from './social.repository';
import { recipesRepository } from '../recipes/recipes.repository';
import { authRepository } from '../auth/auth.repository';
import { profileRepository } from '../profile/profile.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { DiscoverableUser, FeedCommentView, FeedDayGroup, FeedRecipeCard, FeedResult, PublicUserProfile } from './social.types';

function recipeCountFor(userId: string): number {
  return recipesRepository.listByOwner(userId).length;
}

function userName(userId: string): string {
  return authRepository.findUserById(userId)?.name ?? 'Usuário';
}

function userAvatarUrl(userId: string): string | undefined {
  return profileRepository.find(userId)?.avatarUrl;
}

export const socialService = {
  /** Every other account, with a simple recipe count — used both for the "Pessoas" discovery list and the empty-feed suggestions (AC3). */
  listDiscoverableUsers(requesterId: string): DiscoverableUser[] {
    return authRepository
      .listUsers()
      .filter((u) => u.id !== requesterId)
      .map((u) => ({
        id: u.id,
        name: u.name,
        avatarUrl: userAvatarUrl(u.id),
        recipeCount: recipeCountFor(u.id),
        isFollowing: socialRepository.isFollowing(requesterId, u.id),
      }));
  },

  /**
   * US-063 — tapping a "Pessoas" row (NOT the follow button) opens this: the
   * one deliberate exception to recipes being private, so browsing who
   * someone is and what they've made is how you decide whether to follow
   * them — see PublicUserProfile's doc comment in social.types.ts.
   */
  getPublicProfile(viewerId: string, targetId: string): PublicUserProfile {
    const target = authRepository.findUserById(targetId);
    if (!target) {
      throw AppError.notFound(`Usuário ${targetId} não encontrado.`);
    }
    const recipes = recipesRepository.listByOwner(targetId);
    return {
      id: target.id,
      name: target.name,
      avatarUrl: userAvatarUrl(target.id),
      recipeCount: recipes.length,
      followerCount: socialRepository.followerCount(targetId),
      isFollowing: socialRepository.isFollowing(viewerId, targetId),
      recipes: attachSafetyToMany(recipes, viewerId),
    };
  },

  follow(followerId: string, followedId: string): void {
    if (followedId === followerId) {
      throw AppError.badRequest('Você não pode seguir a si mesmo.');
    }
    if (!authRepository.findUserById(followedId)) {
      throw AppError.notFound(`Usuário ${followedId} não encontrado.`);
    }
    socialRepository.follow(followerId, followedId);
  },

  /** Idempotent, same style as favoritesService.setFavorite — unfollowing someone never-followed is a silent no-op. */
  unfollow(followerId: string, followedId: string): void {
    socialRepository.unfollow(followerId, followedId);
  },

  /**
   * AC — "notificar quando uma conta seguida adiciona uma receita": this app
   * has no push-notification infrastructure anywhere (same honesty note as
   * pantry-insights.service.ts's doc comments on its mock pricing data).
   * What's implemented instead is a purely in-app "new since last visit"
   * signal: any followed account's recipe created after this account's
   * LAST feed fetch comes back with `isNew: true`. Fetching the feed (this
   * method) immediately stamps `lastFeedCheckAt` to now, so the same recipes
   * won't be flagged `isNew` again on the next fetch — there is no separate
   * push/alert sent to the device at creation time.
   */
  getFeed(requesterId: string): FeedResult {
    const followingIds = new Set(socialRepository.listFollowing(requesterId));
    if (followingIds.size === 0) {
      return { days: [], suggestions: socialService.listDiscoverableUsers(requesterId) };
    }

    const lastCheckAt = socialRepository.getLastFeedCheckAt(requesterId);
    const recipes = recipesRepository
      .listByOwners(Array.from(followingIds))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const byDate = new Map<string, FeedRecipeCard[]>();
    for (const r of recipes) {
      const authorId = r.createdByUserId as string;
      const dateOnly = r.createdAt.slice(0, 10);
      const card: FeedRecipeCard = {
        id: r.id,
        title: r.title,
        cuisine: r.cuisine,
        glyph: r.glyph,
        imageUrl: r.imageUrl,
        difficulty: r.difficulty,
        totalTimeMin: r.totalTimeMin,
        authorId,
        authorName: userName(authorId),
        createdAt: r.createdAt,
        likeCount: socialRepository.likeCount(r.id),
        myLike: socialRepository.isLiked(r.id, requesterId),
        commentCount: socialRepository.commentCount(r.id),
        isNew: !lastCheckAt || r.createdAt > lastCheckAt,
      };
      const list = byDate.get(dateOnly) ?? [];
      list.push(card);
      byDate.set(dateOnly, list);
    }

    const days: FeedDayGroup[] = Array.from(byDate.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, recipesOfDay]) => ({ date, recipes: recipesOfDay }));

    // Opening/fetching the feed IS what marks it seen — see the doc comment above.
    socialRepository.setLastFeedCheckAt(requesterId, new Date().toISOString());

    return { days };
  },

  like(userId: string, recipeId: string): void {
    if (!recipesRepository.findById(recipeId)) {
      throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    }
    socialRepository.like(recipeId, userId);
  },

  unlike(userId: string, recipeId: string): void {
    socialRepository.unlike(recipeId, userId);
  },

  listComments(recipeId: string): FeedCommentView[] {
    if (!recipesRepository.findById(recipeId)) {
      throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    }
    return socialRepository.listComments(recipeId).map((c) => ({
      id: c.id,
      userId: c.userId,
      userName: userName(c.userId),
      text: c.text,
      createdAt: c.createdAt,
    }));
  },

  addComment(userId: string, recipeId: string, text: string): FeedCommentView {
    if (!recipesRepository.findById(recipeId)) {
      throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    }
    const trimmed = text.trim();
    if (!trimmed) {
      throw AppError.badRequest('O comentário não pode ficar vazio.');
    }
    const comment = socialRepository.addComment(recipeId, userId, trimmed);
    return { id: comment.id, userId, userName: userName(userId), text: comment.text, createdAt: comment.createdAt };
  },
};
