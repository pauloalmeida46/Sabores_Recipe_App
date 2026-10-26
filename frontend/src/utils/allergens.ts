/**
 * Fixed allergen list ("Não posso comer" / "A receita contém X?") — mirrors
 * app/backend/src/modules/allergens/allergens.ts — plus the ingredient
 * dictionary used to pre-fill the recipe form's answers.
 */

export const ALLERGENS = [
  { key: 'glúten', label: 'Glúten', hint: 'trigo, cevada, centeio' },
  { key: 'leite', label: 'Leite / lactose', hint: 'leite, queijo, manteiga' },
  { key: 'ovo', label: 'Ovo', hint: 'ovos, maionese' },
  { key: 'amendoim', label: 'Amendoim', hint: 'amendoim, paçoca' },
  { key: 'castanhas', label: 'Castanhas e nozes', hint: 'nozes, amêndoas, avelã' },
  { key: 'soja', label: 'Soja', hint: 'soja, shoyu, tofu' },
  { key: 'peixe', label: 'Peixe', hint: 'salmão, atum, bacalhau' },
  { key: 'frutos do mar', label: 'Frutos do mar', hint: 'camarão, lula, polvo' },
  { key: 'açúcar', label: 'Açúcar', hint: 'açúcar, mel, chocolate' },
] as const;

export type AllergenKey = (typeof ALLERGENS)[number]['key'];
export type AllergenAnswer = 'yes' | 'no' | 'unknown';
export type AllergenDeclarations = Partial<Record<AllergenKey, AllergenAnswer>>;

export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Maps any spelling of an allergen (e.g. "gluten") to its key in the list. */
export function canonicalAllergenKey(value: string): AllergenKey | undefined {
  const norm = normalize(value);
  return ALLERGENS.find((a) => normalize(a.key) === norm)?.key;
}

interface DetectionRule {
  /** Words/phrases (normalized, no accents) that mean the ingredient contains the allergen. */
  terms: string[];
  /** If the ingredient text contains one of these, it's NOT this allergen (e.g. "farinha de arroz"). */
  exceptions?: string[];
}

const RULES: Record<AllergenKey, DetectionRule> = {
  glúten: {
    terms: [
      'trigo', 'farinha', 'pao', 'paes', 'macarrao', 'massa', 'massas', 'miojo', 'lamen', 'espaguete',
      'talharim', 'tagliatelle', 'penne', 'lasanha', 'nhoque', 'cevada', 'centeio', 'malte', 'cerveja',
      'biscoito', 'biscoitos', 'bolacha', 'bolachas', 'torrada', 'torradas', 'semolina', 'cuscuz marroquino',
      'aveia', 'seitan', 'empanado', 'flour', 'wheat', 'bread', 'pasta',
    ],
    exceptions: [
      'sem gluten', 'farinha de arroz', 'farinha de mandioca', 'farinha de milho', 'farinha de coco',
      'farinha de amendoa', 'farinha de grao de bico', 'farinha de tapioca', 'massa de tomate',
    ],
  },
  leite: {
    terms: [
      'leite', 'queijo', 'queijos', 'manteiga', 'creme de leite', 'requeijao', 'iogurte', 'nata', 'chantilly',
      'leite condensado', 'doce de leite', 'mucarela', 'mussarela', 'muzzarela', 'parmesao', 'ricota',
      'cream cheese', 'catupiry', 'whey', 'ghee', 'soro de leite', 'lactose', 'milk', 'butter', 'cheese', 'cream',
    ],
    exceptions: [
      'sem lactose', 'zero lactose', 'leite de coco', 'leite de soja', 'leite de amendoa', 'leite de aveia',
      'leite de castanha', 'leite vegetal', 'manteiga de amendoim', 'manteiga de cacau',
    ],
  },
  ovo: {
    terms: ['ovo', 'ovos', 'gema', 'gemas', 'clara', 'claras', 'maionese', 'merengue', 'egg', 'eggs'],
  },
  amendoim: {
    terms: ['amendoim', 'amendoins', 'pacoca', 'peanut', 'peanuts'],
  },
  castanhas: {
    terms: [
      'castanha', 'castanhas', 'nozes', 'noz', 'amendoa', 'amendoas', 'avela', 'avelas', 'pistache',
      'macadamia', 'pecan', 'nuts',
    ],
  },
  soja: {
    terms: ['soja', 'shoyu', 'molho de soja', 'tofu', 'misso', 'edamame'],
  },
  peixe: {
    terms: [
      'peixe', 'peixes', 'salmao', 'atum', 'bacalhau', 'tilapia', 'sardinha', 'sardinhas', 'merluza', 'pescada',
      'anchova', 'anchovas', 'truta', 'robalo', 'dourado', 'fish',
    ],
  },
  'frutos do mar': {
    terms: [
      'frutos do mar', 'camarao', 'camaroes', 'lula', 'lulas', 'polvo', 'mexilhao', 'mexilhoes', 'lagosta',
      'marisco', 'mariscos', 'ostra', 'ostras', 'siri', 'caranguejo', 'vieira', 'vieiras', 'shrimp',
    ],
  },
  açúcar: {
    terms: [
      'acucar', 'mel', 'caramelo', 'leite condensado', 'doce de leite', 'chocolate', 'xarope', 'melado', 'rapadura',
      'glucose', 'calda', 'goiabada', 'geleia', 'nutella', 'achocolatado', 'sugar', 'honey',
    ],
    exceptions: ['sem acucar', 'zero acucar', 'adocante'],
  },
};

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const COMPILED = (Object.keys(RULES) as AllergenKey[]).map((key) => ({
  key,
  pattern: new RegExp(`\\b(?:${RULES[key].terms.map(escapeRegex).join('|')})\\b`),
  exceptions: RULES[key].exceptions ?? [],
}));

/**
 * Which allergens the ingredient lines obviously contain, with the lines that
 * triggered each one (for the "detectado: …" hint). Only ever says "contains"
 * — not finding a term never means the recipe is free of that allergen.
 */
export function detectAllergens(ingredientLines: string[]): Map<AllergenKey, string[]> {
  const found = new Map<AllergenKey, string[]>();
  for (const line of ingredientLines) {
    const text = normalize(line);
    if (!text) continue;
    for (const { key, pattern, exceptions } of COMPILED) {
      if (exceptions.some((ex) => text.includes(ex))) continue;
      if (pattern.test(text)) {
        const list = found.get(key) ?? [];
        list.push(line.trim());
        found.set(key, list);
      }
    }
  }
  return found;
}
