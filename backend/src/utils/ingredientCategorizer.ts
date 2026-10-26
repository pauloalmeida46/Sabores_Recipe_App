/**
 * Deterministic keyword categorizer for a bare ingredient name (e.g.
 * "Cebola roxa", "Filé de salmão") into the SAME category strings pantry
 * items already use (see seed-data.ts's pantry items and
 * utils/mockPrices.ts's MOCK_CATEGORY_PRICES keys) — recipe ingredients have
 * no `category` field of their own (see recipes.types.ts), so this is what
 * lets the shopping list (US-057) and the cost-estimate feature (US-060)
 * group/price them consistently with the pantry.
 *
 * Same spirit as this codebase's other deterministic keyword
 * matchers/categorizers (e.g. techniques.repository.ts's
 * `deriveTechniqueIds`, components/StepIllustration.tsx on the frontend):
 * a small curated keyword list per bucket, checked via normalized substring
 * containment (good enough for a seed-sized ingredient catalog — no attempt
 * at a real NLP/ML classifier).
 *
 * `matched` distinguishes "we recognized a specific category via a keyword"
 * from "nothing matched, we fell all the way back to the generic bucket" —
 * US-060 (cost-estimate) uses that distinction to decide whether an
 * ingredient's price is a confident category price or the fully-generic
 * `DEFAULT_CATEGORY_PRICE` mock fallback (see mockPrices.ts), which is what
 * drives its `complete`/`incompleteFor` result. US-057 (shopping list
 * grouping) only needs `category` and doesn't care about `matched` — every
 * ingredient always gets a bucket to render under.
 */
import { normalizeText } from './normalize';

export interface IngredientCategorization {
  category: string;
  /** False when no keyword matched at all and `category` is just the generic fallback bucket. */
  matched: boolean;
}

/** Fallback bucket for an ingredient no keyword list below recognizes. */
export const FALLBACK_INGREDIENT_CATEGORY = 'Temperos & Outros';

const CATEGORY_KEYWORDS: Array<{ category: string; keywords: string[] }> = [
  {
    category: 'Frutas',
    keywords: [
      'maçã', 'maca', 'banana', 'laranja', 'limão', 'limao', 'uva', 'morango', 'abacaxi', 'manga',
      'pera', 'melancia', 'melão', 'melao', 'kiwi', 'abacate', 'mamão', 'mamao', 'pêssego', 'pessego',
      'ameixa', 'caqui', 'coco', 'maracujá', 'maracuja', 'goiaba', 'tangerina', 'fruta',
    ],
  },
  {
    category: 'Hortaliças',
    keywords: [
      'tomate', 'cebola', 'alho', 'cenoura', 'batata', 'abóbora', 'abobora', 'pimentão', 'pimentao',
      'pepino', 'alface', 'couve', 'espinafre', 'brócolis', 'brocolis', 'manjericão', 'manjericao',
      'salsa', 'cebolinha', 'coentro', 'vagem', 'chuchu', 'beterraba', 'rúcula', 'rucula', 'repolho',
      'abobrinha', 'berinjela', 'milho', 'ervilha', 'cogumelo', 'champignon', 'quiabo', 'acelga',
      'hortaliça', 'hortalica', 'legume', 'verdura', 'orégano fresco', 'salsão', 'salsao',
    ],
  },
  {
    category: 'Proteínas',
    keywords: [
      'frango', 'carne', 'boi', 'peixe', 'salmão', 'salmao', 'atum', 'camarão', 'camarao', 'ovo',
      'tofu', 'linguiça', 'linguica', 'bacon', 'peru', 'lombo', 'costela', 'filé', 'file', 'tilápia',
      'tilapia', 'bacalhau', 'presunto', 'salsicha', 'cordeiro', 'porco', 'proteína', 'proteina',
    ],
  },
  {
    category: 'Grãos & Massas',
    keywords: [
      'arroz', 'feijão', 'feijao', 'macarrão', 'macarrao', 'massa', 'tagliatelle', 'espaguete',
      'spaghetti', 'farinha', 'aveia', 'quinoa', 'lentilha', 'grão-de-bico', 'grao-de-bico',
      'grao de bico', 'pão', 'pao', 'trigo', 'fubá', 'fuba', 'polenta', 'nhoque', 'cuscuz',
      'tapioca', 'cereal', 'amido',
    ],
  },
  {
    category: 'Laticínios',
    keywords: [
      'leite', 'queijo', 'iogurte', 'manteiga', 'creme de leite', 'requeijão', 'requeijao', 'nata',
      'ricota', 'mussarela', 'muçarela', 'parmesão', 'parmesao', 'margarina', 'coalhada',
    ],
  },
  {
    category: FALLBACK_INGREDIENT_CATEGORY,
    keywords: [
      'sal', 'pimenta', 'azeite', 'óleo', 'oleo', 'vinho', 'vinagre', 'açúcar', 'acucar', 'molho',
      'mostarda', 'ketchup', 'maionese', 'ervas', 'orégano', 'oregano', 'canela', 'cravo', 'baunilha',
      'fermento', 'tempero', 'especiaria', 'caldo', 'shoyu', 'páprica', 'paprica', 'gengibre',
      'noz-moscada', 'noz moscada', 'louro',
    ],
  },
];

/** Normalized keyword lists, built once (normalizeText is cheap but there's no reason to redo it per call). */
const NORMALIZED_CATEGORY_KEYWORDS = CATEGORY_KEYWORDS.map(({ category, keywords }) => ({
  category,
  keywords: keywords.map(normalizeText),
}));

export function categorizeIngredientDetailed(ingredientName: string): IngredientCategorization {
  const normalized = normalizeText(ingredientName);
  for (const { category, keywords } of NORMALIZED_CATEGORY_KEYWORDS) {
    if (keywords.some((kw) => normalized.includes(kw))) {
      return { category, matched: true };
    }
  }
  return { category: FALLBACK_INGREDIENT_CATEGORY, matched: false };
}

/** Convenience wrapper for callers that only need the bucket, not the match confidence. */
export function categorizeIngredient(ingredientName: string): string {
  return categorizeIngredientDetailed(ingredientName).category;
}
