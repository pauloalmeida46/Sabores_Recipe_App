/**
 * US-051 (RF90) — "Receber recomendações sociais de receitas".
 *
 * CRITICAL CONSTRAINT: the actual collaborative-filtering/similarity math
 * must run on the DEVICE, not here (see
 * app/frontend/src/utils/socialRecommendations.ts). This backend module's
 * only job is to expose just enough ANONYMIZED aggregate data for the
 * device to compute similarity itself — never a userId, name or any other
 * direct identifier, only the profile attributes needed for similarity plus
 * the star rating.
 *
 * Anonymization choice: age is never sent raw. Each rater's age is bucketed
 * server-side into one of five coarse bands before it ever leaves the
 * server, so the client can match "same age range" without ever learning
 * (or being able to reconstruct) anyone's exact age.
 */
import { recipesRepository } from './recipes.repository';
import { profileRepository } from '../profile/profile.repository';
import { socialRepository } from '../social/social.repository';
import { normalizeText } from '../../utils/normalize';

export interface AnonymizedRater {
  ageBand: string;
  region: string | null;
  restrictionKeys: string[];
  stars: number;
}

export interface CommunityRecipeRatings {
  recipeId: string;
  raters: AnonymizedRater[];
}

/**
 * Coarse age buckets (documented anonymization choice — see module doc
 * comment above). Ages below 18 fall into the bottom bucket rather than
 * getting their own band: this is a deliberate simplification since the app
 * has no dedicated "menor de idade" handling elsewhere, not a precise
 * demographic model.
 */
function deriveAgeBand(age: number): string {
  if (age <= 25) return '18-25';
  if (age <= 35) return '26-35';
  if (age <= 45) return '36-45';
  if (age <= 60) return '46-60';
  return '60+';
}

/** This account's active restriction identifiers — prefers the allergen key (stable, shared vocabulary); falls back to the normalized label for a restriction with none. */
function restrictionKeysFor(ownerId: string): string[] {
  const profile = profileRepository.find(ownerId);
  if (!profile) return [];
  return Array.from(
    new Set(
      profile.restrictions
        .filter((r) => r.active)
        .map((r) => (r.allergenKey ? normalizeText(r.allergenKey) : normalizeText(r.label)))
    )
  );
}

export const communityRatingsService = {
  /**
   * For every recipe with at least one rating, the anonymized profile
   * attributes + star rating of each of its raters. A rater with no `age`/
   * `region` set on their profile is still included (ageBand/region simply
   * can't contribute to a similarity match for them on that axis).
   */
  /**
   * Recipes are private per account now (see recipes.repository.ts's doc
   * comment) — aggregating across EVERY recipe system-wide would leak the
   * existence of recipes the requester has no access to (via a recommended-
   * recipe card on their home screen). Scoped instead to the same visibility
   * the feed itself grants: the requester's own recipes plus whoever they
   * follow's. `undefined` (anonymous) sees nothing, same as everywhere else.
   */
  list(ownerId?: string): CommunityRecipeRatings[] {
    const visibleOwnerIds = ownerId ? [ownerId, ...socialRepository.listFollowing(ownerId)] : [];
    const result: CommunityRecipeRatings[] = [];
    for (const recipe of recipesRepository.listByOwners(visibleOwnerIds)) {
      const ratings = recipe.ratings ?? [];
      if (ratings.length === 0) continue;
      const raters: AnonymizedRater[] = ratings.map((rating) => {
        const profile = profileRepository.find(rating.userId);
        return {
          ageBand: profile?.age ? deriveAgeBand(profile.age) : 'desconhecida',
          region: profile?.region ?? null,
          restrictionKeys: restrictionKeysFor(rating.userId),
          stars: rating.stars,
        };
      });
      result.push({ recipeId: recipe.id, raters });
    }
    return result;
  },
};
