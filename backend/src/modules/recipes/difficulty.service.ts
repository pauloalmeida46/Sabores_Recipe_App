/**
 * Skill-level classification + progression suggestion (US-050, RF88-89).
 *
 * RF88/AC1/Regra de negócio: the level is COMPUTED from objective recipe
 * data, never assigned manually (that's what the existing `difficulty` field
 * on the recipe editor already is — a different thing, set by the creator).
 * Three real signals already on every recipe feed a simple 0-6 score:
 *  - techniques.length — US-069's auto-derived technique ids ("número de
 *    técnicas envolvidas").
 *  - the share of steps with an explicit timerSec — a recipe where most
 *    steps need watching a clock is less forgiving than one that's mostly
 *    "misture e sirva" ("precisão de tempos").
 *  - equipmentNeeded.length ("complexidade de equipamentos").
 * This is a real, deterministic heuristic, not a trained/learned model — same
 * spirit as scaling.service.ts's own documented heuristics elsewhere in this
 * module. The exact thresholds are a reasonable, documented judgment call
 * (the AC doesn't pin an exact formula), not a value from any external source.
 *
 * RF89/AC2: progression only ever looks at THIS account's own cook-history
 * (US-048) — once it has completed at least MIN_COMPLETED_FOR_PROGRESSION
 * 'Iniciante' recipes, it suggests 'Intermediário' recipes not yet in that
 * history. Returns an empty list otherwise (AC's implicit empty state).
 */
import { Recipe } from './recipes.types';
import { recipesRepository } from './recipes.repository';
import { cookHistoryRepository } from './cook-history.repository';

export type SkillLevel = 'Iniciante' | 'Intermediário' | 'Avançado';

const MIN_COMPLETED_FOR_PROGRESSION = 3;
const PROGRESSION_SUGGESTION_LIMIT = 3;

/** Buckets `value` into 0 (<= low), 1 (<= mid) or 2 (above mid). */
function bucket(value: number, low: number, mid: number): 0 | 1 | 2 {
  if (value <= low) return 0;
  if (value <= mid) return 1;
  return 2;
}

export function computeSkillLevel(recipe: Recipe): SkillLevel {
  const techniqueScore = bucket(recipe.techniques.length, 0, 1); // 0, 1, 2+ técnicas
  const timedSteps = recipe.steps.filter((s) => s.timerSec != null).length;
  const timingScore = bucket(timedSteps, 0, 2); // 0, 1-2, 3+ passos cronometrados
  const equipmentScore = bucket(recipe.equipmentNeeded.length, 1, 2); // <=1, 2, 3+ equipamentos
  const total = techniqueScore + timingScore + equipmentScore; // 0-6

  if (total <= 1) return 'Iniciante';
  if (total <= 3) return 'Intermediário';
  return 'Avançado';
}

export const difficultyService = {
  skillLevelFor: computeSkillLevel,

  /**
   * Plain `Recipe[]` of progression candidates for `ownerId` — safety
   * filtering (allergen restrictions) is the CALLER's job (see
   * difficulty.controller.ts), same split as suggestions.service.ts, to keep
   * this module decoupled from safety.service.ts (which itself doesn't need
   * to know about progression).
   */
  progressionSuggestions(ownerId: string): Recipe[] {
    const completedRecipeIds = new Set(cookHistoryRepository.listByOwner(ownerId).map((e) => e.recipeId));
    const allRecipes = recipesRepository.listByOwner(ownerId);

    const completedBeginnerCount = allRecipes.filter(
      (r) => completedRecipeIds.has(r.id) && computeSkillLevel(r) === 'Iniciante'
    ).length;
    if (completedBeginnerCount < MIN_COMPLETED_FOR_PROGRESSION) return [];

    return allRecipes
      .filter((r) => !completedRecipeIds.has(r.id) && computeSkillLevel(r) === 'Intermediário')
      .slice(0, PROGRESSION_SUGGESTION_LIMIT);
  },
};
