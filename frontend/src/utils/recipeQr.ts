import type { Difficulty, ImportedRecipeDraft, RecipeDetail } from '../api/recipes';

/**
 * US-062 (RF108) — "Compartilhar receita via QR code". The QR code encodes a
 * COMPACT JSON payload of the recipe (short keys, no ids/refs/allergen
 * declarations — those are regenerated on import exactly like the link/text
 * import flow, see api/recipes.ts's `ImportedRecipeDraft`) so the payload
 * stays as small as possible: QR codes get unreliable to scan with a phone
 * camera once they have to encode a lot of data at a small physical size.
 *
 * Shape (short keys to save bytes):
 *   t  — title
 *   c  — cuisine
 *   d  — difficulty
 *   sv — servings
 *   pt — prepTimeMin
 *   ct — cookTimeMin
 *   tt — totalTimeMin
 *   ing — [[name, quantity, unit], ...]
 *   st  — [stepText, ...]
 */
export interface CompactRecipeQrPayload {
  t: string;
  c?: string;
  d?: Difficulty;
  sv?: number;
  pt?: number;
  ct?: number;
  tt?: number;
  ing: [string, number, string][];
  st: string[];
}

/**
 * Past this many characters, a QR code becomes unreliable to scan reliably
 * with an ordinary phone camera (higher error-correction/version needed,
 * denser modules, harder to focus on at arm's length) — a generous but
 * concrete threshold for a recipe-sized payload (most recipes stay well
 * under this once ids/refs/declarations are stripped). The UI still
 * generates the code past this size, it just discloses the risk (AC per the
 * task spec: never silently generate a huge, likely-unscannable code).
 */
export const QR_SIZE_WARNING_THRESHOLD = 2000;

/** Builds the compact payload from a full recipe detail — strips everything not needed to reconstruct a usable draft. */
export function buildRecipeQrPayload(recipe: RecipeDetail): CompactRecipeQrPayload {
  return {
    t: recipe.title,
    c: recipe.cuisine || undefined,
    d: recipe.difficulty,
    sv: recipe.servings,
    pt: recipe.prepTimeMin,
    ct: recipe.cookTimeMin,
    tt: recipe.totalTimeMin,
    ing: recipe.ingredients.map((i) => [i.name, i.quantity, i.unit]),
    st: recipe.steps.map((s) => s.text),
  };
}

/** Serializes the payload to the exact string that gets encoded in the QR code. */
export function serializeRecipeQrPayload(payload: CompactRecipeQrPayload): string {
  return JSON.stringify(payload);
}

function isValidCompactPayload(value: unknown): value is CompactRecipeQrPayload {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.t !== 'string' || !obj.t.trim()) return false;
  if (!Array.isArray(obj.ing) || obj.ing.length === 0) return false;
  if (!Array.isArray(obj.st) || obj.st.length === 0) return false;
  const ingredientsValid = obj.ing.every(
    (row) => Array.isArray(row) && row.length >= 2 && typeof row[0] === 'string' && typeof row[1] === 'number'
  );
  const stepsValid = obj.st.every((s) => typeof s === 'string' && s.trim());
  return ingredientsValid && stepsValid;
}

/**
 * Parses + validates a scanned QR code's raw text (AC3: a corrupted/
 * unrelated QR code must be caught and reported, never crash the app).
 * Returns `null` on any parse/shape failure so the caller can show the
 * "não é uma receita válida" error and offer to scan again.
 */
export function parseRecipeQrPayload(raw: string): CompactRecipeQrPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  return isValidCompactPayload(parsed) ? parsed : null;
}

/** Maps the compact payload back to the same `ImportedRecipeDraft` shape the link/text import flow hands to `NewRecipeForm` (see navigation/types.ts). */
export function compactPayloadToImportedDraft(payload: CompactRecipeQrPayload): ImportedRecipeDraft {
  return {
    title: payload.t,
    cuisine: payload.c,
    difficulty: payload.d,
    servings: payload.sv,
    prepTimeMin: payload.pt,
    cookTimeMin: payload.ct,
    totalTimeMin: payload.tt,
    ingredients: payload.ing.map(([name, quantity, unit]) => ({
      name,
      quantity,
      unit: unit ?? 'unid',
    })),
    steps: payload.st.map((text) => ({ text, ingredientRefs: [] })),
  };
}
