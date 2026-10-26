/**
 * US-049 (RF87) — private per-account notes on a recipe. Add/edit/delete,
 * never visible to anyone but their owner. Ownership is checked the same
 * way pantry.service.ts checks pantry item ownership: look it up by id,
 * 404 (not 403 — never reveal that a note exists under a different account)
 * if it isn't the requester's.
 */
import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { notesRepository } from './notes.repository';
import { RecipeNote } from './recipes.types';

export const notesService = {
  list(ownerId: string, recipeId: string): RecipeNote[] {
    if (!recipesRepository.findById(recipeId)) {
      throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    }
    return notesRepository.listByOwnerAndRecipe(ownerId, recipeId);
  },

  create(ownerId: string, recipeId: string, text: string): RecipeNote {
    if (!recipesRepository.findById(recipeId)) {
      throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    }
    const trimmed = text.trim();
    if (!trimmed) throw AppError.badRequest('O texto da anotação é obrigatório.');
    return notesRepository.create({ ownerId, recipeId, text: trimmed });
  },

  update(ownerId: string, noteId: string, text: string): RecipeNote {
    const existing = notesRepository.findById(noteId);
    if (!existing || existing.ownerId !== ownerId) {
      throw AppError.notFound(`Anotação ${noteId} não encontrada.`);
    }
    const trimmed = text.trim();
    if (!trimmed) throw AppError.badRequest('O texto da anotação é obrigatório.');
    const updated = notesRepository.update(noteId, trimmed);
    if (!updated) throw AppError.notFound(`Anotação ${noteId} não encontrada.`);
    return updated;
  },

  remove(ownerId: string, noteId: string): void {
    const existing = notesRepository.findById(noteId);
    if (!existing || existing.ownerId !== ownerId) {
      throw AppError.notFound(`Anotação ${noteId} não encontrada.`);
    }
    notesRepository.remove(noteId);
  },
};
