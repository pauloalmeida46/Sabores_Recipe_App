import { AppError } from '../../utils/AppError';
import { attachSafety } from '../safety/safety.service';
import { recipesRepository } from './recipes.repository';
import { MeasureFeedback, PerceivedDifficulty, RecipeRating, RecipeWithSafety } from './recipes.types';

export interface RatingInput {
  stars: number;
  perceivedDifficulty: PerceivedDifficulty;
  timeSpentMin?: number | null;
  comment?: string;
  /** US-034 — optional; feeds scaling.service's measure-adjustment heuristic. */
  measureFeedback?: MeasureFeedback;
}

export const ratingsService = {
  /** The requesting account's rating of the recipe, or null if they haven't rated it. */
  getMine(recipeId: string, userId: string): RecipeRating | null {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    return recipe.ratings?.find((r) => r.userId === userId) ?? null;
  },

  /** Creates or updates the account's rating — saving again edits it. */
  upsert(recipeId: string, userId: string, input: RatingInput): RecipeWithSafety {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    const now = new Date().toISOString();
    const existing = recipe.ratings?.find((r) => r.userId === userId);
    const rating: RecipeRating = {
      userId,
      stars: input.stars,
      perceivedDifficulty: input.perceivedDifficulty,
      timeSpentMin: input.timeSpentMin ?? null,
      comment: input.comment?.trim() ?? '',
      measureFeedback: input.measureFeedback,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const updated = recipesRepository.upsertRating(recipeId, rating)!;
    return attachSafety(updated, userId);
  },
};
