import { RecipeIngredient } from '../recipes/recipes.types';

/** US-022 (RF40-41) — a special-occasion menu: a fixed set of recipes scaled to a guest count. */
export interface OccasionPlan {
  id: string;
  ownerId: string;
  title: string;
  /** ISO date (e.g. "2026-12-24") — the event's calendar day, no time component. */
  eventDate: string;
  guestCount: number;
  recipeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OccasionCreateInput {
  title: string;
  eventDate: string;
  guestCount: number;
  recipeIds: string[];
}

export interface OccasionPatchInput {
  title?: string;
  eventDate?: string;
  guestCount?: number;
  recipeIds?: string[];
}

/** One recipe's ingredients scaled to the occasion's current guest count (never cached — see occasions.service.ts). */
export interface OccasionScaledRecipe {
  recipeId: string;
  title: string;
  scaledIngredients: RecipeIngredient[];
  warning?: string;
}

/** One bucket of the prep timeline: every recipe that should start `daysBefore` days ahead of the event. */
export interface OccasionPrepScheduleEntry {
  daysBefore: number;
  recipeIds: string[];
}

/** Response shape of every occasions endpoint that returns a single plan (create/detail/patch). */
export interface OccasionDetail {
  occasion: OccasionPlan;
  scaledRecipes: OccasionScaledRecipe[];
  prepSchedule: OccasionPrepScheduleEntry[];
}
