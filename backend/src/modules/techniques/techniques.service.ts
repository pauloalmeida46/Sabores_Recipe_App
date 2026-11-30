/**
 * Technique library service (US-069): listing, detail-with-recipes, and the
 * 404 case the AC calls out explicitly ("informar quando a técnica buscada
 * não existir").
 */
import { AppError } from '../../utils/AppError';
import { techniquesRepository } from './techniques.repository';
import { recipesRepository } from '../recipes/recipes.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { Technique } from './techniques.types';
import { RecipeWithSafety } from '../recipes/recipes.types';

export interface TechniqueWithRecipes extends Technique {
  recipeIds: string[];
  recipes: RecipeWithSafety[];
}

export const techniquesService = {
  list(): Technique[] {
    return techniquesRepository.list();
  },

  getById(id: string, ownerId?: string): TechniqueWithRecipes {
    const technique = techniquesRepository.findById(id);
    if (!technique) {
      throw AppError.notFound(`Técnica "${id}" não encontrada.`);
    }
    const recipes = recipesRepository.listByOwner(ownerId).filter((r) => r.techniques.includes(technique.id));
    return {
      ...technique,
      recipeIds: recipes.map((r) => r.id),
      recipes: attachSafetyToMany(recipes, ownerId),
    };
  },
};
