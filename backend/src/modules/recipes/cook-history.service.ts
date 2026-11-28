/**
 * US-048 (RF85-86) — "consultar histórico de receitas preparadas".
 *
 * Entries are created automatically from cooking.service.ts#completeStep()
 * when a session's LAST step is completed (see that file). This module
 * handles attaching the optional note/photo afterwards and listing the
 * account's history with date/rating filters, joined against the recipe's
 * own data and the account's own rating of it (the star rating is never
 * duplicated here — see ratings.service.ts).
 */
import { AppError } from '../../utils/AppError';
import { cookHistoryRepository } from './cook-history.repository';
import { recipesRepository } from './recipes.repository';
import { ratingsService } from './ratings.service';
import { CookHistoryEntry, PlaceholderGlyph } from './recipes.types';

export interface CookHistoryListFilters {
  /** Inclusive ISO date/datetime lower bound on `completedAt`. */
  dateFrom?: string;
  /** Inclusive ISO date/datetime upper bound on `completedAt`. A bare "YYYY-MM-DD" is treated as end-of-day. */
  dateTo?: string;
  /** Inclusive lower bound (1-5) on the account's own rating for that recipe. */
  minRating?: number;
  /** Inclusive upper bound (1-5) on the account's own rating for that recipe. */
  maxRating?: number;
}

export interface CookHistoryListItem {
  id: string;
  recipeId: string;
  recipeTitle: string;
  recipeGlyph: PlaceholderGlyph;
  recipeImageUrl?: string | null;
  completedAt: string;
  note?: string;
  photoUrl?: string | null;
  /** The account's own rating of this recipe (joined from RecipeRating.stars), or null if unrated. */
  rating: number | null;
}

/** A bare "YYYY-MM-DD" dateTo should include the whole day. An already-full ISO datetime is left as-is. */
function endOfDayIfDateOnly(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59.999Z` : value;
}

export const cookHistoryService = {
  /** Called from cooking.service.ts#completeStep() when the last step completes. */
  recordCompletion(ownerId: string, recipeId: string): CookHistoryEntry {
    return cookHistoryRepository.create({ ownerId, recipeId });
  },

  /** PATCH /api/recipes/history/:entryId — optional note/photo/leftovers-flag attached after the fact (e.g. from RateRecipeScreen). */
  patch(
    ownerId: string,
    entryId: string,
    patch: { note?: string; photoUrl?: string | null; hadLeftovers?: boolean }
  ): CookHistoryEntry {
    const existing = cookHistoryRepository.findById(entryId);
    if (!existing || existing.ownerId !== ownerId) {
      throw AppError.notFound(`Registro de histórico ${entryId} não encontrado.`);
    }
    const updated = cookHistoryRepository.update(entryId, patch);
    if (!updated) throw AppError.notFound(`Registro de histórico ${entryId} não encontrado.`);
    return updated;
  },

  list(ownerId: string, filters: CookHistoryListFilters): CookHistoryListItem[] {
    let entries = cookHistoryRepository.listByOwner(ownerId);

    if (filters.dateFrom) entries = entries.filter((e) => e.completedAt >= filters.dateFrom!);
    if (filters.dateTo) {
      const upper = endOfDayIfDateOnly(filters.dateTo);
      entries = entries.filter((e) => e.completedAt <= upper);
    }

    const items: CookHistoryListItem[] = [];
    for (const entry of entries) {
      const recipe = recipesRepository.findById(entry.recipeId);
      if (!recipe) continue; // recipe deleted since this preparation — skip rather than crash the list

      const myRating = ratingsService.getMine(entry.recipeId, ownerId);
      const stars = myRating?.stars ?? null;

      if (filters.minRating != null && (stars == null || stars < filters.minRating)) continue;
      if (filters.maxRating != null && (stars == null || stars > filters.maxRating)) continue;

      items.push({
        id: entry.id,
        recipeId: entry.recipeId,
        recipeTitle: recipe.title,
        recipeGlyph: recipe.glyph,
        recipeImageUrl: recipe.imageUrl ?? null,
        completedAt: entry.completedAt,
        note: entry.note,
        photoUrl: entry.photoUrl ?? null,
        rating: stars,
      });
    }
    return items;
  },
};
