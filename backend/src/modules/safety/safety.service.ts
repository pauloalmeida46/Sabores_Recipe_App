/**
 * Safety certification (US-045, RF78-79).
 *
 * This is a COMPUTED field, never stored: every time a recipe is serialized
 * for a client response (list/detail/search/...), the recipes module calls
 * `attachSafety` here to compute it fresh against the CURRENT active profile
 * restrictions. This means removing a restriction re-unlocks recipes
 * automatically (AC3), with nothing to invalidate or cache.
 */
import { RatingSummary, Recipe, RecipeRating, RecipeWithSafety, SafetyStatus } from '../recipes/recipes.types';
import { profileService } from '../profile/profile.service';
import { recipeAllergenStatus } from '../allergens/allergens';
import { favoritesRepository } from '../recipes/favorites.repository';
import { usageContextRepository } from '../recipes/usage-context.repository';
import { computeSkillLevel } from '../recipes/difficulty.service';
import { socialRepository } from '../social/social.repository';
import { authRepository } from '../auth/auth.repository';

/** Mirrors social.service.ts's own `userName` helper (same fallback) — duplicated rather than imported to avoid a safety<->social import cycle (safety.service.ts already imports FROM social.repository). */
function authorNameFor(userId: string | null): string {
  if (!userId) return 'Usuário';
  return authRepository.findUserById(userId)?.name ?? 'Usuário';
}

/**
 * For each allergen the viewer can't eat:
 *  - the recipe contains it (ingredient tag, trace amounts included, or the
 *    creator answered "sim") → 'unsafe' (hidden everywhere, RNF-008);
 *  - the creator answered "não sei" / never answered → 'unknown' (shown
 *    as "não verificada", never certified — AC3).
 * Only when every one of the viewer's allergens is an explicit "não" (or
 * the viewer has none) can the recipe be 'certified'.
 */
export function computeSafety(recipe: Recipe, activeAllergenKeys: Set<string>): SafetyStatus {
  let unknown = false;
  for (const key of activeAllergenKeys) {
    const status = recipeAllergenStatus(recipe, key);
    if (status === 'yes') return 'unsafe';
    if (status === 'unknown') unknown = true;
  }
  // Nothing the viewer can't eat is (or may be) in it. A viewer with no
  // restrictions has nothing to verify, so "não sei" answers don't matter.
  return unknown ? 'unknown' : 'certified';
}

/**
 * `ownerId` is optional: which account's restrictions apply depends on who's
 * asking. Recipe-reading routes are public (see recipes.routes.ts) but apply
 * `optionalAuth`, so `ownerId` is `req.userId` when a valid session happens
 * to be present, and `undefined` for a genuinely anonymous request — which
 * `profileService.activeAllergenKeys` treats as "no known restrictions".
 */
export function summarizeRatings(ratings: RecipeRating[] = []): RatingSummary {
  if (ratings.length === 0) return { average: null, count: 0 };
  const total = ratings.reduce((sum, r) => sum + r.stars, 0);
  return { average: Math.round((total / ratings.length) * 10) / 10, count: ratings.length };
}

/** Which of the viewer's blocked allergens the recipe contains. */
export function blockedAllergensIn(recipe: Recipe, activeAllergenKeys: Set<string>): string[] {
  return Array.from(activeAllergenKeys).filter((key) => recipeAllergenStatus(recipe, key) === 'yes');
}

/**
 * US-065 (RF113-114) — a 'private' recipe is visible only to its own
 * creator; anyone else must not even know it exists (404, not 403 — see
 * recipes.service.ts#getById / #findOwnedRecipe). A recipe with no
 * `visibility` at all (every recipe created before this field existed)
 * defaults to 'public', i.e. today's unchanged shared-catalog behavior.
 */
export function canViewRecipe(recipe: Recipe, ownerId?: string): boolean {
  return recipe.visibility !== 'private' || recipe.createdByUserId === ownerId;
}

/** Builds the client-facing shape: safety + rating summary + the asker's own rating. */
function toClient(recipe: Recipe, activeAllergenKeys: Set<string>, ownerId?: string): RecipeWithSafety {
  const { ratings = [], ...rest } = recipe;
  const isFavorite = ownerId ? favoritesRepository.isFavorite(ownerId, recipe.id) : false;
  // US-056 — only surfaced for a favorite (per the AC's framing, "favoritos
  // salvos com o contexto da última preparação"); `null` for a favorite
  // that's never been prepared (AC3's default state), omitted/false-ish
  // entirely for a non-favorite or anonymous request.
  const usageContext = isFavorite && ownerId ? usageContextRepository.find(ownerId, recipe.id) ?? null : null;
  return {
    ...rest,
    safety: computeSafety(recipe, activeAllergenKeys),
    blockedAllergens: blockedAllergensIn(recipe, activeAllergenKeys),
    ratingSummary: summarizeRatings(ratings),
    myRating: (ownerId && ratings.find((r) => r.userId === ownerId)) || null,
    // US-023/US-056 prerequisite plumbing — computed here (same spot as
    // safety/rating) so every RecipeWithSafety response carries it for free,
    // no extra round-trip needed on the detail screen.
    myFavorite: isFavorite,
    usageContext: isFavorite
      ? usageContext && { lastServings: usageContext.lastServings, lastSubstitutions: usageContext.lastSubstitutions }
      : null,
    // US-050 — computed fresh on every read, same spot as safety (never stored).
    skillLevel: computeSkillLevel(recipe),
    // US-063 — same like mechanism the feed already uses, now on every recipe response.
    likeCount: socialRepository.likeCount(recipe.id),
    myLike: ownerId ? socialRepository.isLiked(recipe.id, ownerId) : false,
    authorName: authorNameFor(recipe.createdByUserId),
  };
}

export function attachSafety(recipe: Recipe, ownerId?: string): RecipeWithSafety {
  const activeAllergenKeys = profileService.activeAllergenKeys(ownerId);
  return toClient(recipe, activeAllergenKeys, ownerId);
}

/**
 * US-065 — the single choke point every list-style recipe read in the app
 * goes through (recipes list/search/suggestions/favorites/accompaniments/
 * collections/techniques/plan-generation — see the grep in this module's
 * task notes), so filtering private recipes the requester doesn't own HERE
 * covers all of them for free, with no change needed in any of those
 * individual services.
 */
export function attachSafetyToMany(recipes: Recipe[], ownerId?: string): RecipeWithSafety[] {
  const activeAllergenKeys = profileService.activeAllergenKeys(ownerId);
  return recipes
    .filter((recipe) => canViewRecipe(recipe, ownerId))
    .map((recipe) => toClient(recipe, activeAllergenKeys, ownerId));
}
