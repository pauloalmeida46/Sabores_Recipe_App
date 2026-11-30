/**
 * Pantry-based recipe suggestions (US-002, RF-005/006/007).
 *
 * RF-005: suggest recipes that use exclusively pantry items, or need at
 *   most 3 additional items; recipes needing 0 additional items rank first.
 * RF-006: among equally-viable recipes (same missing-item count), prioritize
 *   the one using pantry ingredients with the closest expiry date (avoids
 *   waste). This is implemented as a tie-break, matching the AC's wording
 *   ("entre receitas igualmente viáveis").
 * RF-007: when no recipe is viable within the 3-extra-item limit, return an
 *   empty state with guidance, plus a fallback list of the closest recipes
 *   (ordered by fewest missing items) so the user can see what's needed.
 *
 * Also respects US-045 (RNF/DoD): unsafe recipes for the active profile's
 * restrictions must never appear in a suggestion flow, so they're filtered
 * out before scoring (recipes with unknown safety are still eligible, per
 * US-045 AC3 — only "unsafe" is excluded).
 */
import { pantryRepository } from '../pantry/pantry.repository';
import { recipesRepository } from './recipes.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { cookHistoryRepository } from './cook-history.repository';
import { normalizeText } from '../../utils/normalize';
import { PantryItem } from '../pantry/pantry.types';
import { RecipeSuggestion, SuggestionsResult } from './suggestions.types';

export const MAX_ADDITIONAL_ITEMS = 3;
const FALLBACK_LIMIT = 5;
/**
 * US-048 — "evitar recomendar novamente, em curto prazo, uma receita
 * preparada recentemente": a recipe the account completed a guided-cooking
 * session for (see cook-history.repository.ts) within this many days is
 * excluded from the viable-suggestions list. Exactly 3 days, as documented
 * here per the task's instruction to pin the window explicitly.
 */
export const RECENTLY_PREPARED_WINDOW_DAYS = 3;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Word-boundary-aware match: exact match, or one name fully contains the other as whole word(s). Guards against short-substring false positives (e.g. pantry "sal" matching "salmão"). */
function namesMatch(ingredientName: string, pantryNameNormalized: string): boolean {
  const ing = normalizeText(ingredientName);
  if (ing === pantryNameNormalized) return true;
  const [shorter, longer] = pantryNameNormalized.length <= ing.length
    ? [pantryNameNormalized, ing]
    : [ing, pantryNameNormalized];
  if (shorter.length < 4) return false;
  return new RegExp(`\\b${escapeRegex(shorter)}\\b`).test(longer);
}

interface Scored extends RecipeSuggestion {
  missingCount: number;
}

/**
 * Matches a list of ingredients (by name) against the pantry, word-boundary
 * style (see `namesMatch`). Exported so other modules needing the same
 * missing-ingredient-count heuristic (e.g. plan-generate.service.ts's
 * pantry-viability ranking, US-020) can reuse it instead of re-implementing
 * `namesMatch`.
 */
export function matchIngredientsToPantry(
  ingredients: Array<{ name: string }>,
  pantryItems: Array<PantryItem & { norm: string }>
): { matched: PantryItem[]; missingIngredients: string[] } {
  const matched: PantryItem[] = [];
  const missingIngredients: string[] = [];

  for (const ingredient of ingredients) {
    const hit = pantryItems.find((p) => namesMatch(ingredient.name, p.norm));
    if (hit) matched.push(hit);
    else missingIngredients.push(ingredient.name);
  }

  return { matched, missingIngredients };
}

function score(
  recipe: RecipeSuggestion['recipe'],
  pantryItems: Array<PantryItem & { norm: string }>
): Scored {
  const { matched, missingIngredients } = matchIngredientsToPantry(recipe.ingredients, pantryItems);

  const expiryDates = matched
    .map((m) => m.expiresAt)
    .filter((d): d is string => Boolean(d))
    .sort();

  return {
    recipe,
    pantryHave: matched.length,
    pantryTotal: recipe.ingredients.length,
    missingIngredients,
    missingCount: missingIngredients.length,
    soonestExpiry: expiryDates[0] ?? null,
  };
}

function compareViable(a: Scored, b: Scored): number {
  if (a.missingCount !== b.missingCount) return a.missingCount - b.missingCount; // RF-005
  const ad = a.soonestExpiry ?? '9999-12-31';
  const bd = b.soonestExpiry ?? '9999-12-31';
  if (ad !== bd) return ad.localeCompare(bd); // RF-006
  return a.recipe.title.localeCompare(b.recipe.title, 'pt-BR');
}

function toSuggestion({ missingCount, ...rest }: Scored): RecipeSuggestion {
  return rest;
}

export const suggestionsService = {
  list(ownerId: string): SuggestionsResult {
    const pantryItems = pantryRepository.list(ownerId).map((p) => ({ ...p, norm: normalizeText(p.name) }));

    const safeCandidates = attachSafetyToMany(recipesRepository.listByOwner(ownerId), ownerId).filter(
      (r) => r.safety !== 'unsafe'
    );

    const scored = safeCandidates.map((recipe) => score(recipe, pantryItems));
    const viable = scored.filter((s) => s.missingCount <= MAX_ADDITIONAL_ITEMS).sort(compareViable);

    // US-048 — drop recently-prepared recipes from the viable list, UNLESS
    // doing so would leave none (never produce a worse empty state than
    // before the exclusion existed — e.g. a short pantry with only 1-2
    // viable recipes, all cooked yesterday, should still suggest something).
    const sinceIso = new Date(Date.now() - RECENTLY_PREPARED_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const recentlyPreparedIds = cookHistoryRepository.recentRecipeIds(ownerId, sinceIso);
    const viableExcludingRecent = viable.filter((s) => !recentlyPreparedIds.has(s.recipe.id));
    const finalViable = viableExcludingRecent.length > 0 ? viableExcludingRecent : viable;

    if (finalViable.length === 0) {
      const fallback = [...scored]
        .sort((a, b) => a.missingCount - b.missingCount)
        .slice(0, FALLBACK_LIMIT)
        .map(toSuggestion);

      return {
        suggestions: [],
        empty: true,
        message:
          pantryItems.length === 0
            ? 'Sua despensa está vazia — cadastre alguns itens para receber sugestões de receitas.'
            : 'Nenhuma receita viável com o que há na sua despensa agora (faltam mais de 3 itens em todas).',
        guidance: [
          'Adicione mais itens à despensa para desbloquear sugestões.',
          'Veja abaixo as receitas mais próximas, caso queira comprar o que falta.',
        ],
        fallbackSuggestions: fallback,
      };
    }

    return { suggestions: finalViable.map(toSuggestion), empty: false };
  },
};
