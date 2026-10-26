/**
 * US-051 (RF90) — "Receber recomendações sociais de receitas".
 *
 * THIS FILE is where "processar localmente" (AC: the collaborative filter
 * runs LOCALLY ON THE DEVICE) is actually satisfied: `computeSocialRecommendations`
 * below is the one place that does the similarity scoring and the
 * similarity-weighted ranking — it runs entirely in this client-side
 * function, over the already-anonymized `CommunityRecipeRatings[]` payload
 * fetched from `GET /api/recipes/community-ratings`. The backend never
 * ranks or filters anything itself — see
 * app/backend/src/modules/recipes/community-ratings.service.ts, which only
 * ever hands back anonymized per-rater rows.
 *
 * Similarity heuristic (same "small, documented heuristic" convention as
 * e.g. the backend's substitution-confidence scoring): for one rater,
 *   +1 point  if their ageBand matches the viewer's own ageBand
 *   +1 point  if their region matches the viewer's own region
 *   +1 point  per dietary/allergy restriction key they share with the viewer
 * A rater with 0 points shares nothing checkable with the viewer and is
 * dropped ("similar enough" means similarity > 0).
 *
 * Minimum sample size (AC3 — "informar quando não houver usuários
 * suficientes com perfil semelhante"): at least 3 qualifying (similarity > 0)
 * rater entries are required across the WHOLE payload before any
 * recommendation is produced. Since raters are anonymized per-recipe (no
 * cross-recipe identity to dedupe by), "3 similar raters" means 3 qualifying
 * (recipe, rater) rows total — a deliberately low bar for a small seeded
 * dataset, but still enough to avoid basing a recommendation on just one or
 * two opinions.
 */
import type { AnonymizedRater, CommunityRecipeRatings } from '../api/recipes';

export interface MyRecommendationProfile {
  ageBand: string;
  region: string | null;
  restrictionKeys: string[];
}

export interface RecommendedRecipe {
  recipeId: string;
  /** Similarity-weighted average of the similar raters' stars for this recipe. */
  weightedScore: number;
  /** How many similar raters contributed to this recipe's score. */
  similarRaterCount: number;
}

export type SocialRecommendationsResult =
  | { status: 'ok'; recommendations: RecommendedRecipe[]; totalSimilarRaters: number }
  | { status: 'not-enough-similar-users'; totalSimilarRaters: number };

/** The minimum total number of similarity>0 rater rows required before AC3's "not enough" result is avoided. */
export const MIN_SIMILAR_RATERS = 3;

/** +1 same ageBand, +1 same region, +1 per shared restriction key (see module doc comment). */
function similarity(me: MyRecommendationProfile, rater: AnonymizedRater): number {
  let score = 0;
  if (rater.ageBand === me.ageBand) score += 1;
  if (me.region && rater.region && rater.region === me.region) score += 1;
  const myKeys = new Set(me.restrictionKeys);
  for (const key of rater.restrictionKeys) {
    if (myKeys.has(key)) score += 1;
  }
  return score;
}

/**
 * Runs ENTIRELY on this device: scores every anonymized rater against the
 * viewer's own profile, keeps only "similar enough" ones (similarity > 0),
 * requires a minimum total sample (`MIN_SIMILAR_RATERS`) across the whole
 * payload, and — only once that's met — computes each recipe's
 * similarity-weighted average rating from its own similar raters.
 */
export function computeSocialRecommendations(
  me: MyRecommendationProfile,
  communityRatings: CommunityRecipeRatings[],
  options: { limit?: number } = {}
): SocialRecommendationsResult {
  const limit = options.limit ?? 10;

  let totalSimilarRaters = 0;
  const perRecipe: RecommendedRecipe[] = [];

  for (const { recipeId, raters } of communityRatings) {
    let weightedSum = 0;
    let weightTotal = 0;
    let similarCount = 0;

    for (const rater of raters) {
      const score = similarity(me, rater);
      if (score <= 0) continue;
      similarCount += 1;
      weightedSum += rater.stars * score;
      weightTotal += score;
    }

    totalSimilarRaters += similarCount;
    if (similarCount > 0 && weightTotal > 0) {
      perRecipe.push({ recipeId, weightedScore: weightedSum / weightTotal, similarRaterCount: similarCount });
    }
  }

  if (totalSimilarRaters < MIN_SIMILAR_RATERS) {
    return { status: 'not-enough-similar-users', totalSimilarRaters };
  }

  const recommendations = perRecipe
    .sort((a, b) => b.weightedScore - a.weightedScore || b.similarRaterCount - a.similarRaterCount)
    .slice(0, limit);

  return { status: 'ok', recommendations, totalSimilarRaters };
}

/**
 * Same coarse age-banding rule as the backend's `deriveAgeBand` (see
 * community-ratings.service.ts) — duplicated client-side (rather than
 * imported, since the frontend/backend package boundary isn't crossed
 * anywhere else in this codebase either) so the viewer's OWN age is bucketed
 * into the exact same bands before being compared against the anonymized
 * payload's `ageBand` strings.
 */
export function deriveMyAgeBand(age: number): string {
  if (age <= 25) return '18-25';
  if (age <= 35) return '26-35';
  if (age <= 45) return '36-45';
  if (age <= 60) return '46-60';
  return '60+';
}
