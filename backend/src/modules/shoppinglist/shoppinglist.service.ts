/**
 * US-057..US-061 — live-computed shopping list, purchase-history insights,
 * and the seasonal monthly list.
 *
 * ============================================================================
 * US-057 core algorithm (the live shopping list)
 * ============================================================================
 * 1. Read the account's CURRENT plan week (planRepository.getWeek) and
 *    collect every assigned recipe's ingredients.
 * 2. Aggregate same-normalized-name quantities across the week. Two
 *    occurrences of the same ingredient merge into one line when their units
 *    are compatible (via conversionsService.convert, e.g. "g" + "kg", or
 *    weight<->volume when a density is known) — when they're NOT reconcilable
 *    (unknown unit, or a weight<->volume conversion with no known density),
 *    they're kept as SEPARATE line items for that name rather than crashing
 *    or silently dropping data (documented pragmatic simplification — see
 *    `aggregateIngredientLines`).
 * 3. Subtract whatever's already in the pantry (matched by normalized name,
 *    unit-converted the same way). An ingredient fully covered by pantry
 *    stock is omitted entirely — never shown at a zero/negative quantity.
 * 4. Exclude anything the owner dismissed (`shoppingListDismissed`).
 * 5. Merge in the owner's manual items, attach `checked` state, group by
 *    category (derived via the shared ingredientCategorizer).
 * This is computed FRESH on every GET — nothing here is cached/memoized —
 * so a plan edit is reflected on the very next read (also what makes US-021's
 * "recalcula automaticamente" AC true).
 *
 * ============================================================================
 * Item id scheme (dispatch key for PATCH/DELETE)
 * ============================================================================
 * - Manual item: `manual:${uuid}` (the uuid assigned at creation).
 * - Plan-derived item: `derived:${normalizeText(ingredientName)}` — or, in
 *   the rare case where the same ingredient name produced more than one
 *   UNRECONCILABLE unit group (see step 2 above), `derived:${name}::${index}`
 *   so each group still gets a distinct, stable-within-a-request id.
 *   Dismissing (DELETE) always recovers the plain normalized name (strips
 *   any `::index` suffix) and dismisses by NAME, so removing one unit-group
 *   of an ingredient removes all of them — simpler than tracking per-group
 *   dismissals, and the multi-group case is already an edge case.
 */
import { AppError } from '../../utils/AppError';
import { normalizeText } from '../../utils/normalize';
import { categorizeIngredient } from '../../utils/ingredientCategorizer';
import { conversionsService } from '../conversions/conversions.service';
import { planRepository } from '../plan/plan.repository';
import { pantryRepository } from '../pantry/pantry.repository';
import { recipesRepository } from '../recipes/recipes.repository';
import { cookHistoryRepository } from '../recipes/cook-history.repository';
import { RecipeIngredient } from '../recipes/recipes.types';
import { PantryItem } from '../pantry/pantry.types';
import { shoppinglistRepository } from './shoppinglist.repository';
import {
  FrequentPurchaseItem,
  ManualShoppingItemCreateInput,
  NeverUsedPurchaseItem,
  SeasonalShoppingListResult,
  ShoppingListInsights,
  ShoppingListItemView,
  ShoppingListResult,
} from './shoppinglist.types';

/** US-059 — an ingredient purchased at least this many times is "high-usage". */
const HIGH_USAGE_MIN_PURCHASES = 4;
/** US-059 — suggest buying ~20% above the historical average purchase quantity. */
const FREQUENT_ITEM_MULTIPLIER = 1.2;
/** US-059 — fewer than 2 purchases of a name is one-off noise, not a pattern worth flagging as "never used". */
const NEVER_USED_MIN_PURCHASES = 2;
/** US-061 — minimum personal cook-history entries for this month-of-year before trusting it over the general-data fallback. */
const SEASONAL_MIN_PERSONAL_ENTRIES = 2;
/** US-061 — how many distinct recipes feed the seasonal list, personal or general. */
const SEASONAL_RECIPE_CUTOFF = 5;

const CATEGORY_ORDER = ['Hortaliças', 'Proteínas', 'Grãos & Massas', 'Laticínios', 'Frutas', 'Temperos & Outros'];

interface AggregatedLine {
  name: string;
  quantity: number;
  unit: string;
}

/**
 * Flattens ingredient lists (one per planned recipe) into aggregated lines,
 * merging same-normalized-name quantities whenever their units are
 * reconcilable (see module doc comment, step 2). `conversionsService.convert`
 * throws AppError for an unrecognized unit; that, and its `ok:false` result
 * for an unresolvable weight<->volume density, both mean "don't merge this
 * pair" here, not "crash" — this is exactly the swallow-and-fall-back the
 * task spec calls for.
 */
function aggregateIngredientLines(ingredientLists: RecipeIngredient[][]): AggregatedLine[] {
  const byName = new Map<string, AggregatedLine[]>();
  for (const ingredients of ingredientLists) {
    for (const ingredient of ingredients) {
      const key = normalizeText(ingredient.name);
      const buckets = byName.get(key) ?? [];
      let merged = false;
      for (const bucket of buckets) {
        try {
          const converted = conversionsService.convert({
            value: ingredient.quantity,
            fromUnit: ingredient.unit,
            toUnit: bucket.unit,
            ingredient: ingredient.name,
          });
          if (converted.ok) {
            bucket.quantity += converted.value;
            merged = true;
            break;
          }
        } catch {
          // Unit not recognized at all — try the next bucket / fall through to a new one.
        }
      }
      if (!merged) {
        buckets.push({ name: ingredient.name, quantity: ingredient.quantity, unit: ingredient.unit });
      }
      byName.set(key, buckets);
    }
  }
  return Array.from(byName.values()).flat();
}

/**
 * Subtracts matching pantry stock from each aggregated line (US-057 AC1).
 * A pantry item whose unit can't be reconciled with a line's unit is simply
 * skipped for that line (documented fallback — no crash, no incorrect
 * subtraction). Lines fully covered (remaining <= ~0) are dropped entirely.
 */
function subtractPantryStock(lines: AggregatedLine[], pantryItems: PantryItem[]): AggregatedLine[] {
  const pantryByName = new Map<string, PantryItem[]>();
  for (const item of pantryItems) {
    const key = normalizeText(item.name);
    const list = pantryByName.get(key) ?? [];
    list.push(item);
    pantryByName.set(key, list);
  }

  const result: AggregatedLine[] = [];
  for (const line of lines) {
    const matches = pantryByName.get(normalizeText(line.name)) ?? [];
    let remaining = line.quantity;
    for (const pantryItem of matches) {
      try {
        const converted = conversionsService.convert({
          value: pantryItem.quantity,
          fromUnit: pantryItem.unit,
          toUnit: line.unit,
          ingredient: line.name,
        });
        if (converted.ok) remaining -= converted.value;
      } catch {
        // Pantry unit not reconcilable with this line's unit — leave it unsubtracted.
      }
    }
    if (remaining > 1e-9) {
      result.push({ ...line, quantity: Math.round(remaining * 100) / 100 });
    }
  }
  return result;
}

interface DerivedLine extends AggregatedLine {
  id: string;
}

/** Assigns the `derived:...` id scheme described in the module doc comment. */
function withDerivedIds(lines: AggregatedLine[]): DerivedLine[] {
  const byName = new Map<string, AggregatedLine[]>();
  for (const line of lines) {
    const key = normalizeText(line.name);
    const list = byName.get(key) ?? [];
    list.push(line);
    byName.set(key, list);
  }
  const result: DerivedLine[] = [];
  for (const [key, group] of byName) {
    group.forEach((line, index) => {
      result.push({ ...line, id: group.length > 1 ? `derived:${key}::${index}` : `derived:${key}` });
    });
  }
  return result;
}

function recoverDismissKey(derivedId: string): string {
  return derivedId.slice('derived:'.length).split('::')[0];
}

export const shoppinglistService = {
  /** Shared by GET / and the PATCH/DELETE lookups below — see module doc comment. Never cached (US-057 AC3). */
  computeDerivedLines(ownerId: string): DerivedLine[] {
    const { days } = planRepository.getWeek(ownerId);
    const recipeIds = days.flatMap((day) =>
      [day.almoco.recipeId, day.jantar.recipeId, day.lanche.recipeId].filter((id): id is string => !!id)
    );
    const ingredientLists = recipeIds
      .map((id) => recipesRepository.findById(id)?.ingredients)
      .filter((ings): ings is RecipeIngredient[] => !!ings);

    const aggregated = aggregateIngredientLines(ingredientLists);
    const afterPantry = subtractPantryStock(aggregated, pantryRepository.list(ownerId));
    const withIds = withDerivedIds(afterPantry);
    return withIds.filter((line) => !shoppinglistRepository.isDismissed(ownerId, normalizeText(line.name)));
  },

  getShoppingList(ownerId: string): ShoppingListResult {
    const derived = this.computeDerivedLines(ownerId);
    const manual = shoppinglistRepository.listManualItems(ownerId);

    const grouped = new Map<string, ShoppingListItemView[]>();
    const pushItem = (category: string, item: ShoppingListItemView) => {
      const list = grouped.get(category) ?? [];
      list.push(item);
      grouped.set(category, list);
    };

    for (const line of derived) {
      pushItem(categorizeIngredient(line.name), {
        id: line.id,
        name: line.name,
        quantity: line.quantity,
        unit: line.unit,
        checked: shoppinglistRepository.getChecked(ownerId, line.id),
      });
    }
    for (const item of manual) {
      pushItem(item.category, {
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        checked: shoppinglistRepository.getChecked(ownerId, item.id),
      });
    }

    const categories = Array.from(grouped.entries())
      .sort(([a], [b]) => {
        const ai = CATEGORY_ORDER.indexOf(a);
        const bi = CATEGORY_ORDER.indexOf(b);
        return (ai === -1 ? CATEGORY_ORDER.length : ai) - (bi === -1 ? CATEGORY_ORDER.length : bi);
      })
      .map(([category, items]) => ({ category, items }));

    return { categories };
  },

  addManualItem(ownerId: string, input: ManualShoppingItemCreateInput) {
    const category = input.category?.trim() || categorizeIngredient(input.name);
    return shoppinglistRepository.createManualItem(ownerId, input, category);
  },

  addManualItemsBulk(ownerId: string, items: ManualShoppingItemCreateInput[]) {
    return items.map((item) => this.addManualItem(ownerId, item));
  },

  /** PATCH /items/:id — toggles `checked` and/or updates a manual item's quantity; logs a purchase on unchecked -> checked (US-059). */
  patchItem(ownerId: string, id: string, patch: { checked?: boolean; quantity?: number }): ShoppingListItemView {
    if (id.startsWith('manual:')) {
      const item = shoppinglistRepository.findManualItem(ownerId, id);
      if (!item) throw AppError.notFound(`Item ${id} não encontrado.`);

      if (patch.quantity !== undefined) {
        if (patch.quantity <= 0) throw AppError.badRequest('Quantidade deve ser maior que zero.');
        shoppinglistRepository.updateManualItemQuantity(id, patch.quantity);
      }
      if (patch.checked !== undefined) {
        this.applyCheckedTransition(ownerId, id, patch.checked, {
          name: item.name,
          quantity: patch.quantity ?? item.quantity,
          unit: item.unit,
        });
      }
      const updated = shoppinglistRepository.findManualItem(ownerId, id)!;
      return {
        id: updated.id,
        name: updated.name,
        quantity: updated.quantity,
        unit: updated.unit,
        checked: shoppinglistRepository.getChecked(ownerId, id),
      };
    }

    if (id.startsWith('derived:')) {
      // Editing a plan-derived quantity doesn't make sense — it's recomputed
      // from the plan/pantry on every read, so there's nothing stable to
      // persist a manual override onto (documented choice — see module spec).
      if (patch.quantity !== undefined) {
        throw AppError.badRequest('Não é possível alterar a quantidade de um item derivado do plano.');
      }
      const current = this.computeDerivedLines(ownerId).find((line) => line.id === id);
      if (patch.checked !== undefined) {
        // The item may no longer be computed (plan changed, pantry now
        // covers it, etc.) — still record the checked flag, just without a
        // purchase-history entry when we can't know its current quantity.
        this.applyCheckedTransition(
          ownerId,
          id,
          patch.checked,
          current ? { name: current.name, quantity: current.quantity, unit: current.unit } : null
        );
      }
      return {
        id,
        name: current?.name ?? '',
        quantity: current?.quantity ?? 0,
        unit: current?.unit ?? '',
        checked: shoppinglistRepository.getChecked(ownerId, id),
      };
    }

    throw AppError.badRequest(`Id de item inválido: "${id}".`);
  },

  /** Shared checked-toggle + US-059 purchase-logging-on-check logic for both manual and derived items. */
  applyCheckedTransition(
    ownerId: string,
    id: string,
    checked: boolean,
    itemForLog: { name: string; quantity: number; unit: string } | null
  ): void {
    const wasChecked = shoppinglistRepository.getChecked(ownerId, id);
    shoppinglistRepository.setChecked(ownerId, id, checked);
    if (!wasChecked && checked && itemForLog) {
      shoppinglistRepository.logPurchase({ ownerId, ...itemForLog });
    }
  },

  deleteItem(ownerId: string, id: string): void {
    if (id.startsWith('manual:')) {
      const item = shoppinglistRepository.findManualItem(ownerId, id);
      if (!item) throw AppError.notFound(`Item ${id} não encontrado.`);
      shoppinglistRepository.deleteManualItem(id);
      return;
    }
    if (id.startsWith('derived:')) {
      shoppinglistRepository.dismiss(ownerId, recoverDismissKey(id));
      return;
    }
    throw AppError.badRequest(`Id de item inválido: "${id}".`);
  },

  /** "Limpar lista de compras" — removes every manual item and dismisses every
   * currently-derived line (same mechanism as deleting them one by one above),
   * so the list comes back empty on the next GET instead of being recomputed
   * right back from the plan/pantry. */
  clearAll(ownerId: string): void {
    for (const item of shoppinglistRepository.listManualItems(ownerId)) {
      shoppinglistRepository.deleteManualItem(item.id);
    }
    for (const line of this.computeDerivedLines(ownerId)) {
      shoppinglistRepository.dismiss(ownerId, recoverDismissKey(line.id));
    }
  },

  /**
   * US-059: purchase-history-derived insights. Both thresholds below are
   * deliberately small/simple (see module-level constants) — a mock-data
   * environment never accumulates enough history for anything fancier.
   */
  getInsights(ownerId: string): ShoppingListInsights {
    const history = shoppinglistRepository.listPurchaseHistory(ownerId);
    const byName = new Map<string, typeof history>();
    for (const entry of history) {
      const key = normalizeText(entry.name);
      const list = byName.get(key) ?? [];
      list.push(entry);
      byName.set(key, list);
    }

    const frequentItems: FrequentPurchaseItem[] = [];
    for (const entries of byName.values()) {
      if (entries.length < HIGH_USAGE_MIN_PURCHASES) continue;
      const avgQuantity = entries.reduce((sum, e) => sum + e.quantity, 0) / entries.length;
      const mostRecent = [...entries].sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt))[0];
      frequentItems.push({
        name: mostRecent.name,
        unit: mostRecent.unit,
        suggestedQuantity: Math.round(avgQuantity * FREQUENT_ITEM_MULTIPLIER * 100) / 100,
        timesPurchased: entries.length,
      });
    }

    // Every ingredient name that appears in a recipe this account has
    // actually prepared (CookHistoryEntry) — "never used" means a purchased
    // name that never shows up here, checked both ways (simple substring, same
    // pragmatic spirit as pantry-insights.service.ts's ingredientMatchesItemName).
    const preparedRecipeIds = new Set(cookHistoryRepository.listByOwner(ownerId).map((e) => e.recipeId));
    const preparedIngredientNames = new Set<string>();
    for (const recipeId of preparedRecipeIds) {
      const recipe = recipesRepository.findById(recipeId);
      if (!recipe) continue;
      for (const ingredient of recipe.ingredients) preparedIngredientNames.add(normalizeText(ingredient.name));
    }
    const wasEverUsed = (normalizedName: string): boolean => {
      for (const preparedName of preparedIngredientNames) {
        if (preparedName === normalizedName || preparedName.includes(normalizedName) || normalizedName.includes(preparedName)) {
          return true;
        }
      }
      return false;
    };

    const neverUsedItems: NeverUsedPurchaseItem[] = [];
    for (const [key, entries] of byName) {
      if (entries.length < NEVER_USED_MIN_PURCHASES) continue;
      if (wasEverUsed(key)) continue;
      neverUsedItems.push({ name: entries[0].name, timesPurchased: entries.length });
    }

    return { frequentItems, neverUsedItems };
  },

  /**
   * US-061: seasonal monthly list. `month` is `YYYY-MM`; matching is by
   * MONTH-OF-YEAR across any year ("esta época do ano" repeats annually).
   */
  getSeasonal(ownerId: string, month: string): SeasonalShoppingListResult {
    const monthNum = Number(month.slice(5, 7)); // 1-12

    const countsByRecipeId = new Map<string, number>();
    for (const entry of cookHistoryRepository.listByOwner(ownerId)) {
      const entryMonth = new Date(entry.completedAt).getMonth() + 1;
      if (entryMonth !== monthNum) continue;
      countsByRecipeId.set(entry.recipeId, (countsByRecipeId.get(entry.recipeId) ?? 0) + 1);
    }
    const totalPersonalEntries = Array.from(countsByRecipeId.values()).reduce((sum, c) => sum + c, 0);

    let recipeIds: string[];
    let basedOnGeneralData: boolean;
    let message: string | undefined;

    if (totalPersonalEntries >= SEASONAL_MIN_PERSONAL_ENTRIES) {
      recipeIds = Array.from(countsByRecipeId.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, SEASONAL_RECIPE_CUTOFF)
        .map(([id]) => id);
      basedOnGeneralData = false;
    } else {
      const season = seasonForMonth(monthNum);
      recipeIds = recipesRepository
        .listByOwner(ownerId)
        .filter((r) => r.season === season)
        .sort((a, b) => b.usageCount - a.usageCount)
        .slice(0, SEASONAL_RECIPE_CUTOFF)
        .map((r) => r.id);
      basedOnGeneralData = true;
      message =
        'Histórico pessoal insuficiente para esta época do ano — lista baseada nas receitas mais populares da estação atual, não no seu histórico.';
    }

    const ingredientLists = recipeIds
      .map((id) => recipesRepository.findById(id)?.ingredients)
      .filter((ings): ings is RecipeIngredient[] => !!ings);
    const lines = aggregateIngredientLines(ingredientLists);

    const grouped = new Map<string, Array<{ name: string; quantity: number; unit: string }>>();
    for (const line of lines) {
      const category = categorizeIngredient(line.name);
      const list = grouped.get(category) ?? [];
      list.push({ name: line.name, quantity: line.quantity, unit: line.unit });
      grouped.set(category, list);
    }
    const categories = Array.from(grouped.entries())
      .sort(([a], [b]) => {
        const ai = CATEGORY_ORDER.indexOf(a);
        const bi = CATEGORY_ORDER.indexOf(b);
        return (ai === -1 ? CATEGORY_ORDER.length : ai) - (bi === -1 ? CATEGORY_ORDER.length : bi);
      })
      .map(([category, items]) => ({ category, items }));

    return { month, basedOnGeneralData, message, categories };
  },

  setCustomPrice(ownerId: string, ingredientName: string, price?: number): void {
    // price 0 or omitted clears the override (documented choice — a R$0,00
    // ingredient isn't a realistic case this app needs to represent).
    if (price === undefined || price <= 0) {
      shoppinglistRepository.clearCustomPrice(ownerId, ingredientName);
    } else {
      shoppinglistRepository.setCustomPrice(ownerId, ingredientName, price);
    }
  },
};

/**
 * Mirrors frontend/src/utils/season.ts's southern-hemisphere meteorological
 * month->season mapping (this app's established default — see that file's
 * doc comment) so US-061's general-data fallback uses the same season names
 * as `Recipe.season`/search everywhere else.
 */
function seasonForMonth(monthNum: number): string {
  const SOUTHERN_HEMISPHERE_SEASONS = [
    'verão', 'verão', 'outono', 'outono', 'outono', 'inverno',
    'inverno', 'inverno', 'primavera', 'primavera', 'primavera', 'verão',
  ];
  return SOUTHERN_HEMISPHERE_SEASONS[monthNum - 1];
}
