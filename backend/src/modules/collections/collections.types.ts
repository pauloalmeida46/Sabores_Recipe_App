/**
 * US-053 (RF93-94) — "Organizar receitas em coleções/pastas temáticas".
 * A recipe naturally belongs to multiple collections at once for free, since
 * membership is just array-inclusion of its id in each collection's
 * `recipeIds` — nothing stops the same id appearing in several collections.
 */
export interface Collection {
  id: string;
  ownerId: string;
  name: string;
  recipeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CollectionPatchInput {
  name?: string;
  recipeIds?: string[];
}

/** A temporary link generated to share a whole collection (read-only, no auth needed to open it). */
export interface CollectionShareLink {
  token: string;
  collectionId: string;
  expiresAt: string;
}
