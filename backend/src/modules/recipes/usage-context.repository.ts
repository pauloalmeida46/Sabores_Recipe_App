import { store } from '../../db/store';
import { RecipeUsageContext } from './recipes.types';

function key(ownerId: string, recipeId: string): string {
  return `${ownerId}::${recipeId}`;
}

/**
 * Last-used serving-scale/substitutions per account+recipe (US-056, RF97).
 * Recorded passively by scaling.service.ts / apply-substitution.service.ts,
 * surfaced on recipe read via safety.service.ts's `toClient()` — see
 * recipes.types.ts's `RecipeUsageContext` doc comment.
 */
export const usageContextRepository = {
  find(ownerId: string, recipeId: string): RecipeUsageContext | undefined {
    return store.recipeUsageContexts.get(key(ownerId, recipeId));
  },

  /** Upserts `lastServings`, leaving any existing `lastSubstitutions` untouched. */
  setLastServings(ownerId: string, recipeId: string, servings: number): void {
    const k = key(ownerId, recipeId);
    const existing = store.recipeUsageContexts.get(k);
    store.recipeUsageContexts.set(k, {
      ownerId,
      recipeId,
      lastSubstitutions: existing?.lastSubstitutions ?? [],
      lastServings: servings,
      updatedAt: new Date().toISOString(),
    });
  },

  /** Upserts one substitution, replacing any prior entry for the same `ingredientId`, leaving `lastServings` untouched. */
  upsertSubstitution(
    ownerId: string,
    recipeId: string,
    substitution: { ingredientId: string; ingredientName: string; substitutionName: string }
  ): void {
    const k = key(ownerId, recipeId);
    const existing = store.recipeUsageContexts.get(k);
    const lastSubstitutions = (existing?.lastSubstitutions ?? []).filter(
      (s) => s.ingredientId !== substitution.ingredientId
    );
    lastSubstitutions.push(substitution);
    store.recipeUsageContexts.set(k, {
      ownerId,
      recipeId,
      lastServings: existing?.lastServings,
      lastSubstitutions,
      updatedAt: new Date().toISOString(),
    });
  },
};
