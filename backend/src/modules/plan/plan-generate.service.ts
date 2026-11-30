/**
 * Automatic weekly plan generation (US-020, RF37).
 *
 * The AC is loose ("gere um cardápio semanal... balanceando macronutrientes
 * e variando tipos de cozinha... indique quais refeições não puderam ser
 * preenchidas") — there's no exact spec for the scoring formula, so this is
 * a reasoned heuristic, documented here the same way suggestions.service.ts
 * and scaling.service.ts document their own judgment calls.
 *
 * Candidate pool: every recipe that isn't 'unsafe' for the account's active
 * restrictions (attachSafetyToMany + safety filter, same rule suggestions.
 * service.ts and the Plan screen's picker already apply — an auto-generated
 * plan must never be less safe than a manually-built one).
 *
 * The 21 slots (7 Weekday x 3 MealSlot, in WEEKDAYS/MEAL_SLOTS order: SEG/
 * almoco, SEG/jantar, SEG/lanche, TER/almoco, ...) are filled greedily, one
 * at a time, in that fixed order. For each slot:
 *
 * 1. Repeat rule: a recipe already used in an earlier slot this week is
 *    excluded — UNLESS the safe candidate pool has fewer than 21 recipes
 *    (impossible to fill 21 unique slots otherwise), in which case repeats
 *    are allowed but never twice on the SAME day. This is a hard filter,
 *    applied before anything else.
 * 2. Pantry viability: candidates needing more than MAX_ADDITIONAL_ITEMS
 *    (3, same constant suggestions.service.ts uses) missing ingredients are
 *    excluded. If nothing survives steps 1+2, the slot is left unfilled
 *    (`recipeId: null`) and recorded in `unfilledSlots` — we never force a
 *    bad pick just to fill every slot, per the AC.
 * 3. Among the survivors, rank by (in order, each a tie-break on the
 *    previous — "similarly viable" is read as "same missing-ingredient
 *    count"):
 *      a. missingIngredients.length ascending (lower = more pantry-viable).
 *      b. different cuisine than the immediately-preceding FILLED slot
 *         (skipped ones don't count) — a soft preference, not a filter, so
 *         "no other cuisine available" never blocks a fill.
 *      c. nutrition balance: how close the running weekly total (summed via
 *         nutritionService.computeRecipeNutrition(...).perServing across
 *         already-filled slots) would land, after adding this candidate,
 *         to the proportional target-so-far for calories/protein/carbs/fat
 *         (fiber/sodium/sugar are left out of the balancing heuristic to
 *         keep the "macronutrient balance" AC's scope manageable). See
 *         `MEAL_SHARE_OF_DAILY_GOAL` below for the per-slot-type share used
 *         to build that target. A candidate whose addition would push the
 *         week's running calories past ~115% of the weekly calorie goal is
 *         heavily deprioritized (not hard-excluded — leaving a slot empty
 *         over a calorie overage would contradict "don't force a bad pick
 *         vs AC37's balance want", so it's a strong tie-break, not a filter).
 *      d. prefer a never-yet-used recipe over a repeat; among repeats,
 *         prefer whichever was used LONGEST ago in the generation sequence
 *         (smallest "last used at slot index").
 *      e. final fallback: recipe title, alphabetically — pure determinism.
 *
 * Per-slot nutrition share: the AC talks about a DAILY goal split across 3
 * meals/week-equally, but a flat 1/21 share would make lunch/dinner and
 * snack targets identical, which doesn't match how people actually eat.
 * Instead each meal TYPE gets a fixed share of the daily goal: almoço 40%,
 * jantar 35%, lanche 25% (sums to 100% of one day; over the 7 days this
 * naturally totals the weekly goal). This is the "reasonable per-slot share"
 * judgment call the task description explicitly invites.
 */
import { recipesRepository } from '../recipes/recipes.repository';
import { matchIngredientsToPantry, MAX_ADDITIONAL_ITEMS } from '../recipes/suggestions.service';
import { attachSafetyToMany } from '../safety/safety.service';
import { pantryRepository } from '../pantry/pantry.repository';
import { profileService } from '../profile/profile.service';
import { nutritionService } from '../nutrition/nutrition.service';
import { normalizeText } from '../../utils/normalize';
import { planRepository } from './plan.repository';
import { MEAL_SLOTS, MealSlot, PlanDay, PlanGenerateResult, PlanSlotRef, PlanWeek, WEEKDAYS, Weekday } from './plan.types';
import { RecipeWithSafety } from '../recipes/recipes.types';

/** Share of the DAILY goal each meal type is targeted at (documented above) — must sum to 1. */
const MEAL_SHARE_OF_DAILY_GOAL: Record<MealSlot, number> = {
  almoco: 0.4,
  jantar: 0.35,
  lanche: 0.25,
};

/** Nutrients used for the balancing heuristic — see header comment on why fiber/sodium/sugar are excluded. */
const BALANCE_NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'] as const;

/** How far over the weekly calorie goal a pick can push the running total before it's heavily deprioritized. */
const CALORIE_OVERAGE_TOLERANCE = 1.15;
/** Large enough to outrank any realistic nutrition-deviation score, without being used as a hard exclusion. */
const CALORIE_OVERAGE_PENALTY = 1000;

interface RunningTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const ZERO_RUNNING: RunningTotals = { calories: 0, protein: 0, carbs: 0, fat: 0 };

function buildSlotOrder(): PlanSlotRef[] {
  const slots: PlanSlotRef[] = [];
  for (const weekday of WEEKDAYS) {
    for (const meal of MEAL_SLOTS) slots.push({ weekday, meal });
  }
  return slots;
}

/**
 * The core greedy slot-filling loop, factored out of `generate()` so US-023's
 * `POST /api/plan/generate-diet` (plan-generate-diet.service.ts) can reuse
 * the exact same candidate-pool/repeat-rules/pantry-viability/nutrition-
 * balance machinery against a DIFFERENT candidate pool (favorites-only)
 * instead of duplicating ~90 lines of scoring logic. Message-building stays
 * out of this function — each caller phrases its own result message (the
 * wording differs: "não há receitas seguras" vs "favoritos insuficientes"
 * don't apply the same way to both callers).
 */
export function fillWeekGreedily(
  ownerId: string,
  safeCandidates: RecipeWithSafety[]
): { week: PlanWeek; unfilledSlots: PlanSlotRef[]; slotsFilledSoFar: number } {
    const pantryItems = pantryRepository.list(ownerId).map((p) => ({ ...p, norm: normalizeText(p.name) }));
    const dailyGoals = profileService.get(ownerId).dailyGoals;
    const weeklyCalorieGoal = dailyGoals.calories * 7;

    // Nutrition per serving is static per recipe — compute it once up front
    // instead of re-deriving it for every slot's candidate ranking.
    const perServingByRecipeId = new Map<string, RunningTotals>();
    for (const recipe of safeCandidates) {
      const { perServing } = nutritionService.computeRecipeNutrition(recipe);
      perServingByRecipeId.set(recipe.id, {
        calories: perServing.calories,
        protein: perServing.protein,
        carbs: perServing.carbs,
        fat: perServing.fat,
      });
    }

    const repeatsAllowed = safeCandidates.length < 21;
    const usedCount = new Map<string, number>();
    const lastUsedAtSlotIndex = new Map<string, number>();
    const usedOnDay = new Map<Weekday, Set<string>>();
    for (const weekday of WEEKDAYS) usedOnDay.set(weekday, new Set());

    const currentWeek = planRepository.getWeek(ownerId);
    const daysByWeekday = new Map<Weekday, PlanDay>(currentWeek.days.map((d) => [d.weekday, d]));

    let runningTotals: RunningTotals = { ...ZERO_RUNNING };
    let slotsFilledSoFar = 0;
    let previousCuisine: string | undefined;
    const unfilledSlots: PlanSlotRef[] = [];

    const slotOrder = buildSlotOrder();
    slotOrder.forEach((slot, slotIndex) => {
      const { weekday, meal } = slot;

      const eligible = safeCandidates.filter((recipe) => {
        if (!repeatsAllowed) return !usedCount.has(recipe.id);
        return !usedOnDay.get(weekday)!.has(recipe.id);
      });

      const viable = eligible
        .map((recipe) => ({
          recipe,
          missingCount: matchIngredientsToPantry(recipe.ingredients, pantryItems).missingIngredients.length,
        }))
        .filter((c) => c.missingCount <= MAX_ADDITIONAL_ITEMS);

      if (viable.length === 0) {
        unfilledSlots.push({ weekday, meal });
        return;
      }

      // Cumulative target through (and including) this slot: the sum of
      // every slot-type's share of the daily goal, up to this point in the
      // fixed generation order — independent of which candidate wins it.
      const cumulativeShare = slotOrder
        .slice(0, slotIndex + 1)
        .reduce((sum, s) => sum + MEAL_SHARE_OF_DAILY_GOAL[s.meal], 0);
      const targetSoFar: RunningTotals = {
        calories: dailyGoals.calories * cumulativeShare,
        protein: dailyGoals.protein * cumulativeShare,
        carbs: dailyGoals.carbs * cumulativeShare,
        fat: dailyGoals.fat * cumulativeShare,
      };

      const ranked = viable
        .map(({ recipe, missingCount }) => {
          const perServing = perServingByRecipeId.get(recipe.id) ?? ZERO_RUNNING;
          const projected: RunningTotals = {
            calories: runningTotals.calories + perServing.calories,
            protein: runningTotals.protein + perServing.protein,
            carbs: runningTotals.carbs + perServing.carbs,
            fat: runningTotals.fat + perServing.fat,
          };

          let deviation = 0;
          for (const nutrient of BALANCE_NUTRIENTS) {
            const weeklyGoal = dailyGoals[nutrient] * 7;
            if (weeklyGoal <= 0) continue;
            deviation += Math.abs(projected[nutrient] - targetSoFar[nutrient]) / weeklyGoal;
          }
          if (weeklyCalorieGoal > 0 && projected.calories > weeklyCalorieGoal * CALORIE_OVERAGE_TOLERANCE) {
            deviation += CALORIE_OVERAGE_PENALTY;
          }

          return {
            recipe,
            missingCount,
            sameCuisineAsPrevious: previousCuisine !== undefined && recipe.cuisine === previousCuisine,
            deviation,
            usedCount: usedCount.get(recipe.id) ?? 0,
            lastUsedAtSlotIndex: lastUsedAtSlotIndex.get(recipe.id) ?? -1,
          };
        })
        .sort((a, b) => {
          if (a.missingCount !== b.missingCount) return a.missingCount - b.missingCount;
          if (a.sameCuisineAsPrevious !== b.sameCuisineAsPrevious) {
            return Number(a.sameCuisineAsPrevious) - Number(b.sameCuisineAsPrevious);
          }
          if (a.deviation !== b.deviation) return a.deviation - b.deviation;
          if (a.usedCount !== b.usedCount) return a.usedCount - b.usedCount;
          if (a.lastUsedAtSlotIndex !== b.lastUsedAtSlotIndex) return a.lastUsedAtSlotIndex - b.lastUsedAtSlotIndex;
          return a.recipe.title.localeCompare(b.recipe.title, 'pt-BR');
        });

      const winner = ranked[0].recipe;
      const day = daysByWeekday.get(weekday)!;
      day[meal] = { recipeId: winner.id };

      usedCount.set(winner.id, (usedCount.get(winner.id) ?? 0) + 1);
      lastUsedAtSlotIndex.set(winner.id, slotIndex);
      usedOnDay.get(weekday)!.add(winner.id);
      const perServing = perServingByRecipeId.get(winner.id) ?? ZERO_RUNNING;
      runningTotals = {
        calories: runningTotals.calories + perServing.calories,
        protein: runningTotals.protein + perServing.protein,
        carbs: runningTotals.carbs + perServing.carbs,
        fat: runningTotals.fat + perServing.fat,
      };
      previousCuisine = winner.cuisine;
      slotsFilledSoFar += 1;
    });

    const week = planRepository.setWeek(ownerId, Array.from(daysByWeekday.values()));

  return { week, unfilledSlots, slotsFilledSoFar };
}

export const planGenerateService = {
  generate(ownerId: string): PlanGenerateResult {
    const safeCandidates: RecipeWithSafety[] = attachSafetyToMany(recipesRepository.listByOwner(ownerId), ownerId).filter(
      (r) => r.safety !== 'unsafe'
    );
    const { week, unfilledSlots, slotsFilledSoFar } = fillWeekGreedily(ownerId, safeCandidates);

    let message: string | undefined;
    if (safeCandidates.length === 0) {
      message = 'Nenhuma receita segura para as suas restrições foi encontrada — nenhuma refeição pôde ser preenchida.';
    } else if (unfilledSlots.length === 0) {
      message = `Planejamento gerado! As ${slotsFilledSoFar} refeições da semana foram preenchidas.`;
    } else {
      message = `Planejamento gerado, mas ${unfilledSlots.length} de 21 refeições não puderam ser preenchidas (faltam mais de ${MAX_ADDITIONAL_ITEMS} itens na despensa para as receitas seguras disponíveis nesses horários).`;
    }

    return { week, unfilledSlots, message };
  },
};
