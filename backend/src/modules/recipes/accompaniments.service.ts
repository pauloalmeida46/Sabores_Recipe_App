/**
 * Accompaniment suggestions for a main dish (US-027, RF47).
 *
 * Only a `course === 'principal'` recipe gets suggestions (AC1) — anything
 * else returns an empty list, never an error (there's nothing to suggest
 * sides FOR a side dish itself). Candidates are every OTHER recipe whose
 * `course` is NOT 'principal' (so 'acompanhamento'/'entrada'/'sobremesa'),
 * safety-filtered the same way every other suggestion flow in this codebase
 * is (see suggestions.service.ts's header comment — unsafe recipes never
 * surface in a suggestion list).
 *
 * Scoring weights (the AC is loose — "considerando sabor e tempo de
 * preparo" — so this is a reasoned judgment call, same convention as
 * plan-generate.service.ts/scaling.service.ts's documented heuristics):
 *
 *   +2  same `cuisine` as the main dish — the strongest available "goes well
 *       together" signal in the data model, used as a practical stand-in for
 *       an explicit "flavor profile" field (which doesn't exist anywhere).
 *   +1  per shared tag/dietTag with the main dish (compared via
 *       normalizeText — case/accent-insensitive), e.g. both 'vegetariano' or
 *       both carrying a 'picante' tag.
 *   +0..2  a time-based bonus inversely proportional to totalTimeMin —
 *       AC2 explicitly calls out "tempo de preparo" as a factor: a side that
 *       takes close to 0 minutes gets close to the full +2 bonus, linearly
 *       down to +0 at/after TIME_BONUS_CUTOFF_MIN (60 minutes — chosen as a
 *       "this would be an inconvenient side to prep alongside a main dish"
 *       threshold, not a measured figure).
 *
 * The top 3 by total score are returned (empty array, no error, when nothing
 * qualifies); ties break alphabetically by title for determinism, the same
 * final fallback plan-generate.service.ts's ranking uses.
 */
import { recipesRepository } from './recipes.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { normalizeText } from '../../utils/normalize';
import { RecipeWithSafety } from './recipes.types';

const TIME_BONUS_CAP = 2;
const TIME_BONUS_CUTOFF_MIN = 60;
const TOP_N = 3;

function timeBonus(totalTimeMin: number): number {
  const clamped = Math.min(Math.max(totalTimeMin, 0), TIME_BONUS_CUTOFF_MIN);
  return TIME_BONUS_CAP * (1 - clamped / TIME_BONUS_CUTOFF_MIN);
}

export const accompanimentsService = {
  suggest(recipeId: string, ownerId?: string): RecipeWithSafety[] {
    const main = recipesRepository.findById(recipeId);
    if (!main || (main.course ?? 'principal') !== 'principal') return [];

    // Recipes are private per account — "other dishes that pair well" only
    // makes sense among the SAME cook's other recipes (not the viewer's own,
    // which may have nothing to do with this one), so this scopes to the
    // main recipe's owner, independent of who's actually viewing it.
    const candidates = recipesRepository
      .listByOwner(main.createdByUserId ?? undefined)
      .filter((r) => r.id !== recipeId && (r.course ?? 'principal') !== 'principal');
    const safeCandidates = attachSafetyToMany(candidates, ownerId).filter((r) => r.safety !== 'unsafe');

    const mainTagsNorm = new Set([...main.tags, ...main.dietTags].map(normalizeText));
    const mainCuisineNorm = normalizeText(main.cuisine);

    const scored = safeCandidates.map((recipe) => {
      let score = 0;
      if (normalizeText(recipe.cuisine) === mainCuisineNorm) score += 2;
      const sharedTagCount = [...recipe.tags, ...recipe.dietTags].filter((t) => mainTagsNorm.has(normalizeText(t))).length;
      score += sharedTagCount;
      score += timeBonus(recipe.totalTimeMin);
      return { recipe, score };
    });

    return scored
      .sort((a, b) =>
        b.score !== a.score ? b.score - a.score : a.recipe.title.localeCompare(b.recipe.title, 'pt-BR')
      )
      .slice(0, TOP_N)
      .map((s) => s.recipe);
  },
};
