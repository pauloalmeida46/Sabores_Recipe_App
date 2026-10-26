/**
 * Fixed list of allergens / "não posso comer" items.
 *
 * The same list drives both sides of the safety check:
 *  - the profile ("Não posso comer"): each active restriction points at one
 *    of these keys via `allergenKey`;
 *  - the recipe: its creator answers "A receita contém X?" (sim / não / não
 *    sei) for every key, stored as `allergenDeclarations`.
 * Keys are compared with normalizeText, so accents don't matter.
 */
import type { Recipe } from '../recipes/recipes.types';
import { normalizeText } from '../../utils/normalize';

export const ALLERGENS = [
  { key: 'glúten', label: 'Glúten' },
  { key: 'leite', label: 'Leite / lactose' },
  { key: 'ovo', label: 'Ovo' },
  { key: 'amendoim', label: 'Amendoim' },
  { key: 'castanhas', label: 'Castanhas e nozes' },
  { key: 'soja', label: 'Soja' },
  { key: 'peixe', label: 'Peixe' },
  { key: 'frutos do mar', label: 'Frutos do mar' },
  { key: 'açúcar', label: 'Açúcar' },
] as const;

export type AllergenKey = (typeof ALLERGENS)[number]['key'];
export const ALLERGEN_KEYS = ALLERGENS.map((a) => a.key) as [AllergenKey, ...AllergenKey[]];

/** Creator's answer to "A receita contém X?". */
export type AllergenAnswer = 'yes' | 'no' | 'unknown';
export type AllergenDeclarations = Partial<Record<AllergenKey, AllergenAnswer>>;

/** Maps any spelling of an allergen (e.g. "gluten", "Glúten") to its canonical key. */
export function canonicalAllergenKey(value: string): AllergenKey | undefined {
  const norm = normalizeText(value);
  return ALLERGENS.find((a) => normalizeText(a.key) === norm)?.key;
}

/** True when every allergen in the list got a definite yes/no answer. */
export function allAllergensAnswered(declarations: AllergenDeclarations | undefined): boolean {
  if (!declarations) return false;
  return ALLERGEN_KEYS.every((key) => declarations[key] === 'yes' || declarations[key] === 'no');
}

/**
 * Whether `recipe` contains the allergen `key`:
 *  - 'yes' if an ingredient is tagged with it (seed recipes) or the creator said "sim";
 *  - 'no' only if the creator explicitly said "não";
 *  - 'unknown' otherwise ("não sei", or never answered).
 */
export function recipeAllergenStatus(recipe: Recipe, key: string): AllergenAnswer {
  const norm = normalizeText(key);
  const tagged = recipe.ingredients.some((ing) =>
    [...(ing.allergens ?? []), ...(ing.containsTraceAllergens ?? [])].some((a) => normalizeText(a) === norm)
  );
  if (tagged) return 'yes';
  const canonical = canonicalAllergenKey(key);
  const answer = canonical ? recipe.allergenDeclarations?.[canonical] : undefined;
  if (answer === 'yes') return 'yes';
  if (answer === 'no') return 'no';
  return 'unknown';
}
