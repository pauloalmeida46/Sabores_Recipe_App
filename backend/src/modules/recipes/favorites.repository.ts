import { store } from '../../db/store';

/**
 * Minimal per-account "favorite recipes" plumbing (prerequisite for the
 * LATER US-023/US-056 group — see the Sprint 2 task notes for this group).
 * Deliberately thin: just an id set per owner, no extra metadata.
 */
export const favoritesRepository = {
  list(ownerId: string): string[] {
    return Array.from(store.favorites.get(ownerId) ?? []);
  },

  add(ownerId: string, recipeId: string): void {
    const set = store.favorites.get(ownerId) ?? new Set<string>();
    set.add(recipeId);
    store.favorites.set(ownerId, set);
    // US-064 — log this mutation so other devices' polling pick it up.
    store.logSyncChange(ownerId, 'favorite', recipeId);
  },

  remove(ownerId: string, recipeId: string): void {
    store.favorites.get(ownerId)?.delete(recipeId);
    store.logSyncChange(ownerId, 'favorite', recipeId);
  },

  isFavorite(ownerId: string, recipeId: string): boolean {
    return store.favorites.get(ownerId)?.has(recipeId) ?? false;
  },
};
