import { store } from '../../db/store';
import { RecipeNote } from './recipes.types';

export interface RecipeNoteCreateInput {
  ownerId: string;
  recipeId: string;
  text: string;
}

/**
 * Private per-account recipe notes (US-049, RF87). Never shared between
 * accounts — every lookup here is either by id (ownership checked by the
 * caller, same pattern as pantry.service.ts) or pre-filtered by ownerId.
 */
export const notesRepository = {
  create(input: RecipeNoteCreateInput): RecipeNote {
    const now = new Date().toISOString();
    const note: RecipeNote = {
      id: crypto.randomUUID(),
      ownerId: input.ownerId,
      recipeId: input.recipeId,
      text: input.text,
      createdAt: now,
      updatedAt: now,
    };
    store.recipeNotes.set(note.id, note);
    return note;
  },

  findById(id: string): RecipeNote | undefined {
    return store.recipeNotes.get(id);
  },

  /** This account's own notes for one recipe, oldest-first. */
  listByOwnerAndRecipe(ownerId: string, recipeId: string): RecipeNote[] {
    return Array.from(store.recipeNotes.values())
      .filter((n) => n.ownerId === ownerId && n.recipeId === recipeId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  update(id: string, text: string): RecipeNote | undefined {
    const existing = store.recipeNotes.get(id);
    if (!existing) return undefined;
    const updated: RecipeNote = { ...existing, text, updatedAt: new Date().toISOString() };
    store.recipeNotes.set(id, updated);
    return updated;
  },

  remove(id: string): void {
    store.recipeNotes.delete(id);
  },
};
