/**
 * Applying a substitution to one recipe ingredient (US-041 AC3).
 * Returns a recomputed ingredient list without mutating the stored recipe.
 */
import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { substitutionsService } from '../substitutions/substitutions.service';
import { substitutionsRepository } from '../substitutions/substitutions.repository';
import { usageContextRepository } from './usage-context.repository';
import { RecipeIngredient } from './recipes.types';

export const applySubstitutionService = {
  /**
   * `ownerId` is optional — this route has no auth requirement (see
   * recipes.routes.ts), so an anonymous call just skips recording usage
   * context (US-056). When present, upserts/replaces this ingredient's
   * entry in the account's "last used substitutions" for this recipe.
   */
  apply(recipeId: string, ingredientId: string, substitutionName: string, ownerId?: string): RecipeIngredient[] {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    const ingredient = recipe.ingredients.find((i) => i.id === ingredientId);
    if (!ingredient) throw AppError.notFound(`Ingrediente ${ingredientId} não encontrado na receita ${recipeId}.`);

    const substitution = substitutionsService.findRatio(ingredient.name, substitutionName);
    if (!substitution) {
      throw AppError.notFound(
        `Substituição "${substitutionName}" não encontrada para o ingrediente "${ingredient.name}".`
      );
    }

    if (ownerId) {
      usageContextRepository.upsertSubstitution(ownerId, recipeId, {
        ingredientId,
        ingredientName: ingredient.name,
        substitutionName: substitution.name,
      });
      // US-043 — append-only log (distinct from usageContextRepository's
      // "last used per recipe" above): this one is read back by ingredient
      // name across ALL recipes, to resurface the same choice next time.
      substitutionsRepository.recordHistory(ownerId, {
        ingredientName: ingredient.name,
        substitutionName: substitution.name,
        recipeId,
        appliedAt: new Date().toISOString(),
      });
    }

    return recipe.ingredients.map((i) =>
      i.id === ingredientId
        ? { ...i, name: substitution.name, quantity: Math.round(i.quantity * substitution.ratio * 100) / 100, note: `Substituído de "${ingredient.name}" (${substitution.confidence})` }
        : { ...i }
    );
  },
};
