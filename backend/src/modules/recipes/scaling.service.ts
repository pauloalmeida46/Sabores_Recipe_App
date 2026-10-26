/**
 * Recipe scaling (US-035, RF62-64).
 *
 * Ingredient quantities scale by targetServings/originalServings, except:
 *  - scalingRule 'fixed'  -> quantity unchanged (e.g. "a gosto" seasoning)
 *  - scalingRule 'sqrt'   -> scales by sqrt(ratio), a common non-linear rule
 *    for leavening/spices where doubling servings shouldn't double the punch
 *    (AC2).
 *
 * Equipment-capacity warning (AC3) heuristic, documented here since the AC
 * doesn't pin an exact formula: we estimate the scaled recipe's total liquid
 * volume by converting each scaled ingredient to liters (volume units
 * directly, weight units via the seeded density table when known; count-based
 * units like "unid"/"a gosto" are treated as negligible and skipped) and warn
 * when that estimate exceeds `equipmentCapacityLiters`.
 *
 * US-034 (RF60-61) measure-feedback adjustment: `RateRecipeScreen` lets
 * cooks optionally say whether a recipe's original quantities felt right.
 * Once at least 3 people have answered that specific question AND a clear
 * majority (>50% of just those answers — 'correct' counts as a vote too, so
 * a near-even split never triggers an adjustment) say the quantities ran
 * big/small, we nudge every scaled quantity by a small, fixed, documented
 * multiplier: ×0.92 (-8%) when 'too_much' has the majority, ×1.08 (+8%) when
 * 'too_little' does. These numbers are deliberately modest (not a computed
 * regression against the actual reported sizes, which this app has no data
 * model for) so one or two noisy opinions can only ever nudge, never swing,
 * the result — see computeMeasureAdjustment() below.
 *
 * US-036 (RF65) step-timing adjustment, scaling DOWN only: when
 * `targetServings < originalServings`, each step that has a `timerSec` is
 * classified by a keyword match on its text as either:
 *  - "passive/fixed-process" ("ferva"/"cozinhe"/"asse"/"frite"/"descanse" —
 *    processes that take roughly the same time regardless of batch size,
 *    like getting a pot of water to boil): its `timerSec` is kept UNCHANGED —
 *    this is the AC's "keep a minimum time for processes that don't scale
 *    down" floor.
 *  - "active/scalable" (everything else with a timer — chopping, mixing,
 *    stirring): its `timerSec` scales by the same `sqrt(ratio)` rule already
 *    used above for seasoning quantities (diminishing returns — a smaller
 *    batch isn't proportionally faster to prep), with a hard floor of 30s so
 *    nothing becomes absurdly short.
 * Scaling UP never needs a time floor (nothing here "doesn't scale down" when
 * you're scaling up), so `scaledSteps`/`estimatedTotalTimeMin` are only
 * computed when the ratio is < 1 — see computeScaledSteps()/
 * computeEstimatedTotalTimeMin() below.
 */
import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { conversionsService } from '../conversions/conversions.service';
import { usageContextRepository } from './usage-context.repository';
import { normalizeText } from '../../utils/normalize';
import { MeasureFeedback, Recipe, RecipeIngredient, RecipeRating, RecipeStep } from './recipes.types';

const MEASURE_ADJUSTMENT_MIN_OPINIONS = 3;
const TOO_MUCH_FACTOR = 0.92;
const TOO_LITTLE_FACTOR = 1.08;

interface MeasureAdjustment {
  factor: number;
  applied: boolean;
  note?: string;
}

/** See the US-034 doc comment above for the thresholds/multipliers used here. */
function computeMeasureAdjustment(ratings: RecipeRating[] | undefined): MeasureAdjustment {
  const opinions = (ratings ?? [])
    .map((r) => r.measureFeedback)
    .filter((f): f is MeasureFeedback => f != null);
  if (opinions.length < MEASURE_ADJUSTMENT_MIN_OPINIONS) return { factor: 1, applied: false };

  const counts: Record<MeasureFeedback, number> = { correct: 0, too_little: 0, too_much: 0 };
  for (const opinion of opinions) counts[opinion] += 1;
  const total = opinions.length;

  if (counts.too_much / total > 0.5) {
    return {
      factor: TOO_MUCH_FACTOR,
      applied: true,
      note: 'Ajustado -8% com base no feedback de outros cozinheiros: a maioria achou a quantidade original grande demais.',
    };
  }
  if (counts.too_little / total > 0.5) {
    return {
      factor: TOO_LITTLE_FACTOR,
      applied: true,
      note: 'Ajustado +8% com base no feedback de outros cozinheiros: a maioria achou a quantidade original pequena demais.',
    };
  }
  return { factor: 1, applied: false };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function scaleQuantity(ingredient: RecipeIngredient, ratio: number): number {
  if (ingredient.scalingRule === 'fixed') return ingredient.quantity;
  if (ingredient.scalingRule === 'sqrt') return round(ingredient.quantity * Math.sqrt(ratio));
  return round(ingredient.quantity * ratio);
}

/**
 * Sums each ingredient's estimated volume in liters, reusing the module 9
 * conversion+density logic. Volume units (and household measures) convert
 * directly; weight units convert via the seeded density table when known.
 * Count-based units ("unid", "a gosto", "garrafa", ...) and weight units
 * with no known density are treated as a negligible volume contribution.
 */
function estimateVolumeLiters(ingredients: RecipeIngredient[]): number {
  let totalMl = 0;
  for (const ing of ingredients) {
    try {
      const result = conversionsService.convert({
        value: ing.quantity,
        fromUnit: ing.unit,
        toUnit: 'ml',
        ingredient: ing.name,
      });
      if (result.ok) totalMl += result.value;
    } catch {
      // Unit not recognized as weight/volume (e.g. "unid", "a gosto") — skip.
    }
  }
  return totalMl / 1000;
}

/** See the US-036 doc comment above for the exact keyword list/thresholds used here. */
const PASSIVE_PROCESS_KEYWORDS = ['ferva', 'cozinhe', 'asse', 'frite', 'descanse'];
const MIN_SCALED_STEP_TIMER_SEC = 30;

function isPassiveProcessStep(stepText: string): boolean {
  const normalized = normalizeText(stepText);
  return PASSIVE_PROCESS_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

export interface ScaledStepTiming {
  stepId: string;
  timerSec?: number;
}

/**
 * US-036 — only meaningful when scaling DOWN (`ratio < 1`); returns
 * `undefined` otherwise (scaling up never needs a time floor). Every step
 * that has a `timerSec` gets an entry: passive/fixed-process steps keep their
 * original `timerSec` (the floor), active/scalable steps scale by
 * `sqrt(ratio)` with a 30s hard minimum. See the module doc comment above.
 */
function computeScaledSteps(steps: RecipeStep[], ratio: number): ScaledStepTiming[] | undefined {
  if (ratio >= 1) return undefined;
  const timedSteps = steps.filter((s) => s.timerSec != null);
  if (timedSteps.length === 0) return undefined;

  const sqrtRatio = Math.sqrt(ratio);
  return timedSteps.map((step) => {
    const original = step.timerSec as number;
    if (isPassiveProcessStep(step.text)) {
      return { stepId: step.id, timerSec: original };
    }
    return { stepId: step.id, timerSec: Math.max(MIN_SCALED_STEP_TIMER_SEC, Math.round(original * sqrtRatio)) };
  });
}

/**
 * US-036 — recalculated total time when scaling DOWN, `undefined` otherwise.
 * Simplified per the AC: the original `totalTimeMin` scaled by `sqrt(ratio)`,
 * floored at the (unscaled) total of the passive/fixed-process steps' own
 * minutes, so the estimate never implies a passive process finished faster
 * than it actually can.
 */
function computeEstimatedTotalTimeMin(recipe: Recipe, ratio: number): number | undefined {
  if (ratio >= 1) return undefined;

  const passiveMinutes = recipe.steps
    .filter((s) => s.timerSec != null && isPassiveProcessStep(s.text))
    .reduce((sum, s) => sum + (s.timerSec as number) / 60, 0);

  const scaledTotal = recipe.totalTimeMin * Math.sqrt(ratio);
  return Math.round(Math.max(passiveMinutes, scaledTotal));
}

export interface ScaleResult {
  recipeId: string;
  originalServings: number;
  targetServings: number;
  ratio: number;
  ingredients: RecipeIngredient[];
  warning?: string;
  /** US-034 — whether the measure-feedback adjustment (see doc comment above) was applied. */
  adjustmentApplied: boolean;
  /** Plain-language explanation of the adjustment; only present when `adjustmentApplied` is true. */
  adjustmentNote?: string;
  /** US-036 — per-step adjusted timers, only present when scaling DOWN (see doc comment above). */
  scaledSteps?: ScaledStepTiming[];
  /** US-036 — recalculated total prep+cook time in minutes, only present when scaling DOWN. */
  estimatedTotalTimeMin?: number;
}

export const scalingService = {
  /**
   * `ownerId` is optional — this route has no auth requirement (see
   * recipes.routes.ts), so an anonymous call just skips recording usage
   * context (US-056). When present and `targetServings` actually differs
   * from the recipe's own servings, upserts the account's "last used"
   * serving scale for this recipe (surfaced back via safety.service.ts's
   * `usageContext`, only for favorited recipes).
   */
  scale(recipeId: string, targetServings: number, ownerId?: string): ScaleResult {
    if (targetServings <= 0) throw AppError.badRequest('targetServings deve ser maior que zero.');
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    if (ownerId && targetServings !== recipe.servings) {
      usageContextRepository.setLastServings(ownerId, recipeId, targetServings);
    }

    const ratio = targetServings / recipe.servings;
    const adjustment = computeMeasureAdjustment(recipe.ratings);
    const scaledIngredients = recipe.ingredients.map((ing) => ({
      ...ing,
      quantity: round(scaleQuantity(ing, ratio) * adjustment.factor),
    }));

    const result: ScaleResult = {
      recipeId,
      originalServings: recipe.servings,
      targetServings,
      ratio: round(ratio),
      ingredients: scaledIngredients,
      adjustmentApplied: adjustment.applied,
      adjustmentNote: adjustment.note,
      scaledSteps: computeScaledSteps(recipe.steps, ratio),
      estimatedTotalTimeMin: computeEstimatedTotalTimeMin(recipe, ratio),
    };

    if (recipe.equipmentCapacityLiters) {
      const estimatedLiters = estimateVolumeLiters(scaledIngredients);
      if (estimatedLiters > recipe.equipmentCapacityLiters) {
        result.warning = `O volume estimado (~${round(estimatedLiters)} L) pode exceder a capacidade do equipamento (${recipe.equipmentCapacityLiters} L). Considere preparar em lotes.`;
      }
    }

    return result;
  },
};
