import { apiDelete, apiGet, apiPatch, apiPost } from './client';

/**
 * Local mirror of the backend's `PantryItem` shape (see
 * app/backend/src/modules/pantry/pantry.types.ts). All pantry routes require
 * auth and are scoped to the authenticated account.
 */
export interface PantryItem {
  id: string;
  ownerId: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  expiresAt: string | null;
  urgent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PantrySummary {
  total: number;
  expiringSoon: number;
  preparedThisMonth: number;
  byCategory: Record<string, number>;
}

export interface PantryItemCreateInput {
  name: string;
  quantity: number;
  unit: string;
  category: string;
  expiresAt?: string | null;
}

export interface PantryItemUpdateInput {
  name?: string;
  quantity?: number;
  unit?: string;
  category?: string;
  expiresAt?: string | null;
  urgent?: boolean;
}

/**
 * Sprint 2 insights — mirrors
 * app/backend/src/modules/pantry/pantry.types.ts (ExpiryAlertItem,
 * ExpiryAlertsResult, RestockSuggestion, WasteAnalysis) and
 * pantry.controller.ts's `reason` query param on DELETE.
 */
export type PantryEventType = 'consumido' | 'descartado';

export interface ExpiryAlertItem {
  item: PantryItem;
  daysUntilExpiry: number;
  expired: boolean;
  alreadyLogged: boolean;
  suggestedRecipeIds: string[];
}

export interface ExpiryAlertsResult {
  leadDays: number;
  alerts: ExpiryAlertItem[];
}

export interface RestockSuggestion {
  itemName: string;
  category: string;
  averageIntervalDays: number;
  lastConsumedAt: string;
  nextSuggestedAt: string;
  confidence: 'Alta' | 'Média' | 'Baixa';
}

export interface WasteAnalysis {
  month: string;
  totalDiscardedItems: number;
  totalDiscardedQuantity: number;
  byCategory: Record<string, number>;
  estimatedWastedValue: number;
  tips: string[];
  empty: boolean;
}

export function getPantryItems(): Promise<{ items: PantryItem[] }> {
  return apiGet<{ items: PantryItem[] }>('/pantry');
}

export function getPantrySummary(): Promise<PantrySummary> {
  return apiGet<PantrySummary>('/pantry/summary');
}

export function createPantryItem(input: PantryItemCreateInput): Promise<PantryItem> {
  return apiPost<PantryItem>('/pantry', input);
}

export function updatePantryItem(id: string, input: PantryItemUpdateInput): Promise<PantryItem> {
  return apiPatch<PantryItem>(`/pantry/${id}`, input);
}

export function deletePantryItem(id: string, reason: PantryEventType = 'consumido'): Promise<void> {
  return apiDelete<void>(`/pantry/${id}?reason=${reason}`);
}

export function getExpiryAlerts(newOnly = false): Promise<ExpiryAlertsResult> {
  return apiGet<ExpiryAlertsResult>(`/pantry/insights/expiry-alerts${newOnly ? '?newOnly=true' : ''}`);
}

export function ackExpiryAlerts(itemIds: string[]): Promise<void> {
  return apiPost<void>('/pantry/insights/expiry-alerts/ack', { itemIds });
}

export function getRestockSuggestions(): Promise<{ suggestions: RestockSuggestion[] }> {
  return apiGet<{ suggestions: RestockSuggestion[] }>('/pantry/insights/restock-suggestions');
}

export function getWasteAnalysis(month?: string): Promise<WasteAnalysis> {
  return apiGet<WasteAnalysis>(`/pantry/insights/waste-analysis${month ? `?month=${month}` : ''}`);
}
