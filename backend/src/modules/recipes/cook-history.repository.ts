import { store } from '../../db/store';
import { CookHistoryEntry } from './recipes.types';

export interface CookHistoryCreateInput {
  ownerId: string;
  recipeId: string;
}

export interface CookHistoryPatchInput {
  note?: string;
  photoUrl?: string | null;
  hadLeftovers?: boolean;
}

/**
 * Completed-preparation history log (US-048, RF85-86). Kept in a sibling
 * file to recipes.repository.ts, same split as safety-acknowledgements.
 * repository.ts — a different concern (append-and-patch log) from recipe
 * CRUD, same architectural rule (only *.repository.ts imports store.ts).
 */
export const cookHistoryRepository = {
  create(input: CookHistoryCreateInput): CookHistoryEntry {
    const entry: CookHistoryEntry = {
      id: crypto.randomUUID(),
      ownerId: input.ownerId,
      recipeId: input.recipeId,
      completedAt: new Date().toISOString(),
    };
    store.cookHistoryEntries.set(entry.id, entry);
    return entry;
  },

  findById(id: string): CookHistoryEntry | undefined {
    return store.cookHistoryEntries.get(id);
  },

  /** Newest-first, this account's own entries only. */
  listByOwner(ownerId: string): CookHistoryEntry[] {
    return Array.from(store.cookHistoryEntries.values())
      .filter((e) => e.ownerId === ownerId)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  },

  /**
   * Recipe ids this account has a completed preparation of on/after
   * `sinceIso` — used by suggestions.service.ts's "don't re-recommend
   * recently prepared" exclusion (US-048).
   */
  recentRecipeIds(ownerId: string, sinceIso: string): Set<string> {
    const ids = new Set<string>();
    for (const entry of store.cookHistoryEntries.values()) {
      if (entry.ownerId === ownerId && entry.completedAt >= sinceIso) ids.add(entry.recipeId);
    }
    return ids;
  },

  /**
   * US-006 — entries from the last `withinDays` days marked `hadLeftovers`,
   * newest first (AC: "prioritize what sobrou mais recentemente").
   */
  recentLeftoverEntries(ownerId: string, withinDays: number): CookHistoryEntry[] {
    const sinceIso = new Date(Date.now() - withinDays * 24 * 60 * 60 * 1000).toISOString();
    return Array.from(store.cookHistoryEntries.values())
      .filter((e) => e.ownerId === ownerId && e.hadLeftovers && e.completedAt >= sinceIso)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  },

  update(id: string, patch: CookHistoryPatchInput): CookHistoryEntry | undefined {
    const existing = store.cookHistoryEntries.get(id);
    if (!existing) return undefined;
    const updated: CookHistoryEntry = {
      ...existing,
      ...('note' in patch ? { note: patch.note } : {}),
      ...('photoUrl' in patch ? { photoUrl: patch.photoUrl } : {}),
      ...('hadLeftovers' in patch ? { hadLeftovers: patch.hadLeftovers } : {}),
    };
    store.cookHistoryEntries.set(id, updated);
    return updated;
  },
};
