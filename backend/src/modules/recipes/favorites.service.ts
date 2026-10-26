import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { favoritesRepository } from './favorites.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { RecipeWithSafety } from './recipes.types';

export const favoritesService = {
  /** Full `RecipeWithSafety[]` (not just ids) so the later list screen can render straight off this. */
  list(ownerId: string): RecipeWithSafety[] {
    const favoriteIds = new Set(favoritesRepository.list(ownerId));
    const recipes = recipesRepository.list().filter((r) => favoriteIds.has(r.id));
    return attachSafetyToMany(recipes, ownerId);
  },

  /** Idempotent add/remove — PUT .../favorite { favorite: true|false }. */
  setFavorite(ownerId: string, recipeId: string, favorite: boolean): void {
    if (!recipesRepository.findById(recipeId)) {
      throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    }
    if (favorite) favoritesRepository.add(ownerId, recipeId);
    else favoritesRepository.remove(ownerId, recipeId);
  },
};
