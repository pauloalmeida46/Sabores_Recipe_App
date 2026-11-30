/**
 * US-006 (RF14-equivalent residual, "aproveitamento de sobras").
 *
 * The PDF doesn't specify how the system should detect that a preparation
 * "sobrou" (left no mechanism — manual entry vs. inference). Simplest and
 * most honest option taken here: a "Sobrou comida?" checkbox on
 * RateRecipeScreen, recorded as `CookHistoryEntry.hadLeftovers` (see
 * cook-history.repository.ts) — never inferred.
 *
 * AC: suggestions depend on RECENT preparations only (not all-time history),
 * prioritizing what sobrou most recently — `recentLeftoverEntries()` already
 * returns newest-first, scoped to `RECENT_LEFTOVERS_WINDOW_DAYS`.
 */
import { recipesRepository } from './recipes.repository';
import { cookHistoryRepository } from './cook-history.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { normalizeText } from '../../utils/normalize';
import { RecipeWithSafety } from './recipes.types';

const RECENT_LEFTOVERS_WINDOW_DAYS = 5;
/** How many of the most recent leftover preparations feed the ingredient pool — keeps suggestions focused on what's actually still in the fridge, not a whole week of accumulated sobras. */
const MAX_SOURCE_ENTRIES = 3;

export interface LeftoverSuggestion {
  recipe: RecipeWithSafety;
  /** Which of the recipe's ingredients overlap with the recent leftovers (display-only, never "missing"). */
  reusesIngredients: string[];
}

export interface LeftoverSuggestionsResult {
  empty: boolean;
  message?: string;
  /** The leftover ingredient names the suggestions below are based on, display-only. */
  sourceIngredients: string[];
  suggestions: LeftoverSuggestion[];
}

export const leftoversService = {
  suggest(ownerId: string): LeftoverSuggestionsResult {
    const recentEntries = cookHistoryRepository
      .recentLeftoverEntries(ownerId, RECENT_LEFTOVERS_WINDOW_DAYS)
      .slice(0, MAX_SOURCE_ENTRIES);

    if (recentEntries.length === 0) {
      return {
        empty: true,
        message: 'Nenhuma sobra recente registrada — marque "Sobrou comida?" ao avaliar uma receita preparada para ver sugestões aqui.',
        sourceIngredients: [],
        suggestions: [],
      };
    }

    const sourceRecipeIds = new Set(recentEntries.map((e) => e.recipeId));
    const sourceIngredientNames = new Set<string>();
    for (const entry of recentEntries) {
      const recipe = recipesRepository.findById(entry.recipeId);
      if (!recipe) continue; // deleted since — skip, same tolerance as cook-history.service.ts's list()
      for (const ingredient of recipe.ingredients) sourceIngredientNames.add(normalizeText(ingredient.name));
    }

    if (sourceIngredientNames.size === 0) {
      return {
        empty: true,
        message: 'Nenhuma sobra recente registrada — marque "Sobrou comida?" ao avaliar uma receita preparada para ver sugestões aqui.',
        sourceIngredients: [],
        suggestions: [],
      };
    }

    const safeCandidates = attachSafetyToMany(recipesRepository.listByOwner(ownerId), ownerId).filter(
      (r) => r.safety !== 'unsafe' && !sourceRecipeIds.has(r.id)
    );

    const suggestions: LeftoverSuggestion[] = [];
    for (const recipe of safeCandidates) {
      const reusesIngredients = recipe.ingredients
        .filter((i) => sourceIngredientNames.has(normalizeText(i.name)))
        .map((i) => i.name);
      if (reusesIngredients.length > 0) suggestions.push({ recipe, reusesIngredients });
    }
    suggestions.sort((a, b) => b.reusesIngredients.length - a.reusesIngredients.length);

    if (suggestions.length === 0) {
      return {
        empty: true,
        message: 'Você tem sobras recentes, mas nenhuma receita cadastrada reaproveita esses ingredientes ainda.',
        sourceIngredients: Array.from(sourceIngredientNames),
        suggestions: [],
      };
    }

    return { empty: false, sourceIngredients: Array.from(sourceIngredientNames), suggestions };
  },
};
