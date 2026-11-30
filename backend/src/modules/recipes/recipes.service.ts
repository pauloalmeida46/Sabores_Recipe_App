import { AppError } from '../../utils/AppError';
import { attachSafety, attachSafetyToMany, canViewRecipe } from '../safety/safety.service';
import { recipesRepository } from './recipes.repository';
import { recipeCreateSchema, validateRecipeStructure } from './recipes.validation';
import { Recipe, RecipeWithSafety } from './recipes.types';
import { planRepository } from '../plan/plan.repository';
import { timersRepository } from '../timers/timers.repository';
import { uploadsService } from '../uploads/uploads.service';

/** Loads a recipe and ensures `userId` created it — the rule for editing and deleting. */
function findOwnedRecipe(id: string, userId: string): Recipe {
  const recipe = recipesRepository.findById(id);
  // US-065 — a PRIVATE recipe not owned by the requester 404s (not 403) so
  // its existence isn't leaked either, same convention as a non-owned pantry
  // item (see pantry.service.ts). A PUBLIC recipe not owned by the requester
  // keeps the pre-existing 403 below — unchanged by this feature (shared
  // catalog: everyone can see it, only its creator can edit/delete it).
  if (!recipe || !canViewRecipe(recipe, userId)) {
    throw AppError.notFound(`Receita ${id} não encontrada.`);
  }
  if (recipe.createdByUserId !== userId) {
    throw AppError.forbidden('Você só pode editar ou excluir receitas criadas por você.');
  }
  return recipe;
}

export const recipesService = {
  list(ownerId?: string): RecipeWithSafety[] {
    return attachSafetyToMany(recipesRepository.listByOwner(ownerId), ownerId);
  },

  getById(id: string, ownerId?: string): RecipeWithSafety {
    const recipe = recipesRepository.findById(id);
    // US-065 — a private recipe not owned by the requester 404s exactly like
    // a nonexistent one, so a non-owner can't tell the difference.
    if (!recipe || !canViewRecipe(recipe, ownerId)) {
      throw AppError.notFound(`Receita ${id} não encontrada.`);
    }
    return attachSafety(recipe, ownerId);
  },

  create(rawInput: unknown, createdByUserId: string): RecipeWithSafety {
    const parsed = recipeCreateSchema.parse(rawInput);
    const input = validateRecipeStructure(parsed);
    const recipe = recipesRepository.create(input, createdByUserId);
    return attachSafety(recipe, createdByUserId);
  },

  update(id: string, rawInput: unknown, userId: string): RecipeWithSafety {
    const existing = findOwnedRecipe(id, userId);
    const parsed = recipeCreateSchema.parse(rawInput);
    const input = validateRecipeStructure(parsed);
    const recipe = recipesRepository.replace(id, input);
    if (!recipe) throw AppError.notFound(`Receita ${id} não encontrada.`);
    if (existing.imageUrl && existing.imageUrl !== recipe.imageUrl) {
      uploadsService.deleteImage(existing.imageUrl);
    }
    return attachSafety(recipe, userId);
  },

  remove(id: string, userId: string): void {
    const recipe = findOwnedRecipe(id, userId);
    recipesRepository.remove(id);
    // Don't leave dangling references to the deleted recipe behind.
    recipesRepository.removeVariantsOf(id);
    planRepository.clearRecipe(id);
    timersRepository.removeByRecipe(id);
    if (recipe.imageUrl) uploadsService.deleteImage(recipe.imageUrl);
  },

  trackUse(id: string, ownerId?: string): RecipeWithSafety {
    // US-065 — checked BEFORE mutating usageCount: a non-owner must not be
    // able to probe a private recipe's existence (or its content, via the
    // attachSafety response below) through this route either.
    const existing = recipesRepository.findById(id);
    if (!existing || !canViewRecipe(existing, ownerId)) {
      throw AppError.notFound(`Receita ${id} não encontrada.`);
    }
    const recipe = recipesRepository.trackUse(id);
    if (!recipe) throw AppError.notFound(`Receita ${id} não encontrada.`);
    return attachSafety(recipe, ownerId);
  },
};
