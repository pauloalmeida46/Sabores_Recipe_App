import { apiDelete, apiGet, apiPatch, apiPost } from './client';
import type { RecipeDetail } from './recipes';

/**
 * US-053 (RF93-94) — "Organizar receitas em coleções/pastas temáticas".
 * Local mirror of the backend's `Collection`/`CollectionShareLink` shapes
 * (see app/backend/src/modules/collections/collections.types.ts).
 */
export interface Collection {
  id: string;
  ownerId: string;
  name: string;
  recipeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export async function listCollections(): Promise<Collection[]> {
  const result = await apiGet<{ collections: Collection[] }>('/collections');
  return result.collections;
}

export function createCollection(name: string): Promise<Collection> {
  return apiPost<Collection>('/collections', { name });
}

export function renameCollection(id: string, name: string): Promise<Collection> {
  return apiPatch<Collection>(`/collections/${id}`, { name });
}

export function deleteCollection(id: string): Promise<void> {
  return apiDelete<void>(`/collections/${id}`);
}

/** Adds a recipe to this collection — a recipe may belong to any number of other collections already (no exclusivity). */
export function addRecipeToCollection(id: string, recipeId: string): Promise<Collection> {
  return apiPost<Collection>(`/collections/${id}/recipes`, { recipeId });
}

export function removeRecipeFromCollection(id: string, recipeId: string): Promise<Collection> {
  return apiDelete<Collection>(`/collections/${id}/recipes/${recipeId}`);
}

/** Generates a temporary share token (expires — see `SharedCollectionResult`'s `expired` case) for the whole collection. */
export function shareCollection(id: string): Promise<{ token: string; expiresAt: string }> {
  return apiPost<{ token: string; expiresAt: string }>(`/collections/${id}/share`);
}

export interface SharedCollectionResult {
  collection: { name: string };
  recipes: RecipeDetail[];
}

/** GET /api/collections/shared/:token — public, no auth. A thrown error's message distinguishes an expired link from an invalid/unknown one (see collections.service.ts). */
export function getSharedCollection(token: string): Promise<SharedCollectionResult> {
  return apiGet<SharedCollectionResult>(`/collections/shared/${encodeURIComponent(token)}`);
}
