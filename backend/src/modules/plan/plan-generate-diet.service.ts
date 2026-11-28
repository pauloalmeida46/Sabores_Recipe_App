/**
 * Diet-goals plan generation (US-023, RF42-43).
 *
 * AC1 ("exclusivamente com as receitas favoritas"): the week is built ONLY
 * from the account's favorite recipes — never the full catalog. This reuses
 * `fillWeekGreedily`, factored out of plan-generate.service.ts (US-020), for
 * all the actual slot-filling machinery (repeat rules, pantry viability,
 * nutrition-balance scoring) — just fed a different candidate pool:
 * `favoritesRepository.list(ownerId)` joined against the recipe catalog and
 * safety-filtered the same way US-020's full-catalog pool is (a favorite
 * that's since become unsafe for the account's restrictions must never be
 * auto-planned).
 *
 * AC3 (minimum favorites): MIN_FAVORITES_FOR_DIET_PLAN = 7, i.e. the
 * simplest possible rotation — one distinct recipe per day of the week.
 * Below that floor the output would be obviously degenerate (the same
 * handful of recipes repeating across almost every slot, not a genuine
 * "plano de dieta"), so generation is refused outright with a clear message
 * instead of silently producing a repetitive week.
 *
 * AC2 (suggestions when goals are missed): after generation, the week's
 * ACTUAL totals (planService.weekNutrition, computed from the real recipes
 * now in the plan) are compared against the weekly goal
 * (profile.dailyGoals * 7), using the same relative-deviation tolerance
 * concept as US-020's CALORIE_OVERAGE_TOLERANCE: more than
 * DIET_GOAL_TOLERANCE (15%) off on calories or any macro counts as "missed"
 * — chosen to match the existing auto-generate heuristic's own 15% overage
 * threshold rather than invent a second, unrelated number. When missed, a
 * suggestion is computed from the REAL numbers (see `buildSuggestions`):
 * the single recipe placed in the week that contributes most to whichever
 * nutrient is furthest off the goal, with an actual computed target scale
 * ratio (not a canned percentage), plus — when a substitution is on file for
 * one of that recipe's key ingredients — that substitution's name.
 *
 * US-024 (RF59) — weight-goal adjustment: when the account's profile has
 * `heightCm`/`currentWeightKg`/`goalWeightKg` ALL set, the effective weekly
 * goals fed into the deviation check above are nudged by
 * `weightProgressFactor` BEFORE comparison — i.e. "progresso em relação à
 * meta" changes what counts as over/under, which changes which recipe's
 * portions get suggested for adjustment and how far. This is a deliberately
 * simple, real heuristic (a flat ±10% nudge once outside a small weight
 * tolerance), not a clinical calorie formula — same spirit as this file's
 * own 15%-tolerance choice above. AC3 ("sem meta cadastrada, o ajuste não é
 * aplicado") holds by construction: `weightProgressFactor` returns exactly 1
 * whenever any of the three fields is missing, a no-op multiplication.
 */
import { recipesRepository } from '../recipes/recipes.repository';
import { favoritesRepository } from '../recipes/favorites.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { profileService } from '../profile/profile.service';
import { nutritionService } from '../nutrition/nutrition.service';
import { substitutionsService } from '../substitutions/substitutions.service';
import { planService } from './plan.service';
import { fillWeekGreedily } from './plan-generate.service';
import { MealSlot, PlanGenerateDietResult, PlanWeek } from './plan.types';
import { RecipeWithSafety } from '../recipes/recipes.types';
import { Profile } from '../profile/profile.types';

/** One distinct favorite per day of the simplest possible 7-day rotation — see header comment. */
export const MIN_FAVORITES_FOR_DIET_PLAN = 7;
/** Same 15%-off concept as plan-generate.service.ts's CALORIE_OVERAGE_TOLERANCE. */
const DIET_GOAL_TOLERANCE = 0.15;
/** Within this many kg of the goal counts as "at goal" — no adjustment nudge. */
const WEIGHT_GOAL_TOLERANCE_KG = 1;
/** Flat nudge applied to every weekly nutrient goal once outside the tolerance (see header comment). */
const WEIGHT_PROGRESS_ADJUST_FACTOR = 0.1;

/** US-024 — see header comment. Returns 1 (no-op) unless all three fields are set and progress is actually needed. */
function weightProgressFactor(profile: Profile): number {
  const { heightCm, currentWeightKg, goalWeightKg } = profile;
  if (!heightCm || !currentWeightKg || !goalWeightKg) return 1;
  const diffKg = currentWeightKg - goalWeightKg;
  if (Math.abs(diffKg) <= WEIGHT_GOAL_TOLERANCE_KG) return 1;
  // Above goal weight → aim lower; below goal weight → aim higher.
  return diffKg > 0 ? 1 - WEIGHT_PROGRESS_ADJUST_FACTOR : 1 + WEIGHT_PROGRESS_ADJUST_FACTOR;
}
const BALANCE_NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'] as const;
type BalanceNutrient = (typeof BALANCE_NUTRIENTS)[number];

const NUTRIENT_LABELS: Record<BalanceNutrient, string> = {
  calories: 'calorias',
  protein: 'proteínas',
  carbs: 'carboidratos',
  fat: 'gorduras',
};

/**
 * Finds, among the recipes actually placed in `week`, the one contributing
 * the most to `nutrient` (per-serving value × how many slots it occupies),
 * then computes the portion-scale ratio that would bring the WEEK's total
 * for that nutrient back to its goal if only that one recipe's portions
 * changed: newTotal = total - contribution*(1-ratio) = goal
 *   => ratio = 1 - (total - goal) / contribution = 1 - signedDeviation / contribution
 * Clamped to 50%-150% — outside that range a single "adjust the portions"
 * tweak stops being a realistic suggestion (if less than half a scoop or
 * one-and-a-half times the recipe, something else is going on). Returns no
 * suggestions when nothing contributes positively to the overshot/undershot
 * nutrient (nothing sensible to suggest).
 */
function buildSuggestions(week: PlanWeek, nutrient: BalanceNutrient, signedDeviation: number): string[] {
  const occurrences = new Map<string, number>();
  for (const day of week.days) {
    for (const meal of ['almoco', 'jantar', 'lanche'] as MealSlot[]) {
      const id = day[meal].recipeId;
      if (!id) continue;
      occurrences.set(id, (occurrences.get(id) ?? 0) + 1);
    }
  }

  let topRecipeId: string | null = null;
  let topContribution = 0;
  for (const [recipeId, count] of occurrences) {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) continue;
    const perServing = nutritionService.computeRecipeNutrition(recipe).perServing[nutrient];
    const contribution = perServing * count;
    if (contribution > topContribution) {
      topContribution = contribution;
      topRecipeId = recipeId;
    }
  }
  if (!topRecipeId || topContribution <= 0) return [];
  const recipe = recipesRepository.findById(topRecipeId);
  if (!recipe) return [];

  const rawRatio = 1 - signedDeviation / topContribution;
  const ratio = Math.min(1.5, Math.max(0.5, rawRatio));
  const percentage = Math.round(ratio * 100);
  const nutrientLabel = NUTRIENT_LABELS[nutrient];

  const suggestions: string[] = [
    `Ajuste as porções de "${recipe.title}" para ~${percentage}% para aproximar das suas metas de ${nutrientLabel}.`,
  ];

  // A substitution only helps when there's actually a next time it's cooked —
  // surface it for whichever key ingredient (or, lacking one, the first
  // ingredient) has one on file, regardless of which nutrient missed.
  const keyIngredient = recipe.ingredients.find((i) => i.isKeyIngredient) ?? recipe.ingredients[0];
  if (keyIngredient) {
    const lookup = substitutionsService.lookup(keyIngredient.name);
    if (lookup.found && lookup.substitutions[0]) {
      suggestions.push(
        `Substituir "${keyIngredient.name}" por "${lookup.substitutions[0].name}" em "${recipe.title}" pode ajudar a aproximar das suas metas de ${nutrientLabel}.`
      );
    }
  }

  return suggestions;
}

export const planGenerateDietService = {
  generate(ownerId: string): PlanGenerateDietResult {
    const favoriteIds = new Set(favoritesRepository.list(ownerId));
    const favoriteRecipes = recipesRepository.list().filter((r) => favoriteIds.has(r.id));
    const safeFavorites: RecipeWithSafety[] = attachSafetyToMany(favoriteRecipes, ownerId).filter(
      (r) => r.safety !== 'unsafe'
    );

    if (safeFavorites.length < MIN_FAVORITES_FOR_DIET_PLAN) {
      return {
        generated: false,
        message: `Você precisa de pelo menos ${MIN_FAVORITES_FOR_DIET_PLAN} receitas favoritas para gerar um plano de dieta (você tem ${safeFavorites.length}).`,
      };
    }

    const { week, unfilledSlots } = fillWeekGreedily(ownerId, safeFavorites);

    const { totals } = planService.weekNutrition(ownerId);
    const profile = profileService.get(ownerId);
    const goals = profile.dailyGoals;
    // US-024 — 1 (no-op) unless the account has all 3 weight-goal fields set.
    const weightFactor = weightProgressFactor(profile);
    const weeklyGoals: Record<BalanceNutrient, number> = {
      calories: goals.calories * 7 * weightFactor,
      protein: goals.protein * 7 * weightFactor,
      carbs: goals.carbs * 7 * weightFactor,
      fat: goals.fat * 7 * weightFactor,
    };

    // Which nutrient (if any) is furthest off its goal, by relative (%) deviation.
    let worstNutrient: BalanceNutrient | null = null;
    let worstRelativeDeviation = 0;
    let worstSignedDeviation = 0; // actual - goal; positive = over, negative = under
    for (const nutrient of BALANCE_NUTRIENTS) {
      const goal = weeklyGoals[nutrient];
      if (goal <= 0) continue;
      const signedDeviation = totals[nutrient] - goal;
      const relativeDeviation = Math.abs(signedDeviation) / goal;
      if (relativeDeviation > worstRelativeDeviation) {
        worstRelativeDeviation = relativeDeviation;
        worstNutrient = nutrient;
        worstSignedDeviation = signedDeviation;
      }
    }

    const suggestions =
      worstNutrient && worstRelativeDeviation > DIET_GOAL_TOLERANCE
        ? buildSuggestions(week, worstNutrient, worstSignedDeviation)
        : [];

    return {
      generated: true,
      week,
      unfilledSlots,
      ...(suggestions.length > 0 ? { suggestions } : {}),
    };
  },
};
