import { AppError } from '../../utils/AppError';
import { socialRepository } from './social.repository';
import { recipesRepository } from '../recipes/recipes.repository';
import { authRepository } from '../auth/auth.repository';
import { DiscoverableUser, FeedCommentView, FeedDayGroup, FeedRecipeCard, FeedResult } from './social.types';
import { coverBucketFor } from '../recipes/cover.service';

function recipeCountFor(userId: string): number {
  return recipesRepository.list().filter((r) => r.createdByUserId === userId).length;
}

function userName(userId: string): string {
  return authRepository.findUserById(userId)?.name ?? 'Usuário';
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
        recipeCount: recipeCountFor(u.id),
        isFollowing: socialRepository.isFollowing(requesterId, u.id),
      }));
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
      .list()
      .filter((r) => r.createdByUserId && followingIds.has(r.createdByUserId))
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
        coverBucket: coverBucketFor(r),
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
