import { store } from '../../db/store';
import { Collection, CollectionPatchInput, CollectionShareLink } from './collections.types';

/** US-053 — share links expire 7 days after they're generated (documented, fixed window — no renewal flow). */
export const SHARE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const collectionsRepository = {
  listByOwner(ownerId: string): Collection[] {
    return Array.from(store.collections.values()).filter((c) => c.ownerId === ownerId);
  },

  findById(id: string): Collection | undefined {
    return store.collections.get(id);
  },

  create(ownerId: string, name: string): Collection {
    const now = new Date().toISOString();
    const collection: Collection = {
      id: crypto.randomUUID(),
      ownerId,
      name,
      recipeIds: [],
      createdAt: now,
      updatedAt: now,
    };
    store.collections.set(collection.id, collection);
    return collection;
  },

  patch(id: string, input: CollectionPatchInput): Collection | undefined {
    const collection = store.collections.get(id);
    if (!collection) return undefined;
    if (input.name !== undefined) collection.name = input.name;
    // Full replace — the caller (service) is responsible for merging if it
    // only wants to add/remove one id (see addRecipe/removeRecipe below).
    if (input.recipeIds !== undefined) collection.recipeIds = input.recipeIds;
    collection.updatedAt = new Date().toISOString();
    return collection;
  },

  remove(id: string): boolean {
    store.collectionShareLinks.forEach((link, token) => {
      if (link.collectionId === id) store.collectionShareLinks.delete(token);
    });
    return store.collections.delete(id);
  },

  /** Array-inclusion membership — adding the same recipe twice is a no-op; a recipe can be in any number of OTHER collections already. */
  addRecipe(id: string, recipeId: string): Collection | undefined {
    const collection = store.collections.get(id);
    if (!collection) return undefined;
    if (!collection.recipeIds.includes(recipeId)) collection.recipeIds.push(recipeId);
    collection.updatedAt = new Date().toISOString();
    return collection;
  },

  removeRecipe(id: string, recipeId: string): Collection | undefined {
    const collection = store.collections.get(id);
    if (!collection) return undefined;
    collection.recipeIds = collection.recipeIds.filter((r) => r !== recipeId);
    collection.updatedAt = new Date().toISOString();
    return collection;
  },

  createShareLink(collectionId: string): CollectionShareLink {
    const link: CollectionShareLink = {
      token: crypto.randomUUID(),
      collectionId,
      expiresAt: new Date(Date.now() + SHARE_LINK_TTL_MS).toISOString(),
    };
    store.collectionShareLinks.set(link.token, link);
    return link;
  },

  findShareLink(token: string): CollectionShareLink | undefined {
    return store.collectionShareLinks.get(token);
  },
};
