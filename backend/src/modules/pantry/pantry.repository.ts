import { store } from '../../db/store';
import { normalizeText } from '../../utils/normalize';
import { PantryItem, PantryItemCreateInput, PantryItemUpdateInput } from './pantry.types';

export const pantryRepository = {
  list(ownerId: string): PantryItem[] {
    return Array.from(store.pantryItems.values())
      .filter((item) => item.ownerId === ownerId)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  },

  findById(id: string): PantryItem | undefined {
    return store.pantryItems.get(id);
  },

  findByNormalizedNameAndUnit(ownerId: string, name: string, unit: string): PantryItem | undefined {
    const n = normalizeText(name);
    const u = normalizeText(unit);
    return Array.from(store.pantryItems.values()).find(
      (item) => item.ownerId === ownerId && normalizeText(item.name) === n && normalizeText(item.unit) === u
    );
  },

  create(ownerId: string, input: PantryItemCreateInput): PantryItem {
    const now = new Date().toISOString();
    const item: PantryItem = {
      id: crypto.randomUUID(),
      ownerId,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      category: input.category,
      expiresAt: input.expiresAt ?? null,
      urgent: false,
      createdAt: now,
      updatedAt: now,
    };
    store.pantryItems.set(item.id, item);
    // US-064 — log this mutation so other devices' polling pick it up (see
    // modules/sync/sync.service.ts).
    store.logSyncChange(ownerId, 'pantry', item.id);
    return item;
  },

  incrementQuantity(id: string, delta: number): PantryItem {
    const item = store.pantryItems.get(id);
    if (!item) throw new Error(`Pantry item ${id} not found`);
    item.quantity += delta;
    item.updatedAt = new Date().toISOString();
    store.logSyncChange(item.ownerId, 'pantry', item.id);
    return item;
  },

  update(id: string, patch: PantryItemUpdateInput): PantryItem | undefined {
    const item = store.pantryItems.get(id);
    if (!item) return undefined;
    Object.assign(item, patch, { updatedAt: new Date().toISOString() });
    store.logSyncChange(item.ownerId, 'pantry', item.id);
    return item;
  },

  remove(id: string): boolean {
    const item = store.pantryItems.get(id);
    const deleted = store.pantryItems.delete(id);
    if (deleted && item) store.logSyncChange(item.ownerId, 'pantry', id);
    return deleted;
  },

  // --- Expiry alert dedup log (US-003 "no duplicate alert same day") -----

  /** Ids already surfaced as an alert today (`dateKey` = `YYYY-MM-DD`) for this owner. */
  getLoggedAlertIds(ownerId: string, dateKey: string): Set<string> {
    return store.pantryAlertLog.get(`${ownerId}::${dateKey}`) ?? new Set<string>();
  },

  /** Adds the given item ids to today's logged-alert set for this owner (creating it if absent). */
  logAlertIds(ownerId: string, dateKey: string, itemIds: string[]): void {
    const key = `${ownerId}::${dateKey}`;
    const existing = store.pantryAlertLog.get(key) ?? new Set<string>();
    for (const id of itemIds) existing.add(id);
    store.pantryAlertLog.set(key, existing);
  },
};
