import { apiDelete, apiGet, apiPatch, apiPost } from './client';
import type { RecipeIngredient } from './recipes';

/**
 * US-022 — special-occasion menu planning. Local mirrors of
 * app/backend/src/modules/occasions/occasions.types.ts.
 */
export interface OccasionPlan {
  id: string;
  ownerId: string;
  title: string;
  /** ISO date (e.g. "2026-12-24") — no time component. */
  eventDate: string;
  guestCount: number;
  recipeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OccasionScaledRecipe {
  recipeId: string;
  title: string;
  scaledIngredients: RecipeIngredient[];
  warning?: string;
}

export interface OccasionPrepScheduleEntry {
  daysBefore: number;
  recipeIds: string[];
}

/**
 * Returned by create/get/patch alike — `scaledRecipes`/`prepSchedule` are
 * ALWAYS recomputed fresh server-side from the current `guestCount` (see the
 * backend's occasions.service.ts), never cached, which is what makes
 * re-fetching after a guest-count change show fully recalculated data.
 */
export interface OccasionDetail {
  occasion: OccasionPlan;
  scaledRecipes: OccasionScaledRecipe[];
  prepSchedule: OccasionPrepScheduleEntry[];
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

export async function listOccasions(): Promise<OccasionPlan[]> {
  const result = await apiGet<{ occasions: OccasionPlan[] }>('/occasions');
  return result.occasions;
}

export function getOccasion(id: string): Promise<OccasionDetail> {
  return apiGet<OccasionDetail>(`/occasions/${id}`);
}

export function createOccasion(input: OccasionCreateInput): Promise<OccasionDetail> {
  return apiPost<OccasionDetail>('/occasions', input);
}

export function updateOccasion(id: string, input: OccasionPatchInput): Promise<OccasionDetail> {
  return apiPatch<OccasionDetail>(`/occasions/${id}`, input);
}

export function deleteOccasion(id: string): Promise<void> {
  return apiDelete<void>(`/occasions/${id}`);
}
