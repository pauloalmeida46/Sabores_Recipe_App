export interface PantryItem {
  id: string;
  ownerId: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  expiresAt: string | null; // ISO date, nullable
  urgent: boolean;
  createdAt: string;
  updatedAt: string;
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
 * US-064 (RF112) — same fields as `PantryItemUpdateInput`, plus an optional
 * optimistic-concurrency check ("latest-timestamp-wins" conflict
 * resolution). When `expectedUpdatedAt` is provided, it must match the
 * item's CURRENT `updatedAt` or the write is rejected (409) with the item's
 * current (newer) state instead of silently overwriting a concurrent edit
 * made from another device. Omitting it — every caller before this feature
 * existed — behaves exactly as before: fully backward compatible.
 */
export interface PantryPatchInput extends PantryItemUpdateInput {
  expectedUpdatedAt?: string;
}

export interface PantrySummary {
  total: number;
  expiringSoon: number;
  preparedThisMonth: number;
  byCategory: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Sprint 2 — consumption/discard history (US-004, US-005) and expiry alerts
// (US-003). See pantry-insights.service.ts for the logic built on top of
// these shapes.
// ---------------------------------------------------------------------------

export type PantryEventType = 'consumido' | 'descartado';

/** One consumption/discard record, logged when an item leaves the pantry (see DELETE /api/pantry/:id). */
export interface PantryEvent {
  id: string;
  ownerId: string;
  itemId: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  type: PantryEventType;
  createdAt: string; // ISO date-time
}

/** One pantry item flagged by the expiry-alerts endpoint, with its recipe suggestions attached. */
export interface ExpiryAlertItem {
  item: PantryItem;
  /** Negative when the item is already past its `expiresAt`. */
  daysUntilExpiry: number;
  expired: boolean;
  /** Whether this item was already surfaced today (see `?newOnly=true`). */
  alreadyLogged: boolean;
  suggestedRecipeIds: string[];
}

export interface ExpiryAlertsResult {
  /** The account's `preferences.expiryNoticeDays` used to compute this list. */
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
  month: string; // YYYY-MM
  totalDiscardedItems: number;
  /** Naive sum of `quantity` across discard events, ignoring unit differences — a rough mock indicator, not a precise total. */
  totalDiscardedQuantity: number;
  byCategory: Record<string, number>;
  /** Mock estimate — see utils/mockPrices.ts. */
  estimatedWastedValue: number;
  tips: string[];
  /** True when there were no discard events that month — the UI should render an empty state, not zeros. */
  empty: boolean;
}
