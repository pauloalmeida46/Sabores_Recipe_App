import { store } from '../../db/store';
import { MealSlot, PlanDay, PlanSlotRef, PlanWeek, Weekday, WEEKDAYS } from './plan.types';

const PT_MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/**
 * Builds a brand-new, empty week (every meal slot `recipeId: null`) anchored
 * to the Monday of the week containing `referenceDate` (defaults to "now").
 * There's no ready-made "week label" for a new account the way the demo
 * user's seeded week has one, so this computes a real one from calendar
 * dates instead of hardcoding a placeholder string.
 */
function buildDefaultWeek(referenceDate: Date = new Date()): { weekLabel: string; days: PlanDay[] } {
  const dow = referenceDate.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(referenceDate);
  monday.setDate(referenceDate.getDate() + diffToMonday);

  const days: PlanDay[] = WEEKDAYS.map((weekday, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return {
      weekday,
      dateLabel: String(d.getDate()),
      almoco: { recipeId: null },
      jantar: { recipeId: null },
      lanche: { recipeId: null },
    };
  });

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const weekLabel = `${monday.getDate()} — ${sunday.getDate()} de ${PT_MONTHS[sunday.getMonth()]}`;

  return { weekLabel, days };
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
    const { weekLabel, days } = buildDefaultWeek();
    const map = new Map<Weekday, PlanDay>();
    for (const day of days) map.set(day.weekday, day);
    store.planWeeks.set(ownerId, map);
    store.planWeekLabels.set(ownerId, weekLabel);
  },

  getWeek(ownerId: string): { weekLabel: string; days: PlanDay[] } {
    this.ensure(ownerId);
    return {
      weekLabel: store.planWeekLabels.get(ownerId) ?? '',
      days: Array.from(store.planWeeks.get(ownerId)!.values()),
    };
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
   * replaces whatever was there before. `days` must be the full 7-day list
   * (each day keeping its already-computed `dateLabel`); this just re-keys
   * them into a fresh Map, same shape `ensure()` builds.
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
