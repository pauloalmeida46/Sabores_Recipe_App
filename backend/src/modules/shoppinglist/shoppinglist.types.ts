/**
 * Shopping list module (US-057..US-061). See shoppinglist.service.ts's doc
 * comment for the core "live-computed list" algorithm and shoppinglist.
 * repository.ts for the store shapes below.
 */

/** A user-added item, independent of the weekly plan. */
export interface ManualShoppingItem {
  /** Always `manual:${uuid}` — see shoppinglist.service.ts's id-scheme doc comment. */
  id: string;
  ownerId: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  createdAt: string;
}

export interface ManualShoppingItemCreateInput {
  name: string;
  quantity: number;
  unit: string;
  category?: string;
}

/**
 * One logged "checked off" purchase (US-059's history/insights source).
 * Recorded when an item transitions unchecked -> checked (see
 * shoppinglist.service.ts#patchItem).
 */
export interface PurchaseHistoryEntry {
  id: string;
  ownerId: string;
  name: string;
  quantity: number;
  unit: string;
  purchasedAt: string;
}

/** One item as rendered in a category group — manual or plan-derived, shape is identical to the client. */
export interface ShoppingListItemView {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
}

export interface ShoppingListCategoryGroup {
  category: string;
  items: ShoppingListItemView[];
}

/** GET /api/shopping-list (US-057). */
export interface ShoppingListResult {
  weekLabel: string;
  categories: ShoppingListCategoryGroup[];
}

/** GET /api/shopping-list/insights (US-059). */
export interface FrequentPurchaseItem {
  name: string;
  unit: string;
  suggestedQuantity: number;
  timesPurchased: number;
}

export interface NeverUsedPurchaseItem {
  name: string;
  timesPurchased: number;
}

export interface ShoppingListInsights {
  frequentItems: FrequentPurchaseItem[];
  neverUsedItems: NeverUsedPurchaseItem[];
}

/** GET /api/shopping-list/seasonal (US-061) — same category-grouped shape as the core list, minus `checked`/`id` (informational, not actionable/persisted). */
export interface SeasonalShoppingListItem {
  name: string;
  quantity: number;
  unit: string;
}

export interface SeasonalShoppingListCategoryGroup {
  category: string;
  items: SeasonalShoppingListItem[];
}

export interface SeasonalShoppingListResult {
  month: string; // YYYY-MM
  /** True when there wasn't enough personal cook-history for this month-of-year and this falls back to globally-popular, season-matched recipes instead (AC3 — never silently pass this off as personalized). */
  basedOnGeneralData: boolean;
  message?: string;
  categories: SeasonalShoppingListCategoryGroup[];
}
