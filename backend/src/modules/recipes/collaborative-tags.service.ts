/**
 * US-052 (RF91-92) — "Atribuir tags colaborativas a receitas": any account
 * may suggest a tag for a recipe it did NOT create; each suggestion is one
 * vote (one per user per normalized tag text, idempotent); a tag only
 * becomes publicly visible once enough reputable votes back it.
 */
import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { collaborativeTagsRepository } from './collaborative-tags.repository';

export interface VisibleCollaborativeTag {
  tag: string;
  votes: number;
}

/**
 * Deliberately simplified reputation proxy (no separate reputation ledger):
 * 1 point baseline + 1 extra point per 5 recipes the account has ever rated,
 * capped at 5. Rewards accounts that have engaged with the catalog (and are
 * therefore more likely to tag consistently) without building a whole
 * separate scoring system for it. Computed LIVE at read time (never
 * snapshotted per vote), so it stays accurate if the voter's own rating
 * count changes later.
 */
function reputation(userId: string): number {
  const ratingsGiven = recipesRepository.countRatingsByUser(userId);
  return Math.min(5, 1 + Math.floor(ratingsGiven / 5));
}

// Visibility threshold (AC: "nunca exibir publicamente uma tag com poucos
// votos ou baixa reputação agregada"): a tag needs at least 2 distinct
// voters AND a combined reputation of at least 3 points. Two voters alone
// (e.g. two brand-new accounts, reputation 1 each = 2) isn't quite enough;
// either a third voter or one more-reputable voter tips it over. Hidden
// tags are simply omitted below — never flagged as "hidden" to the client.
const MIN_VOTERS = 2;
const MIN_TOTAL_REPUTATION = 3;

export const collaborativeTagsService = {
  /** One vote per user per normalized tag text — idempotent, and never on your own recipe. */
  voteTag(recipeId: string, userId: string, rawTag: string): void {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    if (recipe.createdByUserId === userId) {
      throw AppError.badRequest('Você não pode sugerir tags para as suas próprias receitas.');
    }
    const tag = rawTag.trim();
    if (!tag) throw AppError.badRequest('A tag não pode ser vazia.');
    collaborativeTagsRepository.addVote(recipeId, tag, userId);
  },

  /** Only tags meeting the visibility threshold — hidden ones are simply absent, not flagged. */
  listVisibleTags(recipeId: string): VisibleCollaborativeTag[] {
    return collaborativeTagsRepository
      .listForRecipe(recipeId)
      .map(({ tag, votes }) => ({
        tag,
        voterCount: votes.length,
        totalReputation: votes.reduce((sum, v) => sum + reputation(v.userId), 0),
      }))
      .filter((t) => t.voterCount >= MIN_VOTERS && t.totalReputation >= MIN_TOTAL_REPUTATION)
      .map((t) => ({ tag: t.tag, votes: t.voterCount }));
  },
};
