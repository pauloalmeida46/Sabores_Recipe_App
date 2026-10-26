/**
 * Food-safety tip catalog (US-031, RF56-57).
 *
 * This is REAL, factually-accurate guidance (hand-authored, not generated/
 * random) — a small, deliberately non-exhaustive catalog matched against a
 * step's own text plus the names of the ingredients THAT STEP references
 * (`RecipeStep.ingredientRefs`, already resolved against the recipe's
 * ingredient list by the caller). Scoping the match to the step's own
 * ingredients — rather than the whole recipe's ingredient list — is what
 * keeps AC3 ("never show a reminder on a step with no associated practice")
 * honest: a recipe that uses chicken only shows the cross-contamination tip
 * on the step(s) that actually touch the raw chicken, not on every step of
 * that recipe.
 *
 * Matching is case/accent-insensitive via `normalizeText` and purely
 * substring-based — same "small, real, deterministic heuristic" spirit as
 * `duplicate.service.ts`/`suggestions.service.ts`, not a certified food-safety
 * engine. Keep this catalog short but genuinely useful; it's checked in
 * priority order and returns the FIRST match (a step is only ever given one
 * tip).
 */
import { normalizeText } from '../../utils/normalize';
import { RecipeIngredient, RecipeStep } from './recipes.types';

export interface FoodSafetyTip {
  id: string;
  text: string;
}

interface FoodSafetyTipRule extends FoodSafetyTip {
  keywords: string[];
}

const FOOD_SAFETY_TIPS: FoodSafetyTipRule[] = [
  {
    id: 'raw-meat-poultry-fish',
    keywords: [
      'frango',
      'ave crua',
      'carne crua',
      'carne moida',
      'carne bovina',
      'bife',
      'linguica',
      'peixe cru',
      'camarao',
    ],
    text:
      'Lave bem as mãos, utensílios e superfícies após manipular carne, frango ou peixe crus, antes de tocar em outros alimentos — isso evita contaminação cruzada por bactérias como Salmonella e Campylobacter.',
  },
  {
    id: 'raw-eggs',
    keywords: ['ovo', 'ovos', 'gema', 'clara'],
    text:
      'Ovos podem conter Salmonella: evite provar massas ou misturas cruas feitas com ovo, lave as mãos após manuseá-los e mantenha-os refrigerados até a hora de usar.',
  },
  {
    id: 'knife-cutting',
    keywords: ['corte', 'pique', 'fatie', 'rale', 'descasque', 'retalhe'],
    text:
      'Ao cortar, picar ou fatiar, mantenha os dedos curvados para dentro, apoie o alimento numa tábua firme e use uma faca afiada — facas cegas exigem mais força e escorregam com mais facilidade.',
  },
  {
    id: 'hot-oil-frying',
    keywords: ['frite', 'fritar', 'oleo quente', 'fritura'],
    text:
      'Óleo quente pode respingar e causar queimaduras: coloque os alimentos na panela com cuidado (de perto, nunca jogando de longe) e mantenha o cabo da panela virado para dentro do fogão.',
  },
  {
    id: 'unattended-flame',
    keywords: ['fogo alto', 'fogo baixo', 'ligue o forno', 'forno preaquecido', 'deixe no fogo', 'deixe assando'],
    text:
      'Não deixe o fogão ou o forno ligados sem supervisão — desligue-os (ou peça para alguém observar) antes de se afastar da cozinha, mesmo por pouco tempo.',
  },
];

/**
 * Returns the first matching tip for a step, or `null` when nothing in the
 * catalog applies — the expected, common case for most steps (AC3).
 */
export function findSafetyTipForStep(step: RecipeStep, recipeIngredients: RecipeIngredient[]): FoodSafetyTip | null {
  const referencedNames = step.ingredientRefs
    .map((ref) => recipeIngredients.find((ingredient) => ingredient.id === ref)?.name)
    .filter((name): name is string => !!name);
  const haystack = normalizeText(`${step.text} ${referencedNames.join(' ')}`);

  for (const rule of FOOD_SAFETY_TIPS) {
    if (rule.keywords.some((keyword) => haystack.includes(normalizeText(keyword)))) {
      return { id: rule.id, text: rule.text };
    }
  }
  return null;
}
