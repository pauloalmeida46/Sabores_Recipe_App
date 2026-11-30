import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './client';

/**
 * Local mirror of the backend's shopping-list shapes (see
 * app/backend/src/modules/shoppinglist/shoppinglist.types.ts). All routes
 * require auth and are scoped to the authenticated account.
 */
export interface ShoppingListItem {
  /** `manual:${uuid}` or `derived:${normalizedName}` — see the backend service's id-scheme doc comment. */
  id: string;
  name: string;
  quantity: number;
  unit: string;
  checked: boolean;
}

export interface ShoppingListCategoryGroup {
  category: string;
  items: ShoppingListItem[];
}

export interface ShoppingListResult {
  categories: ShoppingListCategoryGroup[];
}

export interface ManualItemInput {
  name: string;
  quantity: number;
  unit: string;
  category?: string;
}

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
  month: string;
  basedOnGeneralData: boolean;
  message?: string;
  categories: SeasonalShoppingListCategoryGroup[];
}

export function getShoppingList(): Promise<ShoppingListResult> {
  return apiGet<ShoppingListResult>('/shopping-list');
}

export function addShoppingListItem(input: ManualItemInput): Promise<unknown> {
  return apiPost('/shopping-list/items', input);
}

export function addShoppingListItemsBulk(items: ManualItemInput[]): Promise<unknown> {
  return apiPost('/shopping-list/items/bulk', { items });
}

export function patchShoppingListItem(
  id: string,
  patch: { checked?: boolean; quantity?: number }
): Promise<ShoppingListItem> {
  return apiPatch<ShoppingListItem>(`/shopping-list/items/${encodeURIComponent(id)}`, patch);
}

export function deleteShoppingListItem(id: string): Promise<void> {
  return apiDelete<void>(`/shopping-list/items/${encodeURIComponent(id)}`);
}

/** "Limpar lista de compras" — removes every manual item and dismisses every plan-derived item. */
export function clearShoppingList(): Promise<void> {
  return apiDelete<void>('/shopping-list');
}

export function getShoppingListInsights(): Promise<ShoppingListInsights> {
  return apiGet<ShoppingListInsights>('/shopping-list/insights');
}

export function getSeasonalShoppingList(month?: string): Promise<SeasonalShoppingListResult> {
  return apiGet<SeasonalShoppingListResult>(`/shopping-list/seasonal${month ? `?month=${month}` : ''}`);
}

/** US-060 — sets (price > 0) or clears (price <= 0 / omitted) this account's custom price for an ingredient. */
export function setIngredientCustomPrice(ingredientName: string, price?: number): Promise<void> {
  return apiPut<void>(`/ingredients/${encodeURIComponent(ingredientName)}/custom-price`, { price });
}
