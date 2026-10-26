import { store } from '../../db/store';
import { normalizeText } from '../../utils/normalize';
import {
  ManualShoppingItem,
  ManualShoppingItemCreateInput,
  PurchaseHistoryEntry,
} from './shoppinglist.types';

/** `${ownerId}::${itemId}` — shared key shape for the checked-state map, same convention as pantry.repository.ts's alert log. */
function checkedKey(ownerId: string, itemId: string): string {
  return `${ownerId}::${itemId}`;
}

/** `${ownerId}::${normalizeText(ingredientName)}` — shared key shape for custom prices. */
function customPriceKey(ownerId: string, ingredientName: string): string {
  return `${ownerId}::${normalizeText(ingredientName)}`;
}

export const shoppinglistRepository = {
  // --- Manual items --------------------------------------------------------

  listManualItems(ownerId: string): ManualShoppingItem[] {
    return Array.from(store.shoppingListManualItems.values()).filter((item) => item.ownerId === ownerId);
  },

  findManualItem(ownerId: string, id: string): ManualShoppingItem | undefined {
    const item = store.shoppingListManualItems.get(id);
    return item && item.ownerId === ownerId ? item : undefined;
  },

  createManualItem(ownerId: string, input: ManualShoppingItemCreateInput, category: string): ManualShoppingItem {
    const item: ManualShoppingItem = {
      id: `manual:${crypto.randomUUID()}`,
      ownerId,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      category,
      createdAt: new Date().toISOString(),
    };
    store.shoppingListManualItems.set(item.id, item);
    return item;
  },

  updateManualItemQuantity(id: string, quantity: number): ManualShoppingItem | undefined {
    const item = store.shoppingListManualItems.get(id);
    if (!item) return undefined;
    item.quantity = quantity;
    return item;
  },

  deleteManualItem(id: string): boolean {
    return store.shoppingListManualItems.delete(id);
  },

  // --- Checked state (both manual: and derived: ids) ------------------------

  getChecked(ownerId: string, itemId: string): boolean {
    return store.shoppingListCheckedState.get(checkedKey(ownerId, itemId)) ?? false;
  },

  setChecked(ownerId: string, itemId: string, checked: boolean): void {
    store.shoppingListCheckedState.set(checkedKey(ownerId, itemId), checked);
  },

  // --- Dismissed plan-derived items ------------------------------------------

  isDismissed(ownerId: string, normalizedName: string): boolean {
    return store.shoppingListDismissed.get(ownerId)?.has(normalizedName) ?? false;
  },

  dismiss(ownerId: string, normalizedName: string): void {
    const set = store.shoppingListDismissed.get(ownerId) ?? new Set<string>();
    set.add(normalizedName);
    store.shoppingListDismissed.set(ownerId, set);
  },

  // --- Purchase history (US-059) ---------------------------------------------

  listPurchaseHistory(ownerId: string): PurchaseHistoryEntry[] {
    return Array.from(store.shoppingListPurchaseHistory.values()).filter((e) => e.ownerId === ownerId);
  },

  logPurchase(input: { ownerId: string; name: string; quantity: number; unit: string }): PurchaseHistoryEntry {
    const entry: PurchaseHistoryEntry = {
      id: crypto.randomUUID(),
      ownerId: input.ownerId,
      name: input.name,
      quantity: input.quantity,
      unit: input.unit,
      purchasedAt: new Date().toISOString(),
    };
    store.shoppingListPurchaseHistory.set(entry.id, entry);
    return entry;
  },

  // --- Custom ingredient prices (US-060) --------------------------------------

  getCustomPrice(ownerId: string, ingredientName: string): number | undefined {
    return store.customIngredientPrices.get(customPriceKey(ownerId, ingredientName));
  },

  setCustomPrice(ownerId: string, ingredientName: string, price: number): void {
    store.customIngredientPrices.set(customPriceKey(ownerId, ingredientName), price);
  },

  clearCustomPrice(ownerId: string, ingredientName: string): void {
    store.customIngredientPrices.delete(customPriceKey(ownerId, ingredientName));
  },
};
