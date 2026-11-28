import { store } from '../../db/store';
import { MealSlot, PlanDay, PlanSlotRef, PlanWeek, Weekday, WEEKDAYS } from './plan.types';

/** Builds a brand-new, empty week (every meal slot `recipeId: null`) — see PlanWeek's doc comment. */
function buildDefaultWeek(): PlanDay[] {
  return WEEKDAYS.map((weekday) => ({
    weekday,
    almoco: { recipeId: null },
    jantar: { recipeId: null },
    lanche: { recipeId: null },
  }));
}

export const planRepository = {
  /**
   * Creates a fresh, empty week for `ownerId` if one doesn't already exist —
   * idempotent. Called at signup so a brand-new account always has a week to
   * read, and defensively here too so `getWeek`/`setMeal` never crash even
   * for an account that somehow predates provisioning.
   */
  ensure(ownerId: string): void {
    if (store.planWeeks.has(ownerId)) return;
    const map = new Map<Weekday, PlanDay>();
    for (const day of buildDefaultWeek()) map.set(day.weekday, day);
    store.planWeeks.set(ownerId, map);
  },

  getWeek(ownerId: string): PlanWeek {
    this.ensure(ownerId);
    return { days: Array.from(store.planWeeks.get(ownerId)!.values()) };
  },

  /** US-032-adjacent "Limpar planejamento da semana" — empties every slot for this account's current week. */
  clearWeek(ownerId: string): PlanWeek {
    this.ensure(ownerId);
    const week = store.planWeeks.get(ownerId)!;
    for (const day of week.values()) {
      day.almoco = { recipeId: null };
      day.jantar = { recipeId: null };
      day.lanche = { recipeId: null };
    }
    store.logSyncChange(ownerId, 'plan', 'week');
    return this.getWeek(ownerId);
  },

  getDay(ownerId: string, weekday: Weekday): PlanDay | undefined {
    this.ensure(ownerId);
    return store.planWeeks.get(ownerId)?.get(weekday);
  },

  /** Empties every meal slot (in every account's week) that points at `recipeId`. */
  clearRecipe(recipeId: string): void {
    for (const week of store.planWeeks.values()) {
      for (const day of week.values()) {
        for (const meal of ['almoco', 'jantar', 'lanche'] as const) {
          if (day[meal].recipeId === recipeId) day[meal] = { recipeId: null };
        }
      }
    }
  },

  setMeal(ownerId: string, weekday: Weekday, meal: MealSlot, recipeId: string | null): PlanDay | undefined {
    this.ensure(ownerId);
    const day = store.planWeeks.get(ownerId)?.get(weekday);
    if (!day) return undefined;
    day[meal] = { recipeId };
    // US-064 — log this mutation so other devices' polling pick it up.
    store.logSyncChange(ownerId, 'plan', `${weekday}:${meal}`);
    return day;
  },

  /**
   * Overwrites every slot of the week in one go (US-020 auto-generation) —
   * replaces whatever was there before. `days` must be the full 7-day list;
   * this just re-keys them into a fresh Map, same shape `ensure()` builds.
   */
  setWeek(ownerId: string, days: PlanDay[]): PlanWeek {
    this.ensure(ownerId);
    const map = new Map<Weekday, PlanDay>();
    for (const day of days) map.set(day.weekday, day);
    store.planWeeks.set(ownerId, map);
    // US-064 — a whole-week regeneration is logged as one change rather than
    // one per slot; other devices just refetch the whole week either way.
    store.logSyncChange(ownerId, 'plan', 'week');
    return this.getWeek(ownerId);
  },

  /**
   * Swaps the `recipeId` of two slots (US-021 "mover" flow) — works whether
   * `from`/`to` point at the same day or different days, and whether either
   * side is already empty (null), which is how "move into an empty slot" is
   * covered by the same operation. Captures both values before writing
   * either back, so it's correct even when `from`/`to` are the very same
   * slot (a harmless no-op) or the same day with two different meals.
   */
  swap(ownerId: string, from: PlanSlotRef, to: PlanSlotRef): PlanWeek | undefined {
    this.ensure(ownerId);
    const week = store.planWeeks.get(ownerId);
    const fromDay = week?.get(from.weekday);
    const toDay = week?.get(to.weekday);
    if (!fromDay || !toDay) return undefined;

    const fromRecipeId = fromDay[from.meal].recipeId;
    const toRecipeId = toDay[to.meal].recipeId;
    fromDay[from.meal] = { recipeId: toRecipeId };
    toDay[to.meal] = { recipeId: fromRecipeId };

    // US-064 — log both affected slots so other devices' polling picks up
    // the swap.
    store.logSyncChange(ownerId, 'plan', `${from.weekday}:${from.meal}`);
    store.logSyncChange(ownerId, 'plan', `${to.weekday}:${to.meal}`);

    return this.getWeek(ownerId);
  },
};
