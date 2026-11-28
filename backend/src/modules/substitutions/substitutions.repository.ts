import { store } from '../../db/store';
import { normalizeText } from '../../utils/normalize';
import { Substitution, SubstitutionHistoryEntry } from './substitutions.types';

export const substitutionsRepository = {
  findByIngredientName(name: string): Substitution[] | undefined {
    return store.substitutions.get(normalizeText(name));
  },

  /** US-043 — appends one applied substitution to the account's history (never overwrites — see type doc comment). */
  recordHistory(ownerId: string, entry: SubstitutionHistoryEntry): void {
    const existing = store.substitutionHistory.get(ownerId) ?? [];
    store.substitutionHistory.set(ownerId, [...existing, entry]);
  },

  /** US-043 — this account's most recent applied substitution for `ingredientName` (any recipe), or undefined if none. */
  findMostRecentForIngredient(ownerId: string, ingredientName: string): SubstitutionHistoryEntry | undefined {
    const target = normalizeText(ingredientName);
    const entries = (store.substitutionHistory.get(ownerId) ?? []).filter(
      (e) => normalizeText(e.ingredientName) === target
    );
    return entries.sort((a, b) => b.appliedAt.localeCompare(a.appliedAt))[0];
  },
};
