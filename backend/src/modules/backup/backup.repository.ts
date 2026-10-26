import { store } from '../../db/store';
import { latestBackupDate, listBackupDates, readBackup, RecipeBackupDump } from '../../db/backup';
import { OwnerBackupData } from './backup.types';

export const backupRepository = {
  listAvailableDates(): string[] {
    return listBackupDates();
  },

  latestDate(): string | undefined {
    return latestBackupDate();
  },

  readDump(dateKey: string): RecipeBackupDump | undefined {
    return readBackup(dateKey);
  },

  /**
   * US-065 — full-catalog restore (REPLACE semantics, not merge): recipes
   * aren't partitioned per account in storage (they're a shared/browsable
   * catalog, see recipes.types.ts), so "restore from backup" means reverting
   * the whole catalog's three recipe-related Maps to a known-good snapshot —
   * the natural, expected meaning of "restaurar a partir do último backup".
   * Only these three Maps are touched, nothing else in the store.
   */
  restoreFromDump(dump: RecipeBackupDump): { recipes: number; recipeDrafts: number; recipeVariants: number } {
    store.recipes = new Map(dump.recipes);
    store.recipeDrafts = new Map(dump.recipeDrafts);
    store.recipeVariants = new Map(dump.recipeVariants);
    store.persistNow();
    return {
      recipes: dump.recipes.length,
      recipeDrafts: dump.recipeDrafts.length,
      recipeVariants: dump.recipeVariants.length,
    };
  },

  /** US-066 — this account's OWN data only (recipes it created, never the whole shared catalog). */
  gatherOwnerData(ownerId: string): OwnerBackupData {
    return {
      recipes: Array.from(store.recipes.values()).filter((r) => r.createdByUserId === ownerId),
      pantryItems: Array.from(store.pantryItems.values()).filter((p) => p.ownerId === ownerId),
      cookHistoryEntries: Array.from(store.cookHistoryEntries.values()).filter((e) => e.ownerId === ownerId),
      recipeNotes: Array.from(store.recipeNotes.values()).filter((n) => n.ownerId === ownerId),
    };
  },

  /**
   * US-066 — merge, upserting by id; NEVER deletes anything the import
   * doesn't mention. Chosen over "replace" because this reads as a personal
   * "restore my stuff from a backup file" action: silently deleting records
   * added after the export was taken (just because this particular file
   * doesn't include them) would be a surprising, destructive side effect for
   * what's framed as an additive restore. Every restored record is
   * re-stamped with the REQUESTING account's own `ownerId`/`createdByUserId`
   * — even if the file were hand-edited, it can never be used to inject data
   * under someone else's account id.
   */
  mergeOwnerData(ownerId: string, data: OwnerBackupData): OwnerBackupData {
    for (const recipe of data.recipes ?? []) {
      store.recipes.set(recipe.id, { ...recipe, createdByUserId: ownerId });
    }
    for (const item of data.pantryItems ?? []) {
      store.pantryItems.set(item.id, { ...item, ownerId });
      store.logSyncChange(ownerId, 'pantry', item.id);
    }
    for (const entry of data.cookHistoryEntries ?? []) {
      store.cookHistoryEntries.set(entry.id, { ...entry, ownerId });
    }
    for (const note of data.recipeNotes ?? []) {
      store.recipeNotes.set(note.id, { ...note, ownerId });
    }
    store.persistNow();
    return data;
  },
};
