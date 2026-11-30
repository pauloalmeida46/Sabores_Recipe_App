/**
 * Raw seed data for the in-memory store, mirroring the tone/shape of
 * app/frontend/src/data/*.ts but re-shaped into the backend's richer,
 * structured domain model (see README.md and BACKEND_DATABASE.md).
 *
 * This file exports plain data only — it must never import from
 * src/db/store.ts (store.ts imports FROM here, not the other way around).
 */
import { Recipe, RecipeIngredient, RecipeStep } from '../modules/recipes/recipes.types';
import { PantryEvent, PantryItem } from '../modules/pantry/pantry.types';
import { Profile } from '../modules/profile/profile.types';
import { PlanDay } from '../modules/plan/plan.types';
import { AllergenDeclarations } from '../modules/allergens/allergens';
import { Substitution } from '../modules/substitutions/substitutions.types';
import { HouseholdMeasure, IngredientDensity } from '../modules/conversions/conversions.types';
import { NutritionPer100g } from '../modules/nutrition/nutrition.types';
import type { User } from '../modules/auth/auth.types';
import { hashPassword } from '../utils/password';
import { techniquesRepository } from '../modules/techniques/techniques.repository';

const now = '2026-09-22T09:00:00.000Z';

// ---------------------------------------------------------------------------
// Demo/test account (for the school demo) — deterministic id so it's easy to
// reference/debug, real bcrypt hash so it round-trips through the JSON
// snapshot exactly like a real signup would.
// ---------------------------------------------------------------------------

export const DEMO_USER_ID = 'user-teste';

/**
 * US-063 (RF109-110) — two extra demo accounts, each with their own seeded
 * recipes (below), so the "seguir usuários e receber novidades em feed"
 * feature has real accounts to follow and a real feed to show instead of
 * needing the grader to sign up fresh accounts first. Same real-bcrypt-hash
 * treatment as `DEMO_USER_ID` so they round-trip through the JSON snapshot
 * exactly like a real signup would.
 */
export const USER_MARIA_ID = 'user-maria';
export const USER_JOAO_ID = 'user-joao';

export const seedUsers: User[] = [
  {
    id: DEMO_USER_ID,
    name: 'Usuário Teste',
    email: 'teste@sabores.app',
    passwordHash: hashPassword('Sabores123!'),
    createdAt: now,
  },
  {
    id: USER_MARIA_ID,
    name: 'Maria Oliveira',
    email: 'maria.oliveira@sabores.app',
    passwordHash: hashPassword('Sabores123!'),
    createdAt: now,
  },
  {
    id: USER_JOAO_ID,
    name: 'João Pereira',
    email: 'joao.pereira@sabores.app',
    passwordHash: hashPassword('Sabores123!'),
    createdAt: now,
  },
];

function ing(
  recipeId: string,
  n: number,
  name: string,
  quantity: number,
  unit: string,
  extra: Partial<RecipeIngredient> = {}
): RecipeIngredient {
  return {
    id: `${recipeId}-ing-${n}`,
    name,
    quantity,
    unit,
    scalingRule: extra.scalingRule ?? 'linear',
    ...extra,
  };
}

function step(
  recipeId: string,
  n: number,
  text: string,
  refs: number[],
  extra: Partial<RecipeStep> = {}
): RecipeStep {
  return {
    id: `${recipeId}-step-${n}`,
    order: n,
    text,
    ingredientRefs: refs.map((r) => `${recipeId}-ing-${r}`),
    ...extra,
  };
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

// `techniques` is intentionally omitted from every recipe literal below — it's
// derived once, consistently with what the live auto-tagger would produce,
// in the `seedRecipes` map at the bottom of this section (see
// techniquesRepository.deriveTechniqueIds).
type SeedRecipe = Omit<Recipe, 'techniques'>;

const risoto: SeedRecipe = {
  id: 'risoto-cogumelos',
  title: 'Risoto de Cogumelos com Ervas Frescas',
  imageUrl: 'https://madebychoices.pt/wp-content/uploads/2021/10/risoto-de-cogumelos.jpg',
  cuisine: 'Cozinha Italiana',
  glyph: 'fork',
  difficulty: 'Intermediário',
  servings: 4,
  prepTimeMin: 10,
  cookTimeMin: 25,
  totalTimeMin: 35,
  durationMin: 35,
  safeForRestrictions: true,
  pantryHave: 5,
  pantryTotal: 7,
  calories: 610,
  costPerServing: 18.5,
  tags: ['Vegetariano'],
  dietTags: ['vegetariano'],
  allergens: ['leite'],
  ingredientInfoComplete: true,
  equipmentCapacityLiters: 4,
  equipmentNeeded: ['Fogão'],
  season: undefined,
  course: 'principal',
  usageCount: 12,
  lastUsedAt: '2026-09-18T19:30:00.000Z',
  ingredients: [
    ing('risoto-cogumelos', 1, 'arroz arbório', 320, 'g'),
    ing('risoto-cogumelos', 2, 'cogumelos frescos', 200, 'g', { isKeyIngredient: true }),
    ing('risoto-cogumelos', 3, 'caldo de legumes', 1, 'l'),
    ing('risoto-cogumelos', 4, 'queijo parmesão', 80, 'g', { allergens: ['leite'] }),
    ing('risoto-cogumelos', 5, 'cebola roxa', 1, 'unid', { note: 'picada' }),
    ing('risoto-cogumelos', 6, 'manjericão fresco', 1, 'a gosto', { scalingRule: 'fixed' }),
    ing('risoto-cogumelos', 7, 'vinho branco seco', 0.5, 'copo'),
  ],
  steps: [
    step('risoto-cogumelos', 1, 'Aqueça o caldo de legumes e mantenha em fogo baixo.', [3]),
    step('risoto-cogumelos', 2, 'Refogue a cebola roxa no azeite até ficar translúcida.', [5], {
      timerSec: 180,
    }),
    step(
      'risoto-cogumelos',
      3,
      'Adicione o arroz arbório e refogue por 2 minutos, mexendo sempre, até ficar translúcido.',
      [1],
      { timerSec: 120, stationLabel: 'Refogar' }
    ),
    step('risoto-cogumelos', 4, 'Adicione o vinho branco e mexa até evaporar.', [7], {
      timerSec: 60,
    }),
    step(
      'risoto-cogumelos',
      5,
      'Adicione o caldo quente aos poucos, uma concha por vez, mexendo sempre.',
      [3],
      { timerSec: 1080 }
    ),
    step('risoto-cogumelos', 6, 'Refogue os cogumelos à parte em manteiga.', [2], {
      timerSec: 300,
    }),
    step('risoto-cogumelos', 7, 'Incorpore os cogumelos e o parmesão ao risoto fora do fogo.', [
      2, 4,
    ]),
    step(
      'risoto-cogumelos',
      8,
      'Finalize com manjericão fresco picado e sirva imediatamente.',
      [6]
    ),
  ],
  nutrition: [
    { label: 'Proteínas', value: 24, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 72, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 21, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 6, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 620, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 4, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const sopa: SeedRecipe = {
  id: 'sopa-abobora-assada',
  title: 'Sopa de Abóbora Assada',
  imageUrl: 'https://i.panelinha.com.br/i1/bk-4508-cp2022-12-08-0882.webp',
  cuisine: 'Cozinha Caseira',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 4,
  prepTimeMin: 10,
  cookTimeMin: 30,
  totalTimeMin: 40,
  durationMin: 40,
  safeForRestrictions: true,
  pantryHave: 3,
  pantryTotal: 3,
  calories: 210,
  costPerServing: 8,
  tags: ['Vegano', 'Sem glúten'],
  dietTags: ['vegano', 'sem-gluten'],
  allergens: [],
  ingredientInfoComplete: true,
  equipmentCapacityLiters: 3,
  equipmentNeeded: ['Forno', 'Liquidificador'],
  season: 'inverno',
  course: 'principal',
  usageCount: 20,
  lastUsedAt: '2026-09-21T11:00:00.000Z',
  ingredients: [
    ing('sopa-abobora-assada', 1, 'abóbora', 1, 'unid', {
      note: 'média, em cubos',
      isKeyIngredient: true,
    }),
    ing('sopa-abobora-assada', 2, 'azeite', 2, 'colher de sopa'),
    ing('sopa-abobora-assada', 3, 'caldo de legumes', 1, 'l'),
  ],
  steps: [
    step(
      'sopa-abobora-assada',
      1,
      'Asse a abóbora com azeite e sal por 25 minutos a 200°C.',
      [1, 2],
      { timerSec: 1500, stationLabel: 'Forno' }
    ),
    step(
      'sopa-abobora-assada',
      2,
      'Bata a abóbora assada com o caldo até obter um creme liso.',
      [1, 3]
    ),
  ],
  nutrition: [
    { label: 'Proteínas', value: 4, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 28, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 8, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 5, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 520, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 6, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

// ---------------------------------------------------------------------------
// Additional seed recipes (Sprint 2: technique auto-tagging, equipment/season
// filters, quick-recipes mode). Equipment labels match createDefaultProfile's
// seeded EquipmentItem labels exactly (case-sensitive) so US-018's equipment
// filter can actually match against the demo profile below.
// ---------------------------------------------------------------------------

const caprese: SeedRecipe = {
  id: 'salada-caprese-rapida',
  title: 'Salada Caprese Rápida',
  imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQQ3X7vqIqXSXFvLvV0YCZXOocz2w20TBkRZpp0ZPSw9Q5B4D6Awr-yBjmh&s=10',
  cuisine: 'Cozinha Italiana',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 2,
  prepTimeMin: 10,
  cookTimeMin: 0,
  totalTimeMin: 10,
  durationMin: 10,
  safeForRestrictions: true,
  pantryHave: 2,
  pantryTotal: 4,
  calories: 280,
  costPerServing: 12,
  tags: ['Vegetariano', 'Sem glúten'],
  dietTags: ['vegetariano', 'sem-gluten'],
  allergens: ['leite'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: 'verão',
  // US-027: a cold starter salad — a genuinely reasonable 'entrada' fit (not
  // the main event of a meal), rather than adding a brand-new seed recipe.
  course: 'entrada',
  usageCount: 6,
  lastUsedAt: '2026-09-10T12:00:00.000Z',
  ingredients: [
    ing('salada-caprese-rapida', 1, 'tomate', 3, 'unid'),
    ing('salada-caprese-rapida', 2, 'mussarela de búfala', 200, 'g', { isKeyIngredient: true, allergens: ['leite'] }),
    ing('salada-caprese-rapida', 3, 'manjericão fresco', 1, 'a gosto', { scalingRule: 'fixed' }),
    ing('salada-caprese-rapida', 4, 'azeite extra virgem', 2, 'colher de sopa'),
  ],
  steps: [
    step('salada-caprese-rapida', 1, 'Corte o tomate e a mussarela de búfala em fatias de espessura semelhante.', [1, 2]),
    step('salada-caprese-rapida', 2, 'Intercale as fatias de tomate e mussarela em um prato.', [1, 2]),
    step(
      'salada-caprese-rapida',
      3,
      'Regue com azeite e deixe marinar por 5 minutos antes de servir, finalizando com manjericão fresco.',
      [4, 3],
      { timerSec: 300 }
    ),
  ],
  nutrition: [
    { label: 'Proteínas', value: 14, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 8, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 22, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 2, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 480, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 5, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const frango: SeedRecipe = {
  id: 'frango-grelhado-legumes',
  title: 'Frango Grelhado com Legumes Salteados',
  imageUrl: 'https://www.receitasnestle.com.br/sites/default/files/srh_recipes/250c0cb57331d77f4dc2000006335365.png',
  cuisine: 'Cozinha Contemporânea',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 3,
  prepTimeMin: 15,
  cookTimeMin: 20,
  totalTimeMin: 35,
  durationMin: 35,
  safeForRestrictions: true,
  pantryHave: 1,
  pantryTotal: 7,
  calories: 320,
  costPerServing: 15,
  tags: ['Sem glúten'],
  dietTags: ['sem-gluten'],
  allergens: [],
  ingredientInfoComplete: true,
  equipmentNeeded: ['Air fryer'],
  season: 'outono',
  course: 'principal',
  usageCount: 9,
  lastUsedAt: '2026-09-14T19:00:00.000Z',
  ingredients: [
    ing('frango-grelhado-legumes', 1, 'peito de frango', 2, 'unid', { isKeyIngredient: true }),
    ing('frango-grelhado-legumes', 2, 'limão', 1, 'unid', { note: 'suco' }),
    ing('frango-grelhado-legumes', 3, 'alho', 2, 'dente'),
    ing('frango-grelhado-legumes', 4, 'azeite', 1, 'colher de sopa'),
    ing('frango-grelhado-legumes', 5, 'abobrinha', 1, 'unid'),
    ing('frango-grelhado-legumes', 6, 'cenoura', 1, 'unid'),
    ing('frango-grelhado-legumes', 7, 'sal e pimenta', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step(
      'frango-grelhado-legumes',
      1,
      'Tempere o frango com suco de limão, alho amassado, azeite, sal e pimenta e deixe marinar por 10 minutos.',
      [1, 2, 3, 4, 7],
      { timerSec: 600 }
    ),
    step(
      'frango-grelhado-legumes',
      2,
      'Grelhe o frango na air fryer a 200°C por 15 minutos, virando na metade do tempo.',
      [1],
      { timerSec: 900, stationLabel: 'Air fryer' }
    ),
    step(
      'frango-grelhado-legumes',
      3,
      'Enquanto isso, salteie a abobrinha e a cenoura em fatias finas em uma frigideira com um fio de azeite, por 5 minutos.',
      [5, 6, 4],
      { timerSec: 300 }
    ),
    step('frango-grelhado-legumes', 4, 'Sirva o frango grelhado com os legumes salteados ao lado.', [1, 5, 6]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 38, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 10, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 14, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 3, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 540, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 4, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const feijoada: SeedRecipe = {
  id: 'feijoada-simplificada-pressao',
  title: 'Feijoada Simplificada na Panela de Pressão',
  imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRLKre-1TPVUpB1bSb5eO_Pa1uJjClxqClnqP3X3D5CIA&s=10',
  cuisine: 'Cozinha Brasileira',
  glyph: 'fork',
  difficulty: 'Intermediário',
  servings: 6,
  prepTimeMin: 15,
  cookTimeMin: 45,
  totalTimeMin: 60,
  durationMin: 60,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 7,
  calories: 430,
  costPerServing: 14,
  tags: ['Sem glúten'],
  dietTags: ['sem-gluten'],
  allergens: [],
  ingredientInfoComplete: true,
  equipmentNeeded: ['Panela de pressão'],
  season: 'inverno',
  course: 'principal',
  usageCount: 11,
  lastUsedAt: '2026-08-30T12:30:00.000Z',
  ingredients: [
    ing('feijoada-simplificada-pressao', 1, 'feijão preto', 500, 'g', { isKeyIngredient: true }),
    ing('feijoada-simplificada-pressao', 2, 'linguiça calabresa', 200, 'g'),
    ing('feijoada-simplificada-pressao', 3, 'costelinha de porco', 300, 'g'),
    ing('feijoada-simplificada-pressao', 4, 'cebola', 1, 'unid'),
    ing('feijoada-simplificada-pressao', 5, 'alho', 3, 'dente'),
    ing('feijoada-simplificada-pressao', 6, 'louro', 2, 'unid', { scalingRule: 'fixed' }),
    ing('feijoada-simplificada-pressao', 7, 'azeite', 1, 'colher de sopa'),
  ],
  steps: [
    step('feijoada-simplificada-pressao', 1, 'Deixe o feijão preto de molho por pelo menos 4 horas antes de começar.', [1]),
    step(
      'feijoada-simplificada-pressao',
      2,
      'Refogue a cebola e o alho no azeite dentro da panela de pressão até dourar.',
      [4, 5, 7],
      { timerSec: 240 }
    ),
    step('feijoada-simplificada-pressao', 3, 'Adicione a linguiça e a costelinha e doure rapidamente.', [2, 3], {
      timerSec: 300,
    }),
    step(
      'feijoada-simplificada-pressao',
      4,
      'Junte o feijão escorrido, o louro e água, tampe a panela de pressão e cozinhe por 35 minutos após pegar pressão.',
      [1, 6],
      { timerSec: 2100, stationLabel: 'Panela de pressão' }
    ),
    step(
      'feijoada-simplificada-pressao',
      5,
      'Abra a panela, retorne ao fogo aberto e deixe reduzir até o caldo engrossar.',
      [1],
      { timerSec: 600 }
    ),
  ],
  nutrition: [
    { label: 'Proteínas', value: 28, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 42, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 18, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 9, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 680, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 2, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const bolo: SeedRecipe = {
  id: 'bolo-cenoura-chocolate',
  title: 'Bolo de Cenoura com Cobertura de Chocolate',
  imageUrl: 'https://guiadacozinha.com.br/wp-content/uploads/2019/10/bolo-cenoura-chocolate.jpg',
  cuisine: 'Confeitaria',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 8,
  prepTimeMin: 20,
  cookTimeMin: 40,
  totalTimeMin: 60,
  durationMin: 60,
  safeForRestrictions: true,
  pantryHave: 1,
  pantryTotal: 8,
  calories: 480,
  costPerServing: 6,
  tags: ['Vegetariano'],
  dietTags: ['vegetariano'],
  allergens: ['glúten', 'ovo', 'leite'],
  ingredientInfoComplete: true,
  equipmentNeeded: ['Batedeira', 'Forno'],
  season: 'primavera',
  // US-027: a cake — a genuinely reasonable 'sobremesa' fit.
  course: 'sobremesa',
  usageCount: 15,
  lastUsedAt: '2026-09-05T15:00:00.000Z',
  ingredients: [
    ing('bolo-cenoura-chocolate', 1, 'cenoura', 3, 'unid', { isKeyIngredient: true }),
    ing('bolo-cenoura-chocolate', 2, 'ovos', 3, 'unid', { allergens: ['ovo'] }),
    ing('bolo-cenoura-chocolate', 3, 'óleo', 200, 'ml'),
    ing('bolo-cenoura-chocolate', 4, 'farinha de trigo', 2, 'xícara', { allergens: ['glúten'] }),
    ing('bolo-cenoura-chocolate', 5, 'açúcar', 2, 'xícara'),
    ing('bolo-cenoura-chocolate', 6, 'fermento em pó', 1, 'colher de sopa'),
    ing('bolo-cenoura-chocolate', 7, 'manteiga', 1, 'colher de sopa', { allergens: ['leite'] }),
    ing('bolo-cenoura-chocolate', 8, 'achocolatado em pó', 3, 'colher de sopa'),
    ing('bolo-cenoura-chocolate', 9, 'leite condensado', 1, 'lata', { allergens: ['leite'] }),
  ],
  steps: [
    step('bolo-cenoura-chocolate', 1, 'Bata no liquidificador os ovos, o óleo e a cenoura picada até obter um creme homogêneo.', [2, 3, 1]),
    step('bolo-cenoura-chocolate', 2, 'Em uma tigela, misture a farinha de trigo, o açúcar e o fermento em pó.', [4, 5, 6]),
    step('bolo-cenoura-chocolate', 3, 'Junte a mistura líquida à seca e bata na batedeira até ficar uniforme, sem grumos.', [1, 2, 3, 4, 5, 6], {
      stationLabel: 'Batedeira',
    }),
    step(
      'bolo-cenoura-chocolate',
      4,
      'Despeje em uma forma untada e asse em forno preaquecido a 180°C por 40 minutos, ou até o palito sair limpo.',
      [],
      { timerSec: 2400, stationLabel: 'Forno' }
    ),
    step(
      'bolo-cenoura-chocolate',
      5,
      'Para a cobertura, derreta a manteiga, o achocolatado e o leite condensado em fogo baixo, mexendo até engrossar, e despeje sobre o bolo já frio.',
      [7, 8, 9]
    ),
  ],
  nutrition: [
    { label: 'Proteínas', value: 7, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 58, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 16, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 2, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 240, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 38, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const bananasFlambadas: SeedRecipe = {
  id: 'bananas-flambadas-rum',
  title: 'Bananas Flambadas com Rum e Sorvete',
  imageUrl: 'https://blogdaceliarossetti.wordpress.com/wp-content/uploads/2016/03/banana-flambada-com-sorvete-de-creme.jpg?w=640',
  cuisine: 'Sobremesas',
  glyph: 'fork',
  difficulty: 'Intermediário',
  servings: 2,
  prepTimeMin: 5,
  cookTimeMin: 5,
  totalTimeMin: 10,
  durationMin: 10,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 6,
  calories: 320,
  costPerServing: 9,
  tags: ['Vegetariano', 'Sem glúten'],
  dietTags: ['vegetariano', 'sem-gluten'],
  allergens: ['leite'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: 'verão',
  course: 'sobremesa',
  usageCount: 4,
  lastUsedAt: '2026-09-02T21:00:00.000Z',
  ingredients: [
    ing('bananas-flambadas-rum', 1, 'banana', 2, 'unid', { isKeyIngredient: true }),
    ing('bananas-flambadas-rum', 2, 'manteiga', 1, 'colher de sopa', { allergens: ['leite'] }),
    ing('bananas-flambadas-rum', 3, 'açúcar', 2, 'colher de sopa'),
    ing('bananas-flambadas-rum', 4, 'rum', 50, 'ml'),
    ing('bananas-flambadas-rum', 5, 'canela em pó', 1, 'a gosto', { scalingRule: 'fixed' }),
    ing('bananas-flambadas-rum', 6, 'sorvete de baunilha', 2, 'bola', { allergens: ['leite'] }),
  ],
  steps: [
    step('bananas-flambadas-rum', 1, 'Derreta a manteiga em uma frigideira em fogo médio e doure as bananas cortadas ao meio.', [2, 1], {
      timerSec: 120,
    }),
    step('bananas-flambadas-rum', 2, 'Polvilhe o açúcar e a canela e deixe caramelizar levemente.', [3, 5], {
      timerSec: 90,
    }),
    step(
      'bananas-flambadas-rum',
      3,
      'Afaste a frigideira do fogo, adicione o rum e flambe com cuidado, mantendo distância da chama.',
      [4]
    ),
    step('bananas-flambadas-rum', 4, 'Sirva imediatamente sobre o sorvete de baunilha.', [6]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 3, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 42, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 12, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 2, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 60, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 36, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const ovosEscalfados: SeedRecipe = {
  id: 'ovos-escalfados-torrada-abacate',
  title: 'Ovos Escalfados sobre Torrada de Abacate',
  imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ5AR1lRm7EH_boTqzoxchbYQ0w3Dk-l6j9ccOfKMEiA49ocvuMx2K9CcI&s=10',
  cuisine: 'Cozinha Caseira',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 1,
  prepTimeMin: 5,
  cookTimeMin: 5,
  totalTimeMin: 10,
  durationMin: 10,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 5,
  calories: 280,
  costPerServing: 7,
  tags: ['Vegetariano'],
  dietTags: ['vegetariano'],
  allergens: ['ovo', 'glúten'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: 'primavera',
  course: 'principal',
  usageCount: 7,
  lastUsedAt: '2026-09-08T08:00:00.000Z',
  ingredients: [
    ing('ovos-escalfados-torrada-abacate', 1, 'ovos', 2, 'unid', { isKeyIngredient: true, allergens: ['ovo'] }),
    ing('ovos-escalfados-torrada-abacate', 2, 'pão', 2, 'fatia', { allergens: ['glúten'] }),
    ing('ovos-escalfados-torrada-abacate', 3, 'abacate', 1, 'unid'),
    ing('ovos-escalfados-torrada-abacate', 4, 'vinagre', 1, 'colher de chá'),
    ing('ovos-escalfados-torrada-abacate', 5, 'sal e pimenta', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step('ovos-escalfados-torrada-abacate', 1, 'Leve uma panela com água e o vinagre para ferver em fogo médio.', [4]),
    step(
      'ovos-escalfados-torrada-abacate',
      2,
      'Escalfe os ovos na água quente, sem deixar ferver com força, por 3 minutos cada.',
      [1],
      { timerSec: 180 }
    ),
    step(
      'ovos-escalfados-torrada-abacate',
      3,
      'Enquanto isso, toste o pão e amasse o abacate com sal e pimenta por cima.',
      [2, 3, 5]
    ),
    step('ovos-escalfados-torrada-abacate', 4, 'Monte a torrada de abacate com os ovos escalfados por cima.', [2, 3, 1]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 14, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 22, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 16, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 5, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 320, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 2, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

// US-027: no existing seed recipe is a genuinely reasonable 'acompanhamento'
// fit (the closest candidates are all mains or the already-retagged
// entrada/sobremesa above), so this is a real, fully-fleshed-out new seed
// recipe for that course, same rigor as the rest of this file.
const farofaSimples: SeedRecipe = {
  id: 'farofa-simples',
  title: 'Farofa Simples com Cebola',
  imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQyvKy5M2lPgP2M9Px5M5Ue6pMAcFb4z0CKqhlvrrDE3nEtkYx3avtnvnrY&s=10',
  cuisine: 'Cozinha Brasileira',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 4,
  prepTimeMin: 5,
  cookTimeMin: 10,
  totalTimeMin: 15,
  durationMin: 15,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 5,
  calories: 180,
  costPerServing: 3,
  tags: ['Vegetariano', 'Sem glúten'],
  dietTags: ['vegetariano', 'sem-gluten'],
  allergens: ['leite'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: undefined,
  course: 'acompanhamento',
  usageCount: 2,
  lastUsedAt: '2026-08-20T12:00:00.000Z',
  ingredients: [
    ing('farofa-simples', 1, 'manteiga', 2, 'colher de sopa', { allergens: ['leite'] }),
    ing('farofa-simples', 2, 'cebola', 1, 'unid', { note: 'picada' }),
    ing('farofa-simples', 3, 'farinha de mandioca', 2, 'xícara', { isKeyIngredient: true }),
    ing('farofa-simples', 4, 'cheiro-verde', 1, 'a gosto', { scalingRule: 'fixed' }),
    ing('farofa-simples', 5, 'sal', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step('farofa-simples', 1, 'Derreta a manteiga em uma frigideira em fogo médio e refogue a cebola até dourar.', [1, 2], {
      timerSec: 240,
    }),
    step(
      'farofa-simples',
      2,
      'Adicione a farinha de mandioca aos poucos, mexendo sem parar para torrar por igual e não empelotar.',
      [3],
      { timerSec: 300 }
    ),
    step('farofa-simples', 3, 'Tempere com sal, finalize com o cheiro-verde picado e sirva quente.', [4, 5]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 2, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 28, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 7, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 3, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 280, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 1, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

const miojoNissin: SeedRecipe = {
  id: 'miojo-nissin',
  title: 'Miojo Nissin',
  imageUrl: 'https://patiogourmet.vtexassets.com/arquivos/ids/240774/3528-1794601217979.jpg.jpg?v=639301980308830000',
  cuisine: 'Cozinha Caseira',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 1,
  prepTimeMin: 1,
  cookTimeMin: 4,
  totalTimeMin: 5,
  durationMin: 5,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 4,
  calories: 380,
  costPerServing: 3,
  tags: [],
  dietTags: [],
  allergens: ['glúten', 'ovo'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: undefined,
  course: 'principal',
  usageCount: 0,
  lastUsedAt: now,
  ingredients: [
    ing('miojo-nissin', 1, 'macarrão instantâneo Nissin (sabor à sua escolha)', 1, 'pacote', {
      isKeyIngredient: true,
      allergens: ['glúten'],
    }),
    ing('miojo-nissin', 2, 'água', 300, 'ml'),
    ing('miojo-nissin', 3, 'ovo', 1, 'unid', { allergens: ['ovo'], note: 'opcional' }),
    ing('miojo-nissin', 4, 'cheiro-verde', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step('miojo-nissin', 1, 'Ferva a água em uma panela pequena.', [2], {
      timerSec: 180,
      imageUrl: 'https://www.wikihow.com/images_en/thumb/f/f6/Boil-Water-Step-5-Version-9.jpg/550px-nowatermark-Boil-Water-Step-5-Version-9.jpg',
    }),
    step('miojo-nissin', 2, 'Quando ferver, adicione o macarrão e cozinhe por cerca de 3 minutos, mexendo de vez em quando.', [1], {
      timerSec: 180,
      imageUrl: 'https://www.mulher.com.br/wp-content/uploads/migration/miojo-agua-panela-0519-1400x800.jpg',
    }),
    step('miojo-nissin', 3, 'Quebre o ovo na panela e deixe cozinhar junto por mais 1 minuto.', [3], {
      timerSec: 60,
      imageUrl: 'https://i.ytimg.com/vi/TxWtHM8sn5g/maxresdefault.jpg',
    }),
    step('miojo-nissin', 4, 'Desligue o fogo e misture bem o tempero que vem no pacote.', [1], {
      imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQg-SKgtK4dEKrzxXmbEpfFa9268ISkvLdN7h4r1tSJo1rY1dAPp57cZSwE&s=10',
    }),
    step('miojo-nissin', 5, 'Finalize com cheiro-verde picado e sirva imediatamente.', [4], {
      imageUrl: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEi4djJTm3OYEMH1FOcR0A9N78jhgoErnxfAumBTFFXdoa95uAtMZoJe2NPFcMvhKHpFGqaiJ7J1gJdE300Jkva0fwKGlvBSX2hAs8iLGvWXCTKM706LqdiesgpbZUQcferkr0MWKFvZYRs/s1600/DSCN3991.JPG',
    }),
  ],
  nutrition: [
    { label: 'Proteínas', value: 9, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 52, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 15, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 2, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 1800, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 1, goal: 25, unit: 'g' },
  ],
  createdByUserId: DEMO_USER_ID,
  createdAt: now,
  updatedAt: now,
};

// ---------------------------------------------------------------------------
// US-063 — recipes owned by the two extra seed accounts (Maria/João), so the
// follow/feed feature has real, non-demo-user content to show. Spread across
// a few different days (late Sept/mid-Oct 2026) so the feed's day-grouped
// timeline actually has more than one group to render.
// ---------------------------------------------------------------------------

const tapioca: SeedRecipe = {
  id: 'tapioca-recheada-queijo-tomate',
  title: 'Tapioca Recheada com Queijo e Tomate',
  imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRVXFR10hwt2HFi-WclI6EnR7a7YJxC-M-bo0UtUJ-1l5unyDoZttjc53U&s=10',
  cuisine: 'Cozinha Brasileira',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 1,
  prepTimeMin: 5,
  cookTimeMin: 5,
  totalTimeMin: 10,
  durationMin: 10,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 4,
  calories: 260,
  costPerServing: 5,
  tags: ['Vegetariano', 'Sem glúten'],
  dietTags: ['vegetariano', 'sem-gluten'],
  allergens: ['leite'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: undefined,
  course: 'principal',
  usageCount: 3,
  lastUsedAt: '2026-10-15T08:00:00.000Z',
  ingredients: [
    ing('tapioca-recheada-queijo-tomate', 1, 'goma de tapioca', 4, 'colher de sopa', { isKeyIngredient: true }),
    ing('tapioca-recheada-queijo-tomate', 2, 'queijo coalho', 60, 'g', { allergens: ['leite'] }),
    ing('tapioca-recheada-queijo-tomate', 3, 'tomate', 1, 'unid', { note: 'em rodelas' }),
    ing('tapioca-recheada-queijo-tomate', 4, 'orégano', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step('tapioca-recheada-queijo-tomate', 1, 'Polvilhe a goma de tapioca peneirada em uma frigideira quente, formando um disco uniforme.', [1], { timerSec: 60 }),
    step('tapioca-recheada-queijo-tomate', 2, 'Quando a massa firmar, vire e recheie metade com o queijo coalho e o tomate.', [2, 3], { timerSec: 90 }),
    step('tapioca-recheada-queijo-tomate', 3, 'Dobre ao meio, finalize com orégano e sirva quente.', [4]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 11, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 34, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 9, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 1, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 410, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 1, goal: 25, unit: 'g' },
  ],
  createdByUserId: USER_MARIA_ID,
  createdAt: '2026-10-15T08:00:00.000Z',
  updatedAt: '2026-10-15T08:00:00.000Z',
};

const panquecaAveia: SeedRecipe = {
  id: 'panqueca-de-aveia-banana',
  title: 'Panqueca de Aveia e Banana',
  imageUrl: 'https://static.itdg.com.br/images/1200-630/53e47bf452300d58b8e741ae370eae4f/365870-original.jpg',
  cuisine: 'Cozinha Caseira',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 2,
  prepTimeMin: 10,
  cookTimeMin: 10,
  totalTimeMin: 20,
  durationMin: 20,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 4,
  calories: 230,
  costPerServing: 4,
  tags: ['Vegetariano', 'Sem glúten'],
  dietTags: ['vegetariano', 'sem-gluten'],
  allergens: ['ovo'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: undefined,
  course: 'principal',
  usageCount: 5,
  lastUsedAt: '2026-10-19T08:30:00.000Z',
  ingredients: [
    ing('panqueca-de-aveia-banana', 1, 'banana', 2, 'unid', { isKeyIngredient: true }),
    ing('panqueca-de-aveia-banana', 2, 'aveia em flocos', 1, 'xícara'),
    ing('panqueca-de-aveia-banana', 3, 'ovos', 2, 'unid', { allergens: ['ovo'] }),
    ing('panqueca-de-aveia-banana', 4, 'canela em pó', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step('panqueca-de-aveia-banana', 1, 'Amasse a banana e bata com os ovos, a aveia e a canela até formar uma massa homogênea.', [1, 2, 3, 4]),
    step('panqueca-de-aveia-banana', 2, 'Despeje porções da massa em uma frigideira antiaderente aquecida.', [], { timerSec: 120 }),
    step('panqueca-de-aveia-banana', 3, 'Doure dos dois lados até ficarem firmes e sirva em seguida.', [], { timerSec: 120 }),
  ],
  nutrition: [
    { label: 'Proteínas', value: 10, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 32, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 6, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 4, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 60, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 10, goal: 25, unit: 'g' },
  ],
  createdByUserId: USER_MARIA_ID,
  createdAt: '2026-10-19T08:30:00.000Z',
  updatedAt: '2026-10-19T08:30:00.000Z',
};

const salmaoMostardaMel: SeedRecipe = {
  id: 'salmao-grelhado-mostarda-mel',
  title: 'Salmão Grelhado com Molho de Mostarda e Mel',
  imageUrl: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT2X6fmWROxnhndsRreg8bvgHFcZdPuQ0YgWV9PPzWPD1Jk_hCYLuS8pPk&s=10',
  cuisine: 'Cozinha Contemporânea',
  glyph: 'fork',
  difficulty: 'Intermediário',
  servings: 2,
  prepTimeMin: 10,
  cookTimeMin: 15,
  totalTimeMin: 25,
  durationMin: 25,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 5,
  calories: 380,
  costPerServing: 22,
  tags: ['Sem glúten'],
  dietTags: ['sem-gluten'],
  allergens: [],
  ingredientInfoComplete: true,
  equipmentNeeded: ['Fogão'],
  season: undefined,
  course: 'principal',
  usageCount: 2,
  lastUsedAt: '2026-10-16T19:00:00.000Z',
  ingredients: [
    ing('salmao-grelhado-mostarda-mel', 1, 'filé de salmão', 400, 'g', { isKeyIngredient: true }),
    ing('salmao-grelhado-mostarda-mel', 2, 'mostarda dijon', 2, 'colher de sopa'),
    ing('salmao-grelhado-mostarda-mel', 3, 'mel', 1, 'colher de sopa'),
    ing('salmao-grelhado-mostarda-mel', 4, 'azeite', 1, 'colher de sopa'),
    ing('salmao-grelhado-mostarda-mel', 5, 'sal e pimenta', 1, 'a gosto', { scalingRule: 'fixed' }),
  ],
  steps: [
    step('salmao-grelhado-mostarda-mel', 1, 'Tempere os filés de salmão com sal e pimenta.', [1, 5]),
    step('salmao-grelhado-mostarda-mel', 2, 'Misture a mostarda, o mel e o azeite em uma tigela pequena.', [2, 3, 4]),
    step('salmao-grelhado-mostarda-mel', 3, 'Grelhe o salmão em fogo médio, pincelando o molho nos últimos minutos.', [1, 2, 3, 4], { timerSec: 600, stationLabel: 'Fogão' }),
    step('salmao-grelhado-mostarda-mel', 4, 'Sirva imediatamente com o restante do molho por cima.', [2, 3]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 34, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 10, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 20, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 0, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 420, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 8, goal: 25, unit: 'g' },
  ],
  createdByUserId: USER_JOAO_ID,
  createdAt: '2026-10-16T19:00:00.000Z',
  updatedAt: '2026-10-16T19:00:00.000Z',
};

const wrapFrango: SeedRecipe = {
  id: 'wrap-frango-salada',
  title: 'Wrap de Frango com Salada',
  imageUrl: 'https://cozinha365.com.br/wp-content/uploads/2025/10/Wrap-de-Frango-com-Salada.webp',
  cuisine: 'Cozinha Contemporânea',
  glyph: 'fork',
  difficulty: 'Fácil',
  servings: 2,
  prepTimeMin: 15,
  cookTimeMin: 10,
  totalTimeMin: 25,
  durationMin: 25,
  safeForRestrictions: true,
  pantryHave: 0,
  pantryTotal: 5,
  calories: 340,
  costPerServing: 13,
  tags: [],
  dietTags: [],
  allergens: ['glúten'],
  ingredientInfoComplete: true,
  equipmentNeeded: [],
  season: undefined,
  course: 'principal',
  usageCount: 4,
  lastUsedAt: '2026-10-20T12:00:00.000Z',
  ingredients: [
    ing('wrap-frango-salada', 1, 'peito de frango', 300, 'g', { isKeyIngredient: true }),
    ing('wrap-frango-salada', 2, 'tortilha de trigo', 2, 'unid', { allergens: ['glúten'] }),
    ing('wrap-frango-salada', 3, 'alface', 4, 'folha'),
    ing('wrap-frango-salada', 4, 'tomate', 1, 'unid'),
    ing('wrap-frango-salada', 5, 'iogurte natural', 2, 'colher de sopa', { allergens: ['leite'] }),
  ],
  steps: [
    step('wrap-frango-salada', 1, 'Tempere e grelhe o peito de frango, depois corte em tiras.', [1], { timerSec: 480 }),
    step('wrap-frango-salada', 2, 'Aqueça rapidamente as tortilhas de trigo.', [2], { timerSec: 30 }),
    step('wrap-frango-salada', 3, 'Monte os wraps com o frango, a alface, o tomate e o iogurte.', [1, 2, 3, 4, 5]),
    step('wrap-frango-salada', 4, 'Enrole firme e corte ao meio para servir.', [2]),
  ],
  nutrition: [
    { label: 'Proteínas', value: 30, goal: 30, unit: 'g' },
    { label: 'Carboidratos', value: 28, goal: 90, unit: 'g' },
    { label: 'Gorduras', value: 9, goal: 25, unit: 'g' },
    { label: 'Fibras', value: 3, goal: 8, unit: 'g' },
    { label: 'Sódio', value: 390, goal: 800, unit: 'mg' },
    { label: 'Açúcar', value: 3, goal: 25, unit: 'g' },
  ],
  createdByUserId: USER_JOAO_ID,
  createdAt: '2026-10-20T12:00:00.000Z',
  updatedAt: '2026-10-20T12:00:00.000Z',
};

const NONE: AllergenDeclarations = {
  glúten: 'no', leite: 'no', ovo: 'no', amendoim: 'no', castanhas: 'no',
  soja: 'no', peixe: 'no', 'frutos do mar': 'no', açúcar: 'no',
};

/** Allergen answers for the seed recipes (also backfilled into older db.json snapshots). */
/** Former default recipes (no owner) — removed from older db.json snapshots on load. */
export const REMOVED_DEFAULT_RECIPE_IDS = ['salmao-crosta-ervas', 'tagliatelle-limao-siciliano', 'tarte-tatin-maca'];

export const seedAllergenDeclarations: Record<string, AllergenDeclarations> = {
  'risoto-cogumelos': { ...NONE, leite: 'yes' },
  'sopa-abobora-assada': { ...NONE },
  'salada-caprese-rapida': { ...NONE, leite: 'yes' },
  'frango-grelhado-legumes': { ...NONE },
  'feijoada-simplificada-pressao': { ...NONE },
  'bolo-cenoura-chocolate': { ...NONE, glúten: 'yes', ovo: 'yes', leite: 'yes' },
  'bananas-flambadas-rum': { ...NONE, leite: 'yes' },
  'ovos-escalfados-torrada-abacate': { ...NONE, ovo: 'yes', glúten: 'yes' },
  'farofa-simples': { ...NONE, leite: 'yes' },
  'tapioca-recheada-queijo-tomate': { ...NONE, leite: 'yes' },
  'panqueca-de-aveia-banana': { ...NONE, ovo: 'yes' },
  'salmao-grelhado-mostarda-mel': { ...NONE },
  'wrap-frango-salada': { ...NONE, glúten: 'yes', leite: 'yes' },
};

/**
 * Only recipes owned by an account: the app has no "default" catalog — every
 * recipe belongs to whoever created it (shared with everyone, editable only
 * by its creator).
 *
 * `techniques` is derived here with the same helper the live repository uses
 * on create/replace (techniquesRepository.deriveTechniqueIds), so the seeded
 * catalog is guaranteed consistent with what auto-tagging would produce for
 * these exact step texts (US-069).
 */
export const seedRecipes: Recipe[] = [
  risoto,
  sopa,
  caprese,
  frango,
  feijoada,
  bolo,
  bananasFlambadas,
  ovosEscalfados,
  farofaSimples,
  tapioca,
  panquecaAveia,
  salmaoMostardaMel,
  wrapFrango,
  miojoNissin,
].map((r) => ({
  ...r,
  techniques: techniquesRepository.deriveTechniqueIds(r.steps.map((s) => s.text)),
  allergenDeclarations: seedAllergenDeclarations[r.id],
}));

// ---------------------------------------------------------------------------
// Pantry
// ---------------------------------------------------------------------------

export const seedPantryItems: PantryItem[] = [
  { id: 'p1', name: 'Tomate', quantity: 1.2, unit: 'kg', category: 'Hortaliças', expiresAt: '2026-09-24', urgent: true, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p2', name: 'Cebola roxa', quantity: 4, unit: 'unid', category: 'Hortaliças', expiresAt: '2026-10-06', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p3', name: 'Manjericão fresco', quantity: 1, unit: 'maço', category: 'Hortaliças', expiresAt: '2026-09-23', urgent: true, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p4', name: 'Abóbora', quantity: 1, unit: 'kg', category: 'Hortaliças', expiresAt: '2026-09-29', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p5', name: 'Alho', quantity: 1, unit: 'cabeça', category: 'Hortaliças', expiresAt: '2026-10-13', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p6', name: 'Limão siciliano', quantity: 3, unit: 'unid', category: 'Hortaliças', expiresAt: '2026-09-29', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p7', name: 'Filé de salmão', quantity: 400, unit: 'g', category: 'Proteínas', expiresAt: '2026-09-27', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p8', name: 'Ovos', quantity: 8, unit: 'unid', category: 'Proteínas', expiresAt: '2026-10-13', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p9', name: 'Peito de frango', quantity: 600, unit: 'g', category: 'Proteínas', expiresAt: '2026-09-26', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p10', name: 'Queijo parmesão', quantity: 80, unit: 'g', category: 'Proteínas', expiresAt: '2026-11-22', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p11', name: 'Arroz arbório', quantity: 500, unit: 'g', category: 'Grãos & Massas', expiresAt: '2027-03-22', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p12', name: 'Tagliatelle', quantity: 250, unit: 'g', category: 'Grãos & Massas', expiresAt: '2027-01-22', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p13', name: 'Arroz branco', quantity: 1, unit: 'kg', category: 'Grãos & Massas', expiresAt: '2027-05-22', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p14', name: 'Farinha de trigo', quantity: 1, unit: 'kg', category: 'Grãos & Massas', expiresAt: '2027-02-22', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p15', name: 'Feijão preto', quantity: 500, unit: 'g', category: 'Grãos & Massas', expiresAt: '2027-07-22', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p16', name: 'Azeite extra virgem', quantity: 0.5, unit: 'l', category: 'Temperos & Outros', expiresAt: null, urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p17', name: 'Sal grosso', quantity: 1, unit: 'kg', category: 'Temperos & Outros', expiresAt: null, urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p18', name: 'Manteiga', quantity: 200, unit: 'g', category: 'Temperos & Outros', expiresAt: '2026-10-13', urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p19', name: 'Pimenta-do-reino', quantity: 50, unit: 'g', category: 'Temperos & Outros', expiresAt: null, urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
  { id: 'p20', name: 'Vinho branco seco', quantity: 1, unit: 'garrafa', category: 'Temperos & Outros', expiresAt: null, urgent: false, ownerId: DEMO_USER_ID, createdAt: now, updatedAt: now },
];

// ---------------------------------------------------------------------------
// Pantry events — consumption/discard history (US-004, US-005)
// ---------------------------------------------------------------------------

function pantryEvent(
  id: string,
  itemId: string,
  itemName: string,
  category: string,
  quantity: number,
  unit: string,
  type: PantryEvent['type'],
  dateOnly: string
): PantryEvent {
  return {
    id,
    ownerId: DEMO_USER_ID,
    itemId,
    itemName,
    category,
    quantity,
    unit,
    type,
    createdAt: `${dateOnly}T09:00:00.000Z`,
  };
}

/**
 * Historical consumption/discard log for the demo user, spread over the
 * last ~2-3 months (relative to "now" ≈ late Sept/Oct 2026 — see the `now`
 * constant and app clock) so US-004 (restock suggestions) and US-005 (waste
 * analysis) have real, non-empty demo data instead of needing the grader to
 * manually create history first.
 *
 * Restock candidates — three non-perishable items (`expiresAt: null` in
 * seedPantryItems) each consumed at a roughly regular interval:
 *  - Pimenta-do-reino (p19): every ~60 days → next due right around "today".
 *  - Azeite extra virgem (p16): every ~30 days → next due exactly "today".
 *  - Sal grosso (p17): every ~45 days → next due was a couple weeks ago
 *    (i.e. probably already running low/out), to show the "overdue" case.
 *
 * Waste-analysis candidates — a handful of "descartado" events across two
 * months (September and October 2026) so both an explicit `?month=2026-09`
 * query and the default "current month" behavior return real aggregates.
 */
export const seedPantryEvents: PantryEvent[] = [
  // Pimenta-do-reino — ~60-day interval.
  pantryEvent('pe1', 'p19', 'Pimenta-do-reino', 'Temperos & Outros', 50, 'g', 'consumido', '2026-04-24'),
  pantryEvent('pe2', 'p19', 'Pimenta-do-reino', 'Temperos & Outros', 50, 'g', 'consumido', '2026-06-23'),
  pantryEvent('pe3', 'p19', 'Pimenta-do-reino', 'Temperos & Outros', 50, 'g', 'consumido', '2026-08-22'),

  // Azeite extra virgem — ~30-day interval.
  pantryEvent('pe4', 'p16', 'Azeite extra virgem', 'Temperos & Outros', 0.5, 'l', 'consumido', '2026-07-24'),
  pantryEvent('pe5', 'p16', 'Azeite extra virgem', 'Temperos & Outros', 0.5, 'l', 'consumido', '2026-08-23'),
  pantryEvent('pe6', 'p16', 'Azeite extra virgem', 'Temperos & Outros', 0.5, 'l', 'consumido', '2026-09-22'),

  // Sal grosso — ~45-day interval.
  pantryEvent('pe7', 'p17', 'Sal grosso', 'Temperos & Outros', 1, 'kg', 'consumido', '2026-05-24'),
  pantryEvent('pe8', 'p17', 'Sal grosso', 'Temperos & Outros', 1, 'kg', 'consumido', '2026-07-08'),
  pantryEvent('pe9', 'p17', 'Sal grosso', 'Temperos & Outros', 1, 'kg', 'consumido', '2026-08-22'),

  // Discards — September 2026.
  pantryEvent('pe10', 'p1', 'Tomate', 'Hortaliças', 0.3, 'kg', 'descartado', '2026-09-10'),
  pantryEvent('pe11', 'p3', 'Manjericão fresco', 'Hortaliças', 1, 'maço', 'descartado', '2026-09-15'),

  // Discards — October 2026 (current month for the default waste-analysis view).
  pantryEvent('pe12', 'p7', 'Filé de salmão', 'Proteínas', 150, 'g', 'descartado', '2026-10-05'),
  pantryEvent('pe13', 'p9', 'Peito de frango', 'Proteínas', 200, 'g', 'descartado', '2026-10-12'),
  pantryEvent('pe14', 'p2', 'Cebola roxa', 'Hortaliças', 2, 'unid', 'descartado', '2026-10-18'),
];

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

/**
 * Fresh default profile for a brand-new account — used both to seed the demo
 * user (further customized below with rich restrictions/equipment) and, at
 * signup time, for every new signup (see profile.repository.ts's `ensure`).
 * A new user hasn't declared any restrictions yet and hasn't told us which
 * equipment they own, so restrictions start empty and every equipment item
 * starts inactive; preferences/dailyGoals get sensible generic defaults.
 */
export function createDefaultProfile(ownerId: string): Profile {
  return {
    id: `profile-${ownerId}`,
    ownerId,
    name: '',
    firstName: '',
    restrictions: [],
    skillLevel: 'Iniciante',
    equipment: [
      { id: 'e1', label: 'Forno', active: false },
      { id: 'e2', label: 'Air fryer', active: false },
      { id: 'e3', label: 'Panela de pressão', active: false },
      { id: 'e4', label: 'Batedeira', active: false },
      { id: 'e5', label: 'Processador', active: false },
      { id: 'e6', label: 'Fogão lento', active: false },
    ],
    preferences: {
      expiryNoticeDays: 3,
      syncDevices: true,
      autoBackup: 'Diário',
    },
    dailyGoals: {
      calories: 2000,
      protein: 75,
      carbs: 250,
      fat: 65,
      fiber: 25,
      sodium: 2300,
      sugar: 50,
    },
  };
}

export const seedProfile: Profile = {
  ...createDefaultProfile(DEMO_USER_ID),
  id: 'profile-1',
  name: 'Paulo Almeida',
  firstName: 'Paulo',
  avatarUrl: 'https://static.thenounproject.com/png/194335-200.png',
  restrictions: [
    { id: 'r1', label: 'Doença celíaca', kind: 'allergy', allergenKey: 'glúten', active: true },
    { id: 'r2', label: 'Intolerância à lactose', kind: 'allergy', allergenKey: 'leite', active: false },
    { id: 'r3', label: 'Diabetes', kind: 'diet', allergenKey: 'açúcar', active: true },
    { id: 'r4', label: 'Alergia a frutos do mar', kind: 'allergy', allergenKey: 'frutos do mar', active: false },
    { id: 'r5', label: 'Alergia a amendoim', kind: 'allergy', allergenKey: 'amendoim', active: false },
  ],
  skillLevel: 'Intermediário',
  equipment: [
    { id: 'e1', label: 'Forno', active: true },
    { id: 'e2', label: 'Air fryer', active: true },
    { id: 'e3', label: 'Panela de pressão', active: false },
    { id: 'e4', label: 'Batedeira', active: true },
    { id: 'e5', label: 'Processador', active: false },
    { id: 'e6', label: 'Fogão lento', active: false },
  ],
};

// ---------------------------------------------------------------------------
// Plan week
// ---------------------------------------------------------------------------

export const seedPlanDays: PlanDay[] = [
  { weekday: 'SEG', almoco: { recipeId: 'sopa-abobora-assada' }, jantar: { recipeId: null }, lanche: { recipeId: null } },
  { weekday: 'TER', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: null } },
  { weekday: 'QUA', almoco: { recipeId: null }, jantar: { recipeId: 'risoto-cogumelos' }, lanche: { recipeId: null } },
  { weekday: 'QUI', almoco: { recipeId: null }, jantar: { recipeId: 'sopa-abobora-assada' }, lanche: { recipeId: null } },
  { weekday: 'SEX', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: null } },
  { weekday: 'SÁB', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: null } },
  { weekday: 'DOM', almoco: { recipeId: 'risoto-cogumelos' }, jantar: { recipeId: null }, lanche: { recipeId: null } },
];

// ---------------------------------------------------------------------------
// Second full demo account (Maria) — a real, independently-usable test
// account with its own pantry/profile/plan, distinct from DEMO_USER_ID's, so
// two real accounts can follow each other (US-063) and both sides of every
// per-account feature (pantry, plan, profile) have real data to show, not
// just an empty new signup. Reuses USER_MARIA_ID/her two recipes, already
// seeded above for the feed/follow demo.
// ---------------------------------------------------------------------------

export const seedPantryItemsMaria: PantryItem[] = [
  { id: 'pm1', name: 'Banana', quantity: 6, unit: 'unid', category: 'Hortaliças', expiresAt: '2026-09-25', urgent: true, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm2', name: 'Aveia em flocos', quantity: 500, unit: 'g', category: 'Grãos & Massas', expiresAt: '2027-04-22', urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm3', name: 'Ovos', quantity: 12, unit: 'unid', category: 'Proteínas', expiresAt: '2026-10-15', urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm4', name: 'Queijo coalho', quantity: 180, unit: 'g', category: 'Proteínas', expiresAt: '2026-10-02', urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm5', name: 'Tomate', quantity: 0.8, unit: 'kg', category: 'Hortaliças', expiresAt: '2026-09-26', urgent: true, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm6', name: 'Goma de tapioca', quantity: 1, unit: 'kg', category: 'Grãos & Massas', expiresAt: '2027-06-22', urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm7', name: 'Canela em pó', quantity: 40, unit: 'g', category: 'Temperos & Outros', expiresAt: null, urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm8', name: 'Orégano', quantity: 30, unit: 'g', category: 'Temperos & Outros', expiresAt: null, urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm9', name: 'Leite', quantity: 1, unit: 'l', category: 'Proteínas', expiresAt: '2026-09-29', urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
  { id: 'pm10', name: 'Café em pó', quantity: 250, unit: 'g', category: 'Temperos & Outros', expiresAt: '2027-01-22', urgent: false, ownerId: USER_MARIA_ID, createdAt: now, updatedAt: now },
];

export const seedProfileMaria: Profile = {
  ...createDefaultProfile(USER_MARIA_ID),
  id: 'profile-maria',
  name: 'Maria Oliveira',
  firstName: 'Maria',
  avatarUrl: 'https://marketplace.canva.com/Exbbw/MAHBo0Exbbw/1/tl/canva-ilustra%C3%A7%C3%A3o-do-perfil-de-uma-mulher-MAHBo0Exbbw.png',
  skillLevel: 'Iniciante',
  equipment: [
    { id: 'e1', label: 'Forno', active: false },
    { id: 'e2', label: 'Air fryer', active: false },
    { id: 'e3', label: 'Panela de pressão', active: false },
    { id: 'e4', label: 'Batedeira', active: false },
    { id: 'e5', label: 'Processador', active: true },
    { id: 'e6', label: 'Fogão lento', active: false },
  ],
};

/**
 * US-063 — João previously had no seeded profile at all (only his 2 seed
 * recipes, created lazily by `profileRepository.ensure()` on first real
 * access). Now that avatars exist, he needs one explicitly — otherwise
 * `ensure()`'s generic default (no avatarUrl) would apply instead.
 */
export const seedProfileJoao: Profile = {
  ...createDefaultProfile(USER_JOAO_ID),
  id: 'profile-joao',
  name: 'João Pereira',
  firstName: 'João',
  avatarUrl: 'https://cdn-icons-png.flaticon.com/512/236/236831.png',
};

export const seedPlanDaysMaria: PlanDay[] = [
  { weekday: 'SEG', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: 'panqueca-de-aveia-banana' } },
  { weekday: 'TER', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: null } },
  { weekday: 'QUA', almoco: { recipeId: null }, jantar: { recipeId: 'tapioca-recheada-queijo-tomate' }, lanche: { recipeId: null } },
  { weekday: 'QUI', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: 'panqueca-de-aveia-banana' } },
  { weekday: 'SEX', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: null } },
  { weekday: 'SÁB', almoco: { recipeId: null }, jantar: { recipeId: 'tapioca-recheada-queijo-tomate' }, lanche: { recipeId: null } },
  { weekday: 'DOM', almoco: { recipeId: null }, jantar: { recipeId: null }, lanche: { recipeId: null } },
];

// ---------------------------------------------------------------------------
// Substitutions
// ---------------------------------------------------------------------------

export const seedSubstitutions: Record<string, Substitution[]> = {
  'queijo parmesão': [
    {
      name: 'Queijo grana padano',
      description: 'Mantém sabor e textura muito próximos',
      confidence: 'Alta confiança',
      ratio: 1,
      functionalNotes: 'Mesma função de finalização salgada e umami; derrete e gratina de forma semelhante.',
    },
    {
      name: 'Queijo pecorino',
      description: 'Sabor um pouco mais salgado e marcante',
      confidence: 'Confiança média',
      ratio: 0.8,
      functionalNotes: 'Reduza a quantidade em ~20% pois o sabor é mais intenso e mais salgado.',
    },
    {
      name: 'Levedura nutricional',
      description: 'Alternativa sem laticínios, sabor mais sutil',
      confidence: 'Confiança baixa',
      ratio: 0.5,
      functionalNotes: 'Não derrete como o queijo; use metade da quantidade para não dominar o sabor.',
    },
  ],
  'vinho branco seco': [
    {
      name: 'Caldo de legumes com limão',
      description: 'Substitui a acidez sem álcool',
      confidence: 'Alta confiança',
      ratio: 1,
      functionalNotes: 'Repõe o líquido de deglaceamento e parte da acidez do vinho.',
    },
    {
      name: 'Vinagre de maçã diluído',
      description: 'Acidez similar, sabor mais forte',
      confidence: 'Confiança média',
      ratio: 0.75,
      functionalNotes: 'Mais ácido que o vinho; use cerca de 3/4 da quantidade e complete com água.',
    },
  ],
  'farinha de rosca sem glúten': [
    {
      name: 'Farinha de amêndoas',
      description: 'Textura levemente mais úmida',
      confidence: 'Alta confiança',
      ratio: 1,
      functionalNotes: 'Mesma função de empanado/crosta; absorve um pouco mais de gordura.',
    },
    {
      name: 'Flocos de milho triturados',
      description: 'Fica mais crocante que o original',
      confidence: 'Confiança média',
      ratio: 1,
      functionalNotes: 'Boa função de crosta crocante; sabor mais neutro.',
    },
  ],
  manteiga: [
    {
      name: 'Óleo de coco',
      description: 'Alternativa vegetal sólida à temperatura ambiente',
      confidence: 'Alta confiança',
      ratio: 0.75,
      functionalNotes: 'Use cerca de 3/4 da quantidade; textura de gordura sólida semelhante em receitas assadas.',
    },
    {
      name: 'Margarina',
      description: 'Substituição direta em quase todas as receitas',
      confidence: 'Alta confiança',
      ratio: 1,
      functionalNotes: 'Função de gordura sólida equivalente; sabor levemente menos encorpado.',
    },
  ],
  açúcar: [
    {
      name: 'Mel',
      description: 'Adoçante líquido natural',
      confidence: 'Confiança média',
      ratio: 0.75,
      functionalNotes: 'Mais doce que o açúcar; use cerca de 3/4 da quantidade e reduza levemente o líquido da receita.',
    },
    {
      name: 'Adoçante culinário',
      description: 'Opção com menor impacto glicêmico',
      confidence: 'Confiança baixa',
      ratio: 0.3,
      functionalNotes: 'Alto poder adoçante; não cumpre a função estrutural do açúcar em massas e caramelos.',
    },
  ],
};

// ---------------------------------------------------------------------------
// Household measures & ingredient densities (US-038/US-039)
// ---------------------------------------------------------------------------

export const seedHouseholdMeasures: HouseholdMeasure[] = [
  { measureName: 'xícara', standardEquivalentMl: 240 },
  { measureName: 'xícara de chá', standardEquivalentMl: 240 },
  { measureName: 'xícara de café', standardEquivalentMl: 50 },
  { measureName: 'colher de sopa', standardEquivalentMl: 15 },
  { measureName: 'colher de chá', standardEquivalentMl: 5 },
  { measureName: 'copo americano', standardEquivalentMl: 190 },
];

export const seedIngredientDensities: IngredientDensity[] = [
  { ingredient: 'água', gramsPerMl: 1.0 },
  { ingredient: 'leite', gramsPerMl: 1.03 },
  { ingredient: 'óleo', gramsPerMl: 0.92 },
  { ingredient: 'azeite', gramsPerMl: 0.92 },
  { ingredient: 'azeite extra virgem', gramsPerMl: 0.92 },
  { ingredient: 'açúcar', gramsPerMl: 0.85 },
  { ingredient: 'farinha de trigo', gramsPerMl: 0.53 },
  { ingredient: 'manteiga', gramsPerMl: 0.96 },
  { ingredient: 'arroz', gramsPerMl: 0.85 },
  { ingredient: 'sal', gramsPerMl: 1.2 },
  { ingredient: 'mel', gramsPerMl: 1.42 },
];

// ---------------------------------------------------------------------------
// TACO-style nutrition table (per 100g)
// ---------------------------------------------------------------------------

export const seedNutritionTable: NutritionPer100g[] = [
  { ingredient: 'arroz arbório', calories: 130, protein: 2.7, carbs: 28.6, fat: 0.3, fiber: 0.4, sodium: 1, sugar: 0.1 },
  { ingredient: 'cogumelos frescos', calories: 22, protein: 3.1, carbs: 3.3, fat: 0.3, fiber: 1, sodium: 5, sugar: 2 },
  { ingredient: 'caldo de legumes', calories: 8, protein: 0.3, carbs: 1.5, fat: 0.1, fiber: 0.1, sodium: 350, sugar: 0.5 },
  { ingredient: 'queijo parmesão', calories: 392, protein: 35.8, carbs: 3.2, fat: 25.8, fiber: 0, sodium: 1500, sugar: 0.9 },
  { ingredient: 'cebola roxa', calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1, fiber: 1.7, sodium: 4, sugar: 4.2 },
  { ingredient: 'manjericão fresco', calories: 23, protein: 3.2, carbs: 2.7, fat: 0.6, fiber: 1.6, sodium: 4, sugar: 0.3 },
  { ingredient: 'vinho branco seco', calories: 82, protein: 0.1, carbs: 2.6, fat: 0, fiber: 0, sodium: 5, sugar: 1 },
  { ingredient: 'filé de salmão', calories: 208, protein: 20.4, carbs: 0, fat: 13, fiber: 0, sodium: 59, sugar: 0 },
  { ingredient: 'ervas frescas (salsa, endro)', calories: 36, protein: 3, carbs: 6.3, fat: 0.8, fiber: 3.3, sodium: 56, sugar: 0.9 },
  { ingredient: 'azeite extra virgem', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, sodium: 2, sugar: 0 },
  { ingredient: 'farinha de rosca sem glúten', calories: 390, protein: 6, carbs: 80, fat: 3, fiber: 2, sodium: 600, sugar: 3 },
  { ingredient: 'limão siciliano', calories: 29, protein: 1.1, carbs: 9.3, fat: 0.3, fiber: 2.8, sodium: 2, sugar: 2.5 },
  { ingredient: 'sal e pimenta', calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 38700, sugar: 0 },
  { ingredient: 'tagliatelle', calories: 131, protein: 5, carbs: 25, fat: 1.1, fiber: 1.8, sodium: 6, sugar: 0.6 },
  { ingredient: 'manteiga', calories: 717, protein: 0.9, carbs: 0.1, fat: 81, fiber: 0, sodium: 11, sugar: 0.1 },
  { ingredient: 'pimenta-do-reino', calories: 251, protein: 10.4, carbs: 64, fat: 3.3, fiber: 25, sodium: 20, sugar: 0.6 },
  { ingredient: 'maçã', calories: 52, protein: 0.3, carbs: 14, fat: 0.2, fiber: 2.4, sodium: 1, sugar: 10 },
  { ingredient: 'açúcar', calories: 387, protein: 0, carbs: 100, fat: 0, fiber: 0, sodium: 1, sugar: 100 },
  { ingredient: 'massa folhada', calories: 558, protein: 7, carbs: 45, fat: 40, fiber: 2, sodium: 400, sugar: 2 },
  { ingredient: 'canela em pó', calories: 247, protein: 4, carbs: 81, fat: 1.2, fiber: 53, sodium: 10, sugar: 2.2 },
  { ingredient: 'fermento em pó', calories: 53, protein: 0, carbs: 28, fat: 0, fiber: 0, sodium: 10600, sugar: 0 },
  { ingredient: 'abóbora', calories: 26, protein: 1, carbs: 6.5, fat: 0.1, fiber: 0.5, sodium: 1, sugar: 2.8 },
  { ingredient: 'azeite', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, sodium: 2, sugar: 0 },
  // Added for the Sprint 2 seed recipes (caprese, frango grelhado, feijoada,
  // bolo de cenoura, bananas flambadas, ovos escalfados).
  { ingredient: 'tomate', calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2, fiber: 1.2, sodium: 5, sugar: 2.6 },
  { ingredient: 'mussarela de búfala', calories: 280, protein: 18, carbs: 3.1, fat: 22, fiber: 0, sodium: 350, sugar: 1 },
  { ingredient: 'peito de frango', calories: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0, sodium: 74, sugar: 0 },
  { ingredient: 'limão', calories: 29, protein: 1.1, carbs: 9.3, fat: 0.3, fiber: 2.8, sodium: 2, sugar: 2.5 },
  { ingredient: 'alho', calories: 149, protein: 6.4, carbs: 33, fat: 0.5, fiber: 2.1, sodium: 17, sugar: 1 },
  { ingredient: 'abobrinha', calories: 17, protein: 1.2, carbs: 3.1, fat: 0.3, fiber: 1, sodium: 8, sugar: 2.5 },
  { ingredient: 'cenoura', calories: 41, protein: 0.9, carbs: 10, fat: 0.2, fiber: 2.8, sodium: 69, sugar: 4.7 },
  { ingredient: 'feijão preto', calories: 132, protein: 8.9, carbs: 24, fat: 0.5, fiber: 8.7, sodium: 2, sugar: 0.3 },
  { ingredient: 'linguiça calabresa', calories: 320, protein: 15, carbs: 2, fat: 28, fiber: 0, sodium: 980, sugar: 0.5 },
  { ingredient: 'costelinha de porco', calories: 277, protein: 19, carbs: 0, fat: 22, fiber: 0, sodium: 60, sugar: 0 },
  { ingredient: 'cebola', calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1, fiber: 1.7, sodium: 4, sugar: 4.2 },
  { ingredient: 'louro', calories: 313, protein: 7.6, carbs: 75, fat: 8.4, fiber: 26, sodium: 23, sugar: 0 },
  { ingredient: 'leite condensado', calories: 321, protein: 7.9, carbs: 54, fat: 8.7, fiber: 0, sodium: 127, sugar: 54 },
  { ingredient: 'achocolatado em pó', calories: 376, protein: 4.9, carbs: 82, fat: 4.6, fiber: 4, sodium: 180, sugar: 70 },
  { ingredient: 'banana', calories: 89, protein: 1.1, carbs: 23, fat: 0.3, fiber: 2.6, sodium: 1, sugar: 12 },
  { ingredient: 'rum', calories: 231, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 1, sugar: 0 },
  { ingredient: 'sorvete de baunilha', calories: 207, protein: 3.5, carbs: 24, fat: 11, fiber: 0, sodium: 80, sugar: 21 },
  { ingredient: 'pão', calories: 265, protein: 9, carbs: 49, fat: 3.2, fiber: 2.7, sodium: 490, sugar: 5 },
  { ingredient: 'abacate', calories: 160, protein: 2, carbs: 8.5, fat: 14.7, fiber: 6.7, sodium: 7, sugar: 0.7 },
  { ingredient: 'vinagre', calories: 18, protein: 0, carbs: 0.4, fat: 0, fiber: 0, sodium: 2, sugar: 0.2 },
];
