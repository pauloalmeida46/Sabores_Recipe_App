/**
 * US-060 (RF105-106) — dynamic/overridable per-serving cost estimate.
 *
 * IMPORTANT, same honesty convention as this codebase's other mocked
 * integrations (see utils/mockPrices.ts's own doc comment): there is no real
 * public grocery-pricing API/key available in this environment. Every price
 * here is either an explicit per-account override (`customIngredientPrices`)
 * or a FLAT, per-ingredient mock price bucketed by category (not
 * quantity/weight-aware) — the exact same simplification
 * pantry-insights.service.ts's waste-analysis estimate already discloses.
 */
import { AppError } from '../../utils/AppError';
import { DEFAULT_CATEGORY_PRICE, MOCK_CATEGORY_PRICES } from '../../utils/mockPrices';
import { categorizeIngredientDetailed } from '../../utils/ingredientCategorizer';
import { shoppinglistRepository } from '../shoppinglist/shoppinglist.repository';
import { recipesRepository } from './recipes.repository';

export interface RecipeCostEstimate {
  recipeId: string;
  servings: number;
  costPerServing: number;
  totalCost: number;
  /** False when any ingredient's price came from the fully-generic DEFAULT_CATEGORY_PRICE fallback (AC3). */
  complete: boolean;
  incompleteFor: string[];
}

export const costEstimateService = {
  estimate(recipeId: string, ownerId?: string): RecipeCostEstimate {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    let totalCost = 0;
    const incompleteFor: string[] = [];

    for (const ingredient of recipe.ingredients) {
      const custom = ownerId ? shoppinglistRepository.getCustomPrice(ownerId, ingredient.name) : undefined;
      if (custom !== undefined) {
        totalCost += custom;
        continue;
      }
      const { category, matched } = categorizeIngredientDetailed(ingredient.name);
      if (matched) {
        totalCost += MOCK_CATEGORY_PRICES[category] ?? DEFAULT_CATEGORY_PRICE;
      } else {
        totalCost += DEFAULT_CATEGORY_PRICE;
        incompleteFor.push(ingredient.name);
      }
    }

    const servings = recipe.servings || 1;
    return {
      recipeId: recipe.id,
      servings: recipe.servings,
      costPerServing: Math.round((totalCost / servings) * 100) / 100,
      totalCost: Math.round(totalCost * 100) / 100,
      complete: incompleteFor.length === 0,
      incompleteFor,
    };
  },
};
