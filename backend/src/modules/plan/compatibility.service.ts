/**
 * Pairwise equipment-conflict check for two recipes planned for the same
 * meal (US-026, RF46) — built on top of the same step data US-025's prep
 * schedule uses (`RecipeStep.stationLabel`/`timerSec`), but answering a
 * different question. plan-schedule.service.ts merges MULTIPLE recipes to
 * minimize a single cook's total time, and never checks whether two
 * simultaneous timer steps would want the same physical equipment (it
 * treats "passive" time as a free resource). Here the question is the
 * opposite: if both recipes are started at the same time with nobody else's
 * work to interleave, would any of their steps compete for one piece of
 * equipment (the AC's own example: two things needing the oven at once)?
 *
 * Each recipe's steps are simulated SOLO, strictly back-to-back from a
 * shared t=0 (no competing recipe to fill a timer's idle gap with, unlike
 * the multi-recipe merge — there's nothing else to do here but wait).
 * Equipment capacity is treated as exactly 1 per `stationLabel` (matches the
 * AC's own "forno" example) — this deliberately doesn't try to model which
 * stations exist in multiples (e.g. two stovetop burners), since the data
 * model has no equipment-quantity field, only a label.
 */
import { AppError } from '../../utils/AppError';
import { normalizeText } from '../../utils/normalize';
import { recipesRepository } from '../recipes/recipes.repository';
import { RecipeStep } from '../recipes/recipes.types';
import { CompatibilityConflict, CompatibilityResult } from './plan.types';

const ACTIVE_STEP_BASE_SEC = 60;
const ACTIVE_STEP_PER_INGREDIENT_SEC = 45;
const ACTIVE_STEP_MAX_SEC = 600;

/** Same heuristic as plan-schedule.service.ts's own estimate — kept in sync deliberately, not imported, since each file's header fully documents its own timing model and an import would hide that this one runs the steps SOLO, not merged. */
function estimateActiveDurationSec(step: RecipeStep): number {
  return Math.min(ACTIVE_STEP_MAX_SEC, ACTIVE_STEP_BASE_SEC + step.ingredientRefs.length * ACTIVE_STEP_PER_INGREDIENT_SEC);
}

interface TimelineItem {
  stationLabel: string;
  startAtSec: number;
  endAtSec: number;
}

function soloTimeline(steps: RecipeStep[]): TimelineItem[] {
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  let clockSec = 0;
  const items: TimelineItem[] = [];
  for (const step of ordered) {
    const durationSec = step.timerSec ?? estimateActiveDurationSec(step);
    const startAtSec = clockSec;
    const endAtSec = startAtSec + durationSec;
    if (step.stationLabel) {
      items.push({ stationLabel: step.stationLabel, startAtSec, endAtSec });
    }
    clockSec = endAtSec;
  }
  return items;
}

export const compatibilityService = {
  check(recipeAId: string, recipeBId: string): CompatibilityResult {
    const recipeA = recipesRepository.findById(recipeAId);
    const recipeB = recipesRepository.findById(recipeBId);
    if (!recipeA) throw AppError.notFound(`Receita ${recipeAId} não encontrada.`);
    if (!recipeB) throw AppError.notFound(`Receita ${recipeBId} não encontrada.`);

    const timelineA = soloTimeline(recipeA.steps);
    const timelineB = soloTimeline(recipeB.steps);

    const conflicts: CompatibilityConflict[] = [];
    // How much to delay recipe B's start so every conflicting step of its
    // starts only once the corresponding step of A has freed the equipment.
    let delaySecNeeded = 0;

    for (const itemA of timelineA) {
      for (const itemB of timelineB) {
        if (normalizeText(itemA.stationLabel) !== normalizeText(itemB.stationLabel)) continue;
        const overlaps = itemA.startAtSec < itemB.endAtSec && itemB.startAtSec < itemA.endAtSec;
        if (!overlaps) continue;
        conflicts.push({
          stationLabel: itemA.stationLabel,
          windowStartSec: Math.max(itemA.startAtSec, itemB.startAtSec),
          windowEndSec: Math.min(itemA.endAtSec, itemB.endAtSec),
        });
        delaySecNeeded = Math.max(delaySecNeeded, itemA.endAtSec - itemB.startAtSec);
      }
    }

    if (conflicts.length === 0) {
      return { compatible: true, recipeATitle: recipeA.title, recipeBTitle: recipeB.title, conflicts: [] };
    }

    const delayMin = Math.ceil(delaySecNeeded / 60);
    return {
      compatible: false,
      recipeATitle: recipeA.title,
      recipeBTitle: recipeB.title,
      conflicts,
      suggestion: `Comece a preparar "${recipeB.title}" cerca de ${delayMin} minuto(s) depois de "${recipeA.title}" para não disputar o(s) mesmo(s) equipamento(s) ao mesmo tempo.`,
    };
  },
};
