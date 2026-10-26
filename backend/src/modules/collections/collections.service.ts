import { AppError } from '../../utils/AppError';
import { recipesRepository } from '../recipes/recipes.repository';
import { attachSafetyToMany } from '../safety/safety.service';
import { RecipeWithSafety } from '../recipes/recipes.types';
import { collectionsRepository } from './collections.repository';
import { Collection, CollectionPatchInput } from './collections.types';

/** Loads a collection and ensures `ownerId` owns it — same pattern as recipes.service.ts's `findOwnedRecipe`. */
function findOwnedCollection(id: string, ownerId: string): Collection {
  const collection = collectionsRepository.findById(id);
  if (!collection) throw AppError.notFound(`Coleção ${id} não encontrada.`);
  if (collection.ownerId !== ownerId) {
    throw AppError.forbidden('Você só pode gerenciar coleções criadas por você.');
  }
  return collection;
}

export const collectionsService = {
  list(ownerId: string): Collection[] {
    return collectionsRepository.listByOwner(ownerId);
  },

  create(ownerId: string, name: string): Collection {
    if (!name.trim()) throw AppError.badRequest('O nome da coleção é obrigatório.');
    return collectionsRepository.create(ownerId, name.trim());
  },

  patch(ownerId: string, id: string, input: CollectionPatchInput): Collection {
    findOwnedCollection(id, ownerId);
    return collectionsRepository.patch(id, input)!;
  },

  remove(ownerId: string, id: string): void {
    findOwnedCollection(id, ownerId);
    collectionsRepository.remove(id);
  },

  addRecipe(ownerId: string, id: string, recipeId: string): Collection {
    findOwnedCollection(id, ownerId);
    if (!recipesRepository.findById(recipeId)) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    return collectionsRepository.addRecipe(id, recipeId)!;
  },

  removeRecipe(ownerId: string, id: string, recipeId: string): Collection {
    findOwnedCollection(id, ownerId);
    return collectionsRepository.removeRecipe(id, recipeId)!;
  },

  /** Generates a temporary share link, returning the token and when it expires (AC2). */
  share(ownerId: string, id: string): { token: string; expiresAt: string } {
    findOwnedCollection(id, ownerId);
    const link = collectionsRepository.createShareLink(id);
    return { token: link.token, expiresAt: link.expiresAt };
  },

  /**
   * US-053 AC3 — "informar quando o link expirou": an unknown token and an
   * expired one are deliberately distinguished (not collapsed into one
   * generic 404), per the task's explicit call-out.
   */
  getShared(token: string): { collection: { name: string }; recipes: RecipeWithSafety[] } {
    const link = collectionsRepository.findShareLink(token);
    if (!link) throw AppError.notFound('Link inválido — esta coleção não existe ou nunca foi compartilhada.');
    if (new Date(link.expiresAt).getTime() < Date.now()) {
      throw AppError.badRequest('Este link de coleção compartilhada expirou. Peça um novo link a quem compartilhou.');
    }
    const collection = collectionsRepository.findById(link.collectionId);
    if (!collection) throw AppError.notFound('Link inválido — esta coleção não existe mais.');
    const recipes = collection.recipeIds
      .map((id) => recipesRepository.findById(id))
      .filter((r): r is NonNullable<typeof r> => !!r);
    // Public read — no `ownerId`, same as any other unauthenticated recipe read.
    return { collection: { name: collection.name }, recipes: attachSafetyToMany(recipes) };
  },
};
