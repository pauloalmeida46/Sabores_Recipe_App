import { apiGet } from './client';

/**
 * Local mirror of the backend's substitution lookup shape (see
 * app/backend/src/modules/substitutions/substitutions.types.ts /
 * substitutions.service.ts). Used both to look up substitutions for a
 * missing ingredient and (via `RecipeDetailScreen`'s substitution sheet) to
 * pick one to apply through `applySubstitution` in `api/recipes.ts`.
 */
export type SubstitutionConfidence = 'Alta confiança' | 'Confiança média' | 'Confiança baixa';

export interface SubstitutionOption {
  name: string;
  description: string;
  confidence: SubstitutionConfidence;
  ratio: number;
  functionalNotes: string;
  /**
   * US-042 — whether the logged-in account already has this substitution in
   * their pantry; always `false` for an anonymous request. The backend
   * already re-sorts `substitutions` so `inPantry: true` entries come first
   * (then by confidence) — the client renders the list in that order as-is.
   */
  inPantry: boolean;
  /**
   * US-043 — whether this account's own most recent substitution choice for
   * this ingredient (in ANY recipe) was this option; always `false` for an
   * anonymous request. The backend sorts this ahead of `inPantry`.
   */
  previouslyUsed: boolean;
}

export interface SubstitutionLookupResult {
  found: boolean;
  ingredient: string;
  substitutions: SubstitutionOption[];
  message?: string;
}

export function lookupSubstitutions(ingredientName: string): Promise<SubstitutionLookupResult> {
  return apiGet<SubstitutionLookupResult>(`/ingredients/${encodeURIComponent(ingredientName)}/substitutions`);
}
