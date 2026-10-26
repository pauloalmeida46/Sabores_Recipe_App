import { store } from '../../db/store';
import { normalizeText } from '../../utils/normalize';
import { CollaborativeTagVote } from './collaborative-tags.types';

/** `store.collaborativeTags` is keyed by `${recipeId}::${normalizeText(tag)}` (see store.ts). */
function key(recipeId: string, tag: string): string {
  return `${recipeId}::${normalizeText(tag)}`;
}

export const collaborativeTagsRepository = {
  /** All votes for one normalized tag on one recipe. */
  votesFor(recipeId: string, tag: string): CollaborativeTagVote[] {
    return store.collaborativeTags.get(key(recipeId, tag)) ?? [];
  },

  hasVoted(recipeId: string, tag: string, userId: string): boolean {
    return this.votesFor(recipeId, tag).some((v) => v.userId === userId);
  },

  /** Idempotent — adding the same user's vote for the same normalized tag twice is a no-op. */
  addVote(recipeId: string, tag: string, userId: string): void {
    const k = key(recipeId, tag);
    const votes = store.collaborativeTags.get(k) ?? [];
    if (votes.some((v) => v.userId === userId)) return;
    votes.push({ userId, createdAt: new Date().toISOString() });
    store.collaborativeTags.set(k, votes);
  },

  /**
   * Every distinct (normalized) tag suggested for this recipe, with its raw
   * vote list — reputation is computed live by the service, not here.
   */
  listForRecipe(recipeId: string): Array<{ tag: string; votes: CollaborativeTagVote[] }> {
    const prefix = `${recipeId}::`;
    const result: Array<{ tag: string; votes: CollaborativeTagVote[] }> = [];
    for (const [k, votes] of store.collaborativeTags) {
      if (!k.startsWith(prefix)) continue;
      result.push({ tag: k.slice(prefix.length), votes });
    }
    return result;
  },
};
