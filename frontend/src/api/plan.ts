import { apiGet, apiPost, apiPut } from './client';

/** Local mirror of app/backend/src/modules/plan/plan.types.ts. */
export type Weekday = 'SEG' | 'TER' | 'QUA' | 'QUI' | 'SEX' | 'SÁB' | 'DOM';
export type MealSlot = 'almoco' | 'jantar' | 'lanche';

export interface PlanMeal {
  recipeId: string | null;
}

export interface PlanDay {
  weekday: Weekday;
  almoco: PlanMeal;
  jantar: PlanMeal;
  lanche: PlanMeal;
}

/** A single, perpetual "current week" keyed only by weekday name — no dates/month (see backend plan.types.ts). */
export interface PlanWeek {
  days: PlanDay[];
}

/** A meal slot in the week — used to add a recipe to it (e.g. after creating one). */
export interface PlanSlot {
  weekday: Weekday;
  meal: MealSlot;
}

export function getPlanWeek(): Promise<PlanWeek> {
  return apiGet<PlanWeek>('/plan/week');
}

/** "Limpar planejamento da semana" — empties every slot for the account's current week. */
export function clearPlanWeek(): Promise<PlanWeek> {
  return apiPost<PlanWeek>('/plan/week/clear', { confirm: true });
}

/** Puts `recipeId` in the slot (or empties it with null); returns the updated day. */
export function setPlanMeal(weekday: Weekday, meal: MealSlot, recipeId: string | null): Promise<PlanDay> {
  return apiPut<PlanDay>(`/plan/week/${encodeURIComponent(weekday)}/${meal}`, { recipeId });
}

/** US-020 — auto-generated plan result: the new week, plus any slots that couldn't be filled. */
export interface PlanGenerateResult {
  week: PlanWeek;
  unfilledSlots: PlanSlot[];
  message?: string;
}

/**
 * Generates a fresh 7-day menu for the account, overwriting whatever was
 * planned before. See app/backend/src/modules/plan/plan-generate.service.ts
 * for the full heuristic (pantry viability, cuisine variety, macro balance).
 */
export function generatePlan(): Promise<PlanGenerateResult> {
  return apiPost<PlanGenerateResult>('/plan/generate');
}

/**
 * US-021 — swaps two slots' recipes (the tap-based "mover" flow; see
 * PlanScreen.tsx for why this isn't a real drag gesture). Works when either
 * side is already empty, which is how "move into an empty slot" is covered.
 * Returns the whole updated week.
 */
export function swapPlanMeals(from: PlanSlot, to: PlanSlot): Promise<PlanWeek> {
  return apiPost<PlanWeek>('/plan/swap', { from, to });
}

/**
 * US-023 — same idea as `generatePlan`, but built EXCLUSIVELY from the
 * account's favorite recipes and gated on a minimum favorites count. See
 * app/backend/src/modules/plan/plan-generate-diet.service.ts for the exact
 * minimum and the suggestion-generation heuristic. `week`/`unfilledSlots`
 * are only present when `generated` is true.
 */
export interface PlanGenerateDietResult {
  generated: boolean;
  week?: PlanWeek;
  unfilledSlots?: PlanSlot[];
  suggestions?: string[];
  message?: string;
}

export function generatePlanDiet(): Promise<PlanGenerateDietResult> {
  return apiPost<PlanGenerateDietResult>('/plan/generate-diet');
}

/**
 * US-025 — cross-recipe optimized prep schedule for one weekday. See
 * app/backend/src/modules/plan/plan-schedule.service.ts for the full
 * greedy-merge scheduling algorithm and why this is a POST with a body
 * (an evolving `completedStepIds` list) rather than a GET with query params.
 */
export interface PlanScheduleItem {
  recipeId: string;
  recipeTitle: string;
  stepId: string;
  stepText: string;
  timerSec?: number;
  startAtSec: number;
  endAtSec: number;
}

export interface PlanScheduleResult {
  weekday: Weekday;
  totalEstimatedSec: number;
  items: PlanScheduleItem[];
}

export function getDaySchedule(weekday: Weekday, completedStepIds: string[] = []): Promise<PlanScheduleResult> {
  return apiPost<PlanScheduleResult>(`/plan/${encodeURIComponent(weekday)}/schedule`, { completedStepIds });
}

/**
 * US-026 — equipment-conflict check between two recipes planned for the same
 * meal. See app/backend/src/modules/plan/compatibility.service.ts for the
 * solo-timeline simulation this is based on. `conflicts` is always empty
 * when `compatible` is true; `suggestion` is only present when it's false.
 */
export interface CompatibilityConflict {
  stationLabel: string;
  windowStartSec: number;
  windowEndSec: number;
}

export interface CompatibilityResult {
  compatible: boolean;
  recipeATitle: string;
  recipeBTitle: string;
  conflicts: CompatibilityConflict[];
  suggestion?: string;
}

export function checkCompatibility(recipeAId: string, recipeBId: string): Promise<CompatibilityResult> {
  const qs = new URLSearchParams({ recipeAId, recipeBId });
  return apiGet<CompatibilityResult>(`/plan/compatibility?${qs.toString()}`);
}
