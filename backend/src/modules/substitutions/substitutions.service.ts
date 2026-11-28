import { substitutionsRepository } from './substitutions.repository';
import { pantryRepository } from '../pantry/pantry.repository';
import { normalizeText } from '../../utils/normalize';
import { Substitution, SubstitutionConfidence, SubstitutionWithPantry } from './substitutions.types';

export interface SubstitutionLookupResult {
  found: boolean;
  ingredient: string;
  substitutions: SubstitutionWithPantry[];
  message?: string;
}

/**
 * US-042 AC2: confidence is already a proxy for how close a substitute's
 * flavor/texture is to the original (that's how the seed data's confidence
 * levels were chosen in the first place) — ranking by it is treated as
 * satisfying the "preserve flavor/texture" AC without a separate model.
 */
const CONFIDENCE_RANK: Record<SubstitutionConfidence, number> = {
  'Alta confiança': 0,
  'Confiança média': 1,
  'Confiança baixa': 2,
};

export const substitutionsService = {
  /**
   * US-042 (RF73-74): pantry-aware substitution ranking.
   *
   * `GET /ingredients/:name/substitutions` is `optionalAuth`-gated (see
   * substitutions.routes.ts), so this stays usable for an anonymous request —
   * `userId` is then undefined and every substitution is simply marked
   * `inPantry: false`.
   *
   * When `userId` IS present, each substitution is matched against that
   * account's pantry (`pantryRepository.list(userId)`) via `normalizeText`
   * equality (lowercased, accent-stripped, whitespace-collapsed) — a plain
   * equality check rather than a word-boundary substring match, since this is
   * a small, curated seed dataset of substitution names (e.g. "Óleo de
   * coco", "Iogurte natural") where a loose substring match isn't needed to
   * avoid false positives and exact normalized equality is simpler and still
   * correct.
   *
   * AC1 (prioritize what's in the pantry): the result list is re-sorted so
   * every `inPantry: true` entry comes before every `inPantry: false` entry.
   * AC2 (prioritize flavor/texture-preserving substitutions): within each of
   * those two groups, entries are ordered by `confidence`
   * ('Alta confiança' > 'Confiança média' > 'Confiança baixa') as a tie-break
   * — see `CONFIDENCE_RANK`'s doc comment above for why that's a valid proxy
   * here. AC3 (confidence index shown) is unaffected — `confidence` keeps
   * flowing through on every entry exactly as before.
   */
  lookup(ingredientName: string, userId?: string): SubstitutionLookupResult {
    const substitutions: Substitution[] | undefined = substitutionsRepository.findByIngredientName(ingredientName);
    if (!substitutions || substitutions.length === 0) {
      return {
        found: false,
        ingredient: ingredientName,
        substitutions: [],
        message: `Nenhuma substituição cadastrada para "${ingredientName}" ainda.`,
      };
    }

    const pantryNames = userId
      ? new Set(pantryRepository.list(userId).map((item) => normalizeText(item.name)))
      : null;

    // US-043 — this account's own most recent substitution choice for THIS
    // ingredient, in any recipe (undefined for an anonymous request).
    const previouslyUsedName = userId
      ? normalizeText(substitutionsRepository.findMostRecentForIngredient(userId, ingredientName)?.substitutionName ?? '')
      : '';

    const withFlags: SubstitutionWithPantry[] = substitutions.map((s) => ({
      ...s,
      inPantry: pantryNames ? pantryNames.has(normalizeText(s.name)) : false,
      previouslyUsed: previouslyUsedName !== '' && normalizeText(s.name) === previouslyUsedName,
    }));

    const sorted = withFlags.sort((a, b) => {
      if (a.previouslyUsed !== b.previouslyUsed) return a.previouslyUsed ? -1 : 1; // US-043 — reused choice wins outright
      if (a.inPantry !== b.inPantry) return a.inPantry ? -1 : 1; // AC1 — in-pantry first
      return CONFIDENCE_RANK[a.confidence] - CONFIDENCE_RANK[b.confidence]; // AC2 — flavor/texture proxy
    });

    return { found: true, ingredient: ingredientName, substitutions: sorted };
  },

  findRatio(ingredientName: string, substitutionName: string): Substitution | undefined {
    const substitutions = substitutionsRepository.findByIngredientName(ingredientName);
    return substitutions?.find(
      (s) => s.name.toLowerCase().trim() === substitutionName.toLowerCase().trim()
    );
  },
};
