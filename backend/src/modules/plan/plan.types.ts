export type Weekday = 'SEG' | 'TER' | 'QUA' | 'QUI' | 'SEX' | 'SÁB' | 'DOM';
export type MealSlot = 'almoco' | 'jantar' | 'lanche';

export const WEEKDAYS: Weekday[] = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
export const MEAL_SLOTS: MealSlot[] = ['almoco', 'jantar', 'lanche'];

export interface PlanMeal {
  recipeId: string | null;
}

export interface PlanDay {
  weekday: Weekday;
  almoco: PlanMeal;
  jantar: PlanMeal;
  lanche: PlanMeal;
}

/**
 * A single, perpetual "current week" keyed only by weekday name — no dates,
 * no month. Replaces an earlier calendar-week design whose label was
 * computed once per account and cached forever, so it silently went stale
 * (an account that first touched its plan months ago stayed stuck showing
 * that old month indefinitely). Weekday-only sidesteps staleness entirely:
 * there's nothing date-based left to go stale.
 */
export interface PlanWeek {
  days: PlanDay[];
}

/** One slot in the week, identified by weekday + meal — used by swap (US-021) and generate (US-020). */
export interface PlanSlotRef {
  weekday: Weekday;
  meal: MealSlot;
}

/** Response shape of POST /api/plan/generate (US-020). */
export interface PlanGenerateResult {
  week: PlanWeek;
  /** Slots that couldn't be filled — no safe, pantry-viable (<=3 missing items) recipe was available. */
  unfilledSlots: PlanSlotRef[];
  message?: string;
}

/**
 * Response shape of POST /api/plan/generate-diet (US-023). `week`/
 * `unfilledSlots` are only present when `generated` is true — see
 * plan-generate-diet.service.ts for the minimum-favorites gate that decides
 * `generated: false` (plus `message`), and for how `suggestions` is derived
 * from the real weekly nutrition deviation.
 */
export interface PlanGenerateDietResult {
  generated: boolean;
  week?: PlanWeek;
  unfilledSlots?: PlanSlotRef[];
  suggestions?: string[];
  message?: string;
}

/** One cross-recipe step in a day's optimized prep schedule (US-025). */
export interface PlanScheduleItem {
  recipeId: string;
  recipeTitle: string;
  stepId: string;
  stepText: string;
  timerSec?: number;
  startAtSec: number;
  endAtSec: number;
}

/** Response shape of POST /api/plan/:weekday/schedule (US-025). */
export interface PlanScheduleResult {
  weekday: Weekday;
  totalEstimatedSec: number;
  items: PlanScheduleItem[];
}

/** One overlapping equipment-usage window between two recipes (US-026) — see compatibility.service.ts. */
export interface CompatibilityConflict {
  stationLabel: string;
  windowStartSec: number;
  windowEndSec: number;
}

/** Response shape of GET /api/plan/compatibility (US-026). */
export interface CompatibilityResult {
  compatible: boolean;
  recipeATitle: string;
  recipeBTitle: string;
  conflicts: CompatibilityConflict[];
  /** Present only when `compatible` is false. */
  suggestion?: string;
}
