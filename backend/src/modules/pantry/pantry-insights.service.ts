/**
 * Pantry insights for Sprint 2: expiry alerts (US-003), restock suggestions
 * for non-perishables (US-004) and monthly waste analysis (US-005).
 */
import { pantryRepository } from './pantry.repository';
import { pantryEventsRepository } from './pantry-events.repository';
import { recipesRepository } from '../recipes/recipes.repository';
import { profileRepository } from '../profile/profile.repository';
import { normalizeText } from '../../utils/normalize';
import { MOCK_CATEGORY_PRICES, DEFAULT_CATEGORY_PRICE } from '../../utils/mockPrices';
import { ExpiryAlertsResult, PantryEvent, RestockSuggestion, WasteAnalysis } from './pantry.types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_SUGGESTED_RECIPES = 3;
/** US-004 AC: never guess a restock interval without at least 2 data points. */
const MIN_EVENTS_FOR_RESTOCK = 2;

/** Fixed curated list (kept simple per task scope, not conditioned on which categories are present). */
const WASTE_TIPS = [
  'Congele sobras e ingredientes perto do vencimento em porções individuais.',
  'Use talos, folhas e cascas de vegetais em caldos e refogados.',
  'Planeje as refeições da semana a partir do que já está na despensa.',
  'Guarde frutas e verduras maduras demais para vitaminas, molhos ou compotas.',
  'Congele pão e proteínas que não serão usados em 1-2 dias.',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Same word-boundary matching idea as recipes/suggestions.service.ts's
 * `namesMatch`, reimplemented locally as a lightweight helper (per the task
 * brief) so this module doesn't need to pull in the whole suggestions
 * service — this just needs "does this recipe use this expiring ingredient",
 * not full pantry-wide scoring.
 */
function ingredientMatchesItemName(ingredientName: string, itemNameNormalized: string): boolean {
  const ing = normalizeText(ingredientName);
  if (ing === itemNameNormalized) return true;
  const [shorter, longer] = itemNameNormalized.length <= ing.length
    ? [itemNameNormalized, ing]
    : [ing, itemNameNormalized];
  if (shorter.length < 4) return false;
  return new RegExp(`\\b${escapeRegex(shorter)}\\b`).test(longer);
}

function findRecipeIdsForItemName(itemName: string, ownerId: string): string[] {
  const norm = normalizeText(itemName);
  const matches: string[] = [];
  for (const recipe of recipesRepository.listByOwner(ownerId)) {
    if (recipe.ingredients.some((ingredient) => ingredientMatchesItemName(ingredient.name, norm))) {
      matches.push(recipe.id);
      if (matches.length >= MAX_SUGGESTED_RECIPES) break;
    }
  }
  return matches;
}

function isoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const pantryInsightsService = {
  /**
   * US-003: items expiring within the account's configured lead time
   * (`profile.preferences.expiryNoticeDays`). Already-expired items are
   * included too (flagged `expired: true`) rather than silently dropped —
   * the AC asks to notify "within the lead time", which we read as "at most
   * leadDays away, including already overdue", not "only strictly future".
   * `newOnly=true` additionally excludes items already logged today for this
   * owner (the "no duplicate alert same day" AC).
   */
  getExpiryAlerts(ownerId: string, newOnly: boolean): ExpiryAlertsResult {
    const profile = profileRepository.ensure(ownerId);
    const leadDays = profile.preferences.expiryNoticeDays;
    const items = pantryRepository.list(ownerId).filter((item) => item.expiresAt);
    const today = new Date();
    const dateKey = isoDateOnly(today);
    const logged = pantryRepository.getLoggedAlertIds(ownerId, dateKey);

    const alerts = items
      .map((item) => {
        const diffMs = new Date(item.expiresAt as string).getTime() - today.getTime();
        const daysUntilExpiry = Math.ceil(diffMs / MS_PER_DAY);
        return { item, daysUntilExpiry };
      })
      .filter(({ daysUntilExpiry }) => daysUntilExpiry <= leadDays)
      .filter(({ item }) => !newOnly || !logged.has(item.id))
      .map(({ item, daysUntilExpiry }) => ({
        item,
        daysUntilExpiry,
        expired: daysUntilExpiry < 0,
        alreadyLogged: logged.has(item.id),
        suggestedRecipeIds: findRecipeIdsForItemName(item.name, ownerId),
      }))
      .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

    return { leadDays, alerts };
  },

  /** Marks the given pantry item ids as "already surfaced today" for this owner. */
  ackExpiryAlerts(ownerId: string, itemIds: string[]): void {
    pantryRepository.logAlertIds(ownerId, isoDateOnly(new Date()), itemIds);
  },

  /**
   * US-004: ideal restock interval per non-perishable item (`expiresAt ===
   * null`), derived from the average gap between consecutive "consumido"
   * events for that item name. Items with fewer than
   * MIN_EVENTS_FOR_RESTOCK events are excluded entirely — the explicit "no"
   * AC: never guess a periodicity from too little history.
   */
  getRestockSuggestions(ownerId: string): RestockSuggestion[] {
    const nonPerishableNames = new Set(
      pantryRepository
        .list(ownerId)
        .filter((item) => item.expiresAt === null)
        .map((item) => normalizeText(item.name))
    );

    const byName = new Map<string, PantryEvent[]>();
    for (const event of pantryEventsRepository.listByOwner(ownerId)) {
      if (event.type !== 'consumido') continue;
      const key = normalizeText(event.itemName);
      if (!nonPerishableNames.has(key)) continue;
      const list = byName.get(key) ?? [];
      list.push(event);
      byName.set(key, list);
    }

    const suggestions: RestockSuggestion[] = [];
    for (const events of byName.values()) {
      if (events.length < MIN_EVENTS_FOR_RESTOCK) continue;
      const sorted = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const intervals: number[] = [];
      for (let i = 1; i < sorted.length; i++) {
        const days =
          (new Date(sorted[i].createdAt).getTime() - new Date(sorted[i - 1].createdAt).getTime()) / MS_PER_DAY;
        intervals.push(days);
      }
      const averageIntervalDays = intervals.reduce((sum, v) => sum + v, 0) / intervals.length;

      // Confidence heuristic (kept simple on purpose): combines sample size
      // with how tightly the intervals cluster around their average
      // (coefficient of variation) — more points + less spread = more
      // confident this is really a regular restock pattern.
      const variance = intervals.reduce((sum, v) => sum + (v - averageIntervalDays) ** 2, 0) / intervals.length;
      const relativeSpread = averageIntervalDays > 0 ? Math.sqrt(variance) / averageIntervalDays : 1;
      let confidence: RestockSuggestion['confidence'];
      if (sorted.length >= 3 && relativeSpread < 0.2) confidence = 'Alta';
      else if (relativeSpread < 0.5) confidence = 'Média';
      else confidence = 'Baixa';

      const last = sorted[sorted.length - 1];
      const nextSuggestedAt = new Date(
        new Date(last.createdAt).getTime() + averageIntervalDays * MS_PER_DAY
      ).toISOString();

      suggestions.push({
        itemName: last.itemName,
        category: last.category,
        averageIntervalDays: Math.round(averageIntervalDays * 10) / 10,
        lastConsumedAt: last.createdAt,
        nextSuggestedAt,
        confidence,
      });
    }

    return suggestions.sort((a, b) => a.nextSuggestedAt.localeCompare(b.nextSuggestedAt));
  },

  /**
   * US-005: aggregates "descartado" events for a calendar month (`YYYY-MM`).
   * `estimatedWastedValue` uses the flat MOCK_CATEGORY_PRICES mock table
   * (see utils/mockPrices.ts) — not a real price feed. Returns `empty: true`
   * with zeroed fields when there's no discard history that month, so the UI
   * renders a dedicated empty state instead of a misleadingly "real" zero.
   */
  getWasteAnalysis(ownerId: string, month: string): WasteAnalysis {
    const events = pantryEventsRepository
      .listByOwner(ownerId)
      .filter((event) => event.type === 'descartado' && event.createdAt.slice(0, 7) === month);

    if (events.length === 0) {
      return {
        month,
        totalDiscardedItems: 0,
        totalDiscardedQuantity: 0,
        byCategory: {},
        estimatedWastedValue: 0,
        tips: WASTE_TIPS,
        empty: true,
      };
    }

    const byCategory: Record<string, number> = {};
    let totalDiscardedQuantity = 0;
    let estimatedWastedValue = 0;
    for (const event of events) {
      byCategory[event.category] = (byCategory[event.category] ?? 0) + 1;
      totalDiscardedQuantity += event.quantity;
      estimatedWastedValue += MOCK_CATEGORY_PRICES[event.category] ?? DEFAULT_CATEGORY_PRICE;
    }

    return {
      month,
      totalDiscardedItems: events.length,
      totalDiscardedQuantity: Math.round(totalDiscardedQuantity * 100) / 100,
      byCategory,
      estimatedWastedValue: Math.round(estimatedWastedValue * 100) / 100,
      tips: WASTE_TIPS,
      empty: false,
    };
  },
};
