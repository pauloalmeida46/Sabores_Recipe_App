export type Weekday = 'SEG' | 'TER' | 'QUA' | 'QUI' | 'SEX' | 'SÁB' | 'DOM';
export type MealSlot = 'almoco' | 'jantar' | 'lanche';

export const WEEKDAYS: Weekday[] = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
export const MEAL_SLOTS: MealSlot[] = ['almoco', 'jantar', 'lanche'];

export interface PlanMeal {
  recipeId: string | null;
}

export interface PlanDay {
  weekday: Weekday;
  dateLabel: string;
  almoco: PlanMeal;
  jantar: PlanMeal;
  lanche: PlanMeal;
}

export interface PlanWeek {
  weekLabel: string;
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
