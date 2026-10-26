/**
 * Cross-recipe optimized prep schedule for one weekday (US-025, RF45).
 *
 * Endpoint shape choice: this is exposed as `POST /api/plan/:weekday/schedule`
 * with an optional `{ completedStepIds: string[] }` body, not
 * `GET .../schedule?completed=id1,id2` (the CSV-in-query pattern
 * search.controller.ts uses for its filters). Reasoning: search's CSV params
 * are a handful of short, STATIC values set once per page load/filter
 * change; `completedStepIds` instead grows by one full UUID-ish step id on
 * every single checkbox tap on the frontend screen and can reach a dozen+
 * entries across 3 recipes — a structured, growing, high-churn list is
 * exactly what the rest of this codebase sends as a POST body (e.g.
 * plan.routes.ts's own `/swap`, which takes two structured slot refs), not a
 * query string. This also sidesteps any URL-length/encoding concerns for a
 * list with no natural cap.
 *
 * --- Ordering heuristic (the real scheduling algorithm) -------------------
 *
 * Every step has at most ONE timing signal in the data model: `timerSec`
 * (passive/hands-off oven-bakes-while-you-do-something-else time). A step
 * with no `timerSec` is "active" (hands-on) and has no explicit duration, so
 * one is estimated (see `estimateActiveDurationSec`) purely to rank active
 * steps against each other by "shortest first" — same spirit as
 * scaling.service.ts estimating volume from unit conversions for a value the
 * data model doesn't carry directly.
 *
 * The schedule is built with a multi-queue greedy merge: one queue per
 * recipe assigned to this weekday (steps kept in their own recipe's original
 * order — a step can never be reordered before an earlier step of the SAME
 * recipe it may depend on). Two clocks are tracked:
 *   - `clockSec`: when the COOK's hands are next free to start a new task.
 *   - `readyAt[recipeId]`: when that recipe's NEXT step is allowed to start
 *     (its previous step's `endAtSec` — a real same-recipe dependency).
 *
 * At each step of the merge:
 *  1. "Available" queue heads are those whose recipe's `readyAt <= clockSec`
 *     (not still blocked waiting on their own prior step). If NONE are
 *     available (every recipe is mid-timer), the cook is genuinely idle —
 *     `clockSec` jumps forward to the soonest `readyAt` among remaining
 *     recipes (there's nothing else to do yet) and availability is rechecked.
 *  2. Among available heads, if any is a TIMER step, one is started
 *     immediately — passive time should begin as early as possible so it
 *     overlaps with active work on other recipes. When several recipes'
 *     heads are ALL timer steps, the one with the LONGEST `timerSec` is
 *     preferred (starting the longest wait first maximizes the overlap
 *     window available for everything else) — a loose tie-break, not
 *     specified by the task, documented here as a judgment call.
 *  3. Otherwise (no available timer step), the available ACTIVE step with
 *     the SMALLEST estimated duration is picked — quick wins first, same
 *     "shortest job first" idea that minimizes how long anything sits idle.
 *  4. Scheduling a TIMER step sets `startAtSec = clockSec`,
 *     `endAtSec = startAtSec + timerSec`, and does NOT advance `clockSec`
 *     (the cook isn't occupied — it just runs in the background). Scheduling
 *     an ACTIVE step sets `endAtSec = startAtSec + estimatedDuration` AND
 *     advances `clockSec` to that `endAtSec` (the cook WAS occupied).
 *     Either way, `readyAt[recipe]` becomes this step's `endAtSec`.
 *
 * `totalEstimatedSec`: the task description says "the final step's
 * endAtSec", which assumes the step that starts last is also the step that
 * finishes last. That's usually true, but NOT when a long timer step is
 * scheduled early and its recipe has no more steps after it (e.g. a cake
 * that just needs to bake and then the recipe is done) — later-starting,
 * quicker active steps from other recipes could finish-and-print after it
 * while the oven is still running. Taking the MAX `endAtSec` across every
 * item instead correctly reflects when everything is truly done, and is
 * identical to "the final step's endAtSec" whenever no timer is still
 * pending at the end — documented deviation from the literal wording, for
 * the reason above.
 *
 * "Atualizar conforme as etapas forem concluídas" (AC3): `completedStepIds`
 * are filtered out of every recipe's queue BEFORE the merge runs, and the
 * whole schedule is recomputed from `clockSec = 0` — i.e. "if I resumed
 * cooking right now". There's no persisted "completed at" timestamp in the
 * request shape, so this doesn't try to account for real elapsed wall time
 * since each checkbox tap — an accepted simplification.
 */
import { AppError } from '../../utils/AppError';
import { planRepository } from './plan.repository';
import { recipesRepository } from '../recipes/recipes.repository';
import { MEAL_SLOTS, PlanScheduleItem, PlanScheduleResult, Weekday } from './plan.types';
import { RecipeStep } from '../recipes/recipes.types';

/** Base hands-on time any step needs (reading it, positioning yourself at the station). */
const ACTIVE_STEP_BASE_SEC = 60;
/** Extra handling time per ingredient the step touches (measuring, chopping, adding). */
const ACTIVE_STEP_PER_INGREDIENT_SEC = 45;
/** Caps a single estimated active step so one verbose step can't dominate the whole schedule's shape. */
const ACTIVE_STEP_MAX_SEC = 600;

function estimateActiveDurationSec(step: RecipeStep): number {
  return Math.min(ACTIVE_STEP_MAX_SEC, ACTIVE_STEP_BASE_SEC + step.ingredientRefs.length * ACTIVE_STEP_PER_INGREDIENT_SEC);
}

interface RecipeQueue {
  recipeId: string;
  recipeTitle: string;
  steps: RecipeStep[];
}

export const planScheduleService = {
  buildSchedule(ownerId: string, weekday: Weekday, completedStepIds: string[]): PlanScheduleResult {
    const day = planRepository.getDay(ownerId, weekday);
    if (!day) throw AppError.notFound(`Dia ${weekday} não encontrado no plano da semana.`);

    const completed = new Set(completedStepIds);
    const queues: RecipeQueue[] = [];
    for (const meal of MEAL_SLOTS) {
      const recipeId = day[meal].recipeId;
      if (!recipeId) continue;
      const recipe = recipesRepository.findById(recipeId);
      if (!recipe) continue;
      const steps = [...recipe.steps].sort((a, b) => a.order - b.order).filter((s) => !completed.has(s.id));
      if (steps.length === 0) continue;
      queues.push({ recipeId: recipe.id, recipeTitle: recipe.title, steps });
    }

    const pointer = new Map<string, number>(queues.map((q) => [q.recipeId, 0]));
    const readyAt = new Map<string, number>(queues.map((q) => [q.recipeId, 0]));
    const hasRemaining = (q: RecipeQueue) => pointer.get(q.recipeId)! < q.steps.length;
    const headOf = (q: RecipeQueue) => q.steps[pointer.get(q.recipeId)!];

    let clockSec = 0;
    const items: PlanScheduleItem[] = [];

    while (queues.some(hasRemaining)) {
      const remainingQueues = queues.filter(hasRemaining);
      let candidates = remainingQueues.filter((q) => readyAt.get(q.recipeId)! <= clockSec);

      if (candidates.length === 0) {
        // Every recipe is still mid-timer — the cook is idle until the soonest one frees up.
        clockSec = Math.min(...remainingQueues.map((q) => readyAt.get(q.recipeId)!));
        candidates = remainingQueues.filter((q) => readyAt.get(q.recipeId)! <= clockSec);
      }

      const timerCandidates = candidates.filter((q) => !!headOf(q).timerSec);
      const winner =
        timerCandidates.length > 0
          ? timerCandidates.reduce((best, q) => (headOf(q).timerSec! > headOf(best).timerSec! ? q : best))
          : candidates.reduce((best, q) =>
              estimateActiveDurationSec(headOf(q)) < estimateActiveDurationSec(headOf(best)) ? q : best
            );

      const step = headOf(winner);
      const startAtSec = clockSec;
      let endAtSec: number;
      if (step.timerSec) {
        endAtSec = startAtSec + step.timerSec; // passive — doesn't occupy the cook.
      } else {
        endAtSec = startAtSec + estimateActiveDurationSec(step);
        clockSec = endAtSec; // active — the cook was occupied until now.
      }

      readyAt.set(winner.recipeId, endAtSec);
      pointer.set(winner.recipeId, pointer.get(winner.recipeId)! + 1);

      items.push({
        recipeId: winner.recipeId,
        recipeTitle: winner.recipeTitle,
        stepId: step.id,
        stepText: step.text,
        timerSec: step.timerSec,
        startAtSec,
        endAtSec,
      });
    }

    items.sort((a, b) => a.startAtSec - b.startAtSec || a.endAtSec - b.endAtSec);
    const totalEstimatedSec = items.length > 0 ? Math.max(...items.map((i) => i.endAtSec)) : 0;

    return { weekday, totalEstimatedSec, items };
  },
};
