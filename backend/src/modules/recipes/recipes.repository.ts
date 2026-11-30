import { store } from '../../db/store';
import { AllergenDeclarations } from '../allergens/allergens';
import { techniquesRepository } from '../techniques/techniques.repository';
import {
  Recipe,
  RecipeCreateInput,
  RecipeDraft,
  RecipeDraftPayload,
  RecipeRating,
  RecipeVariant,
} from './recipes.types';

/** Ingredient-tagged allergens plus the ones the creator declared "sim". */
function aggregateAllergens(
  ingredients: RecipeCreateInput['ingredients'],
  declarations: AllergenDeclarations | undefined
): string[] {
  const declared = Object.entries(declarations ?? {})
    .filter(([, answer]) => answer === 'yes')
    .map(([key]) => key);
  return Array.from(new Set([...ingredients.flatMap((i) => i.allergens ?? []), ...declared]));
}

export const recipesRepository = {
  /**
   * Recipes are now PRIVATE per account (reverted from the original shared/
   * public catalog design — a product decision, not something the original
   * requirements mandated either way, see docs_nao_oficiais/user_stories.md's
   * own "Pontos de Atenção" section). There is no more unscoped "every
   * recipe" query: every caller must say whose catalog it means. `ownerId`
   * is usually the REQUESTER's own id (browsing/searching/suggesting from
   * your own recipes), but social.service.ts/the public-profile endpoint
   * legitimately pass ANOTHER account's id on purpose, to show what THAT
   * account has — the privacy decision belongs to the caller, not here.
   * `undefined` (anonymous/no session) always yields an empty list.
   */
  listByOwner(ownerId: string | undefined): Recipe[] {
    if (!ownerId) return [];
    return Array.from(store.recipes.values()).filter((r) => r.createdByUserId === ownerId);
  },

  /** Looks up specific recipes by id regardless of owner — for referencing a recipe the caller already has legitimate access to (favorites, collections, feed, QR/collection shares), not for browsing/discovery. */
  listByIds(ids: string[]): Recipe[] {
    const idSet = new Set(ids);
    return Array.from(store.recipes.values()).filter((r) => idSet.has(r.id));
  },

  /** Same idea as `listByOwner`, for the few cases (e.g. community-ratings aggregation) that need "this account's own recipes PLUS whoever it follows" — the same visibility set the feed itself uses. */
  listByOwners(ownerIds: string[]): Recipe[] {
    const idSet = new Set(ownerIds);
    return Array.from(store.recipes.values()).filter((r) => r.createdByUserId && idSet.has(r.createdByUserId));
  },

  findById(id: string): Recipe | undefined {
    return store.recipes.get(id);
  },

  create(input: RecipeCreateInput, createdByUserId: string | null = null): Recipe {
    const now = new Date().toISOString();
    const recipe: Recipe = {
      id: crypto.randomUUID(),
      title: input.title,
      cuisine: input.cuisine,
      glyph: input.glyph ?? 'fork',
      imageUrl: input.imageUrl ?? null,
      difficulty: input.difficulty,
      servings: input.servings,
      prepTimeMin: input.prepTimeMin,
      cookTimeMin: input.cookTimeMin,
      totalTimeMin: input.totalTimeMin,
      durationMin: input.totalTimeMin,
      safeForRestrictions: true,
      pantryHave: 0,
      pantryTotal: input.ingredients.length,
      calories: 0,
      costPerServing: input.costPerServing ?? 0,
      tags: input.tags ?? [],
      dietTags: input.dietTags ?? [],
      allergens: aggregateAllergens(input.ingredients, input.allergenDeclarations),
      allergenDeclarations: input.allergenDeclarations,
      ingredientInfoComplete: input.ingredientInfoComplete ?? true,
      equipmentCapacityLiters: input.equipmentCapacityLiters,
      equipmentNeeded: input.equipmentNeeded ?? [],
      season: input.season,
      // US-027: defaults to 'principal' whenever not explicitly set.
      course: input.course ?? 'principal',
      // US-068: defaults to 'comida' whenever not explicitly set.
      category: input.category ?? 'comida',
      alcoholContent: input.alcoholContent,
      sugarRatio: input.sugarRatio,
      // US-069: auto-associate techniques mentioned in the steps (see
      // techniquesRepository.deriveTechniqueIds's doc comment).
      techniques: techniquesRepository.deriveTechniqueIds(input.steps.map((s) => s.text)),
      usageCount: 0,
      lastUsedAt: null,
      ingredients: input.ingredients,
      steps: input.steps,
      nutrition: [],
      createdByUserId,
      // US-065 — defaults to 'public' (today's unchanged shared-catalog behavior).
      visibility: input.visibility ?? 'public',
      ratings: [],
      createdAt: now,
      updatedAt: now,
    };
    store.recipes.set(recipe.id, recipe);
    return recipe;
  },

  /** Replace keeps the existing `createdByUserId` (attribution isn't reassigned on edit/merge). */
  replace(id: string, input: RecipeCreateInput): Recipe | undefined {
    const existing = store.recipes.get(id);
    if (!existing) return undefined;
    const updated: Recipe = {
      ...existing,
      title: input.title,
      cuisine: input.cuisine,
      glyph: input.glyph ?? existing.glyph,
      // undefined = keep the current photo; null = remove it.
      imageUrl: input.imageUrl !== undefined ? input.imageUrl : existing.imageUrl ?? null,
      difficulty: input.difficulty,
      servings: input.servings,
      prepTimeMin: input.prepTimeMin,
      cookTimeMin: input.cookTimeMin,
      totalTimeMin: input.totalTimeMin,
      durationMin: input.totalTimeMin,
      costPerServing: input.costPerServing ?? existing.costPerServing,
      tags: input.tags ?? existing.tags,
      dietTags: input.dietTags ?? existing.dietTags,
      allergenDeclarations: input.allergenDeclarations ?? existing.allergenDeclarations,
      allergens: aggregateAllergens(
        input.ingredients,
        input.allergenDeclarations ?? existing.allergenDeclarations
      ),
      ingredientInfoComplete: input.ingredientInfoComplete ?? existing.ingredientInfoComplete,
      equipmentCapacityLiters: input.equipmentCapacityLiters ?? existing.equipmentCapacityLiters,
      equipmentNeeded: input.equipmentNeeded ?? existing.equipmentNeeded,
      season: input.season ?? existing.season,
      course: input.course ?? existing.course ?? 'principal',
      category: input.category ?? existing.category ?? 'comida',
      alcoholContent: input.alcoholContent ?? existing.alcoholContent,
      sugarRatio: input.sugarRatio ?? existing.sugarRatio,
      visibility: input.visibility ?? existing.visibility ?? 'public',
      // Steps may have changed, so technique associations are re-derived from
      // scratch rather than merged with the previous value.
      techniques: techniquesRepository.deriveTechniqueIds(input.steps.map((s) => s.text)),
      pantryTotal: input.ingredients.length,
      ingredients: input.ingredients,
      steps: input.steps,
      updatedAt: new Date().toISOString(),
    };
    store.recipes.set(id, updated);
    return updated;
  },

  save(recipe: Recipe): Recipe {
    recipe.updatedAt = new Date().toISOString();
    store.recipes.set(recipe.id, recipe);
    return recipe;
  },

  remove(id: string): boolean {
    return store.recipes.delete(id);
  },

  /** Inserts or replaces `rating.userId`'s rating on the recipe. */
  upsertRating(recipeId: string, rating: RecipeRating): Recipe | undefined {
    const recipe = store.recipes.get(recipeId);
    if (!recipe) return undefined;
    const others = (recipe.ratings ?? []).filter((r) => r.userId !== rating.userId);
    recipe.ratings = [...others, rating];
    return recipe;
  },

  /** US-052 — how many distinct recipes this account has rated (reputation proxy input). */
  countRatingsByUser(userId: string): number {
    let count = 0;
    for (const recipe of store.recipes.values()) {
      if (recipe.ratings?.some((r) => r.userId === userId)) count += 1;
    }
    return count;
  },

  removeVariantsOf(baseRecipeId: string): void {
    for (const [id, variant] of store.recipeVariants) {
      if (variant.baseRecipeId === baseRecipeId) store.recipeVariants.delete(id);
    }
  },

  trackUse(id: string): Recipe | undefined {
    const recipe = store.recipes.get(id);
    if (!recipe) return undefined;
    recipe.usageCount += 1;
    recipe.lastUsedAt = new Date().toISOString();
    return recipe;
  },

  // --- Drafts -----------------------------------------------------------

  listDrafts(ownerId?: string): RecipeDraft[] {
    const all = Array.from(store.recipeDrafts.values());
    return ownerId ? all.filter((d) => d.ownerId === ownerId) : all;
  },

  findDraftById(id: string): RecipeDraft | undefined {
    return store.recipeDrafts.get(id);
  },

  createDraft(ownerId: string, data: RecipeDraftPayload): RecipeDraft {
    const now = new Date().toISOString();
    const draft: RecipeDraft = { id: crypto.randomUUID(), ownerId, data, createdAt: now, updatedAt: now };
    store.recipeDrafts.set(draft.id, draft);
    return draft;
  },

  upsertDraft(id: string, ownerId: string, data: RecipeDraftPayload): RecipeDraft {
    const now = new Date().toISOString();
    const existing = store.recipeDrafts.get(id);
    const draft: RecipeDraft = existing
      ? { ...existing, ownerId, data: { ...existing.data, ...data }, updatedAt: now }
      : { id, ownerId, data, createdAt: now, updatedAt: now };
    store.recipeDrafts.set(id, draft);
    return draft;
  },

  deleteDraft(id: string): boolean {
    return store.recipeDrafts.delete(id);
  },

  // --- Variants -----------------------------------------------------------

  createVariant(variant: Omit<RecipeVariant, 'id' | 'createdAt'>): RecipeVariant {
    const created: RecipeVariant = {
      ...variant,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    store.recipeVariants.set(created.id, created);
    return created;
  },

  listVariantsForRecipe(ownerId: string, baseRecipeId: string): RecipeVariant[] {
    return Array.from(store.recipeVariants.values()).filter(
      (v) => v.baseRecipeId === baseRecipeId && v.ownerId === ownerId
    );
  },

  findVariantById(id: string): RecipeVariant | undefined {
    return store.recipeVariants.get(id);
  },

  /** US-055 — inserts or replaces `rating.userId`'s rating on this VARIANT (separate from the base recipe's `ratings`, see recipes.types.ts). */
  upsertVariantRating(variantId: string, rating: RecipeRating): RecipeVariant | undefined {
    const variant = store.recipeVariants.get(variantId);
    if (!variant) return undefined;
    const others = (variant.ratings ?? []).filter((r) => r.userId !== rating.userId);
    variant.ratings = [...others, rating];
    return variant;
  },
};
