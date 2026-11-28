export type SubstitutionConfidence = 'Alta confiança' | 'Confiança média' | 'Confiança baixa';

export interface Substitution {
  name: string;
  description: string;
  confidence: SubstitutionConfidence;
  /** Multiplier applied to the original ingredient quantity when this substitution is used. */
  ratio: number;
  functionalNotes: string;
}

/**
 * US-042 (RF73-74): a `Substitution` as returned by `GET
 * /ingredients/:name/substitutions`, annotated with whether the requesting
 * account already has it in their pantry. Kept separate from `Substitution`
 * (rather than adding `inPantry` directly to it) because `Substitution` is
 * also the shape of the static seed data (`seed-data.ts`'s
 * `seedSubstitutions`), which has no notion of a requesting account —
 * `inPantry` is only ever computed per-request, in substitutions.service.ts.
 */
export interface SubstitutionWithPantry extends Substitution {
  inPantry: boolean;
  /** US-043 — whether this is the account's own most recently applied substitution for this ingredient (any recipe). */
  previouslyUsed: boolean;
}

/**
 * US-043 (reuse): one past substitution an account actually applied (via
 * POST .../apply-substitution — see apply-substitution.service.ts), recorded
 * for two purposes: (1) resurfacing it with top priority next time the same
 * ingredient needs substituting in ANY recipe, (2) a plain per-account
 * history listing, grouped by recipe. Append-only — every application is
 * kept, not just the latest, so the history view genuinely shows "todas as
 * substituições já feitas".
 */
export interface SubstitutionHistoryEntry {
  ingredientName: string;
  substitutionName: string;
  recipeId: string;
  appliedAt: string;
}
