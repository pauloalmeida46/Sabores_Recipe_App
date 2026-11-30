import type { AllergenDeclarations } from '../allergens/allergens';

export type Difficulty = 'Fácil' | 'Intermediário' | 'Avançado';
export type PlaceholderGlyph = 'fork' | 'circle' | 'lines' | 'plus';
export type ScalingRule = 'linear' | 'fixed' | 'sqrt';
export type SafetyStatus = 'certified' | 'unsafe' | 'unknown';
/** US-065 (RF113-114): 'public' (default) keeps today's shared/browsable-catalog behavior unchanged; 'private' restricts read/write to the creator only (see safety.service.ts#canViewRecipe). */
export type RecipeVisibility = 'public' | 'private';
/** US-027: a recipe's role on the table — only 'principal' gets accompaniment suggestions. */
export type RecipeCourse = 'principal' | 'acompanhamento' | 'entrada' | 'sobremesa';
/** US-068: distinguishes drink recipes (which use alcoholContent/sugarRatio below) from food. */
export type RecipeCategory = 'comida' | 'bebida';
/** US-050 (RF88-89): computed, never stored — see difficulty.service.ts#computeSkillLevel. */
export type SkillLevel = 'Iniciante' | 'Intermediário' | 'Avançado';

export interface RecipeIngredient {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  note?: string;
  isKeyIngredient?: boolean;
  allergens?: string[];
  containsTraceAllergens?: string[];
  scalingRule: ScalingRule;
}

export interface RecipeStep {
  id: string;
  order: number;
  text: string;
  timerSec?: number;
  stationLabel?: string;
  ingredientRefs: string[];
  /** Per-step photo — STATIC, manually-set example image (never AI-generated); set on a handful of steps only. See GuidedCookingScreen.tsx on the frontend. */
  imageUrl?: string | null;
}

export type PerceivedDifficulty = 'Mais fácil' | 'Como esperado' | 'Mais difícil';

/** US-034 (RF60-61): optional answer to "as quantidades estavam corretas?". */
export type MeasureFeedback = 'correct' | 'too_little' | 'too_much';

/** One account's rating of a recipe — stored on the recipe itself (one per user). */
export interface RecipeRating {
  userId: string;
  stars: number; // 1..5
  perceivedDifficulty: PerceivedDifficulty;
  timeSpentMin: number | null;
  comment: string;
  /** US-034 — optional; left unanswered (undefined) is a valid, expected state (AC2). */
  measureFeedback?: MeasureFeedback;
  createdAt: string;
  updatedAt: string;
}

export interface RatingSummary {
  /** Average stars rounded to 1 decimal, or null when nobody rated yet. */
  average: number | null;
  count: number;
}

export interface NutritionFact {
  label: string;
  value: number;
  goal: number;
  unit: string;
}

export interface Recipe {
  id: string;
  title: string;
  cuisine: string;
  glyph: PlaceholderGlyph;
  /** Relative URL of the recipe photo (e.g. "/uploads/<id>.jpg"), or null when none was added. */
  imageUrl?: string | null;
  difficulty: Difficulty;
  servings: number;
  prepTimeMin: number;
  cookTimeMin: number;
  totalTimeMin: number;
  durationMin: number; // kept for compatibility with frontend mock shape (== totalTimeMin)
  safeForRestrictions: boolean; // legacy static flag from the mock data; live safety is computed via safety.service
  pantryHave: number;
  pantryTotal: number;
  calories: number;
  costPerServing: number;
  tags: string[];
  dietTags: string[];
  allergens: string[]; // aggregated: ingredient tags + allergens the creator declared "sim"
  /** Creator's answers to "A receita contém X?" for each allergen (see modules/allergens). */
  allergenDeclarations?: AllergenDeclarations;
  /** True when every allergen question got a definite sim/não answer. */
  ingredientInfoComplete: boolean;
  equipmentCapacityLiters?: number;
  equipmentNeeded: string[];
  season?: string;
  /** US-068 — defaults to 'comida' everywhere not explicitly set. Only a 'bebida' recipe meaningfully uses alcoholContent/sugarRatio below. */
  category?: RecipeCategory;
  /** US-068 — % ABV; only meaningful when category is 'bebida'. */
  alcoholContent?: number;
  /** US-068 — grams of sugar per serving; only meaningful when category is 'bebida'. */
  sugarRatio?: number;
  /**
   * US-027 (RF47): the recipe's role on the table. Defaults to 'principal'
   * everywhere it's not explicitly set — both in recipesRepository.create()
   * and via store.ts's migrateCourse() backfill for recipes/snapshots that
   * predate this field. Only a 'principal' recipe gets accompaniment
   * suggestions (GET /:id/accompaniments); only a non-'principal' recipe is
   * eligible to BE suggested as one.
   */
  course?: RecipeCourse;
  /** Ids of techniques (modules/techniques) auto-detected in this recipe's step
   * texts — see recipes.repository.ts's create()/replace() and
   * techniquesRepository.deriveTechniqueIds (US-069). Always derived, never
   * accepted directly from RecipeCreateInput. */
  techniques: string[];
  usageCount: number;
  lastUsedAt: string | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  nutrition: NutritionFact[]; // legacy flat summary, mirrors frontend NutritionFact[]
  /** Attribution only — recipes stay a shared/browsable catalog, not scoped per account. Null for system/seed recipes not created via an authenticated flow. */
  createdByUserId: string | null;
  /**
   * US-065 — optional, defaults to 'public' everywhere it's not explicitly
   * set (both in recipesRepository.create() and for any recipe/snapshot that
   * predates this field, since `undefined !== 'private'`). A 'private'
   * recipe is readable/writable only by its own creator — see
   * safety.service.ts#canViewRecipe, the single choke point enforcing this
   * across every list/detail read in the app.
   */
  visibility?: RecipeVisibility;
  /** Ratings left by accounts, one per user. Never sent raw to clients (see attachSafety). */
  ratings?: RecipeRating[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Recipe as returned to clients, with the live-computed safety certification
 * attached. The raw `ratings` list is replaced by an aggregate plus the
 * requesting account's own rating, so other users' comments aren't exposed.
 */
export interface RecipeWithSafety extends Omit<Recipe, 'ratings'> {
  safety: SafetyStatus;
  /** The viewer's blocked allergens this recipe contains (why it's 'unsafe'). */
  blockedAllergens: string[];
  ratingSummary: RatingSummary;
  myRating: RecipeRating | null;
  /** Whether the requesting account favorited this recipe (false for an anonymous/no-session request). */
  myFavorite: boolean;
  /**
   * US-056 — the account's last-used servings/substitutions for this recipe,
   * populated ONLY when it's one of the account's favorites AND it's been
   * prepared before. `null` for a favorite never prepared (default state);
   * omitted/`null` entirely for a non-favorite or anonymous request.
   */
  usageContext?: { lastServings?: number; lastSubstitutions: RecipeUsageContext['lastSubstitutions'] } | null;
  /** US-050 — computed fresh on every read from objective recipe data, never stored (see difficulty.service.ts). */
  skillLevel: SkillLevel;
  /** US-063 — same "like" mechanism the feed already uses (social.repository.ts's feedLikes), now also surfaced on the recipe's own detail view, not just inside a feed card. */
  likeCount: number;
  myLike: boolean;
  /** Display name of `createdByUserId` — same resolution the feed already does for its cards (see social.service.ts's `userName`), now on every recipe response so any screen showing someone else's recipe (collections, favorites) can credit its author. */
  authorName: string;
}

export interface RecipeDraftPayload {
  title?: string;
  cuisine?: string;
  glyph?: PlaceholderGlyph;
  imageUrl?: string | null;
  allergenDeclarations?: AllergenDeclarations;
  difficulty?: Difficulty;
  servings?: number;
  prepTimeMin?: number;
  cookTimeMin?: number;
  totalTimeMin?: number;
  tags?: string[];
  dietTags?: string[];
  equipmentNeeded?: string[];
  equipmentCapacityLiters?: number;
  season?: string;
  category?: RecipeCategory;
  alcoholContent?: number;
  sugarRatio?: number;
  costPerServing?: number;
  ingredients?: RecipeIngredient[];
  steps?: RecipeStep[];
}

export interface RecipeDraft {
  id: string;
  ownerId: string;
  data: RecipeDraftPayload;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeVariant {
  id: string;
  ownerId: string;
  baseRecipeId: string;
  label: string;
  stepOverrides: Array<{ stepId: string; timerSec?: number; note?: string }>;
  /**
   * US-055 (RF96) — a variant keeps its OWN, separate rating history: rating
   * a variant never touches `Recipe.ratings` and vice versa (see
   * cooking.service.ts's variant-rating methods). Never sent raw to clients
   * — see `RecipeVariantWithRatingSummary`.
   */
  ratings?: RecipeRating[];
  createdAt: string;
}

/** `RecipeVariant` as returned to clients: same idea as `RecipeWithSafety` for a `Recipe` — the raw `ratings` list is replaced by an aggregate plus the requesting account's own rating. */
export interface RecipeVariantWithRatingSummary extends Omit<RecipeVariant, 'ratings'> {
  ratingSummary: RatingSummary;
  myRating: RecipeRating | null;
}

/**
 * US-031 (RF56-57): one user's confirmation that they read/complied with a
 * food-safety tip shown during guided cooking. Append-only log, same pattern
 * as `PantryEvent` (see pantry.types.ts / pantry-events.repository.ts).
 */
export interface SafetyAcknowledgement {
  id: string;
  ownerId: string;
  recipeId: string;
  stepId: string;
  tipId: string;
  createdAt: string;
}

/**
 * US-048 (RF85-86): one completed guided-cooking preparation of a recipe by
 * an account. Created automatically by cooking.service.ts#completeStep()
 * when the LAST step of a session is completed — see cook-history.repository.ts.
 * `note`/`photoUrl` are optional and attached afterwards (PATCH
 * /api/recipes/history/:entryId), typically from RateRecipeScreen right
 * after. The star rating itself is NOT duplicated here — it stays on
 * `Recipe.ratings` (see RecipeRating) and is joined in at read time by
 * cook-history.service.ts.
 */
export interface CookHistoryEntry {
  id: string;
  ownerId: string;
  recipeId: string;
  completedAt: string;
  note?: string;
  photoUrl?: string | null;
  /** US-006 — set from RateRecipeScreen's "Sobrou comida?" checkbox; drives suggestions.service.ts's leftover-reuse suggestions. */
  hadLeftovers?: boolean;
}

/**
 * US-049 (RF87): a private, per-account note on a recipe. Never visible to
 * other users — every read/write is scoped to the requesting account's own
 * notes (ownership-checked the same way pantry.service.ts checks pantry
 * item ownership).
 */
export interface RecipeNote {
  id: string;
  ownerId: string;
  recipeId: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * US-056 (RF97): the serving-scale and substitutions used in an account's
 * last preparation of a recipe, so reopening a favorited recipe can default
 * back to that context (AC1/AC2). Keyed by `${ownerId}::${recipeId}` — see
 * usage-context.repository.ts. Recorded passively from scaling.service.ts /
 * apply-substitution.service.ts, never a separate user action.
 */
export interface RecipeUsageContext {
  ownerId: string;
  recipeId: string;
  lastServings?: number;
  lastSubstitutions: Array<{ ingredientId: string; ingredientName: string; substitutionName: string }>;
  updatedAt: string;
}

export interface RecipeCreateInput {
  title: string;
  cuisine: string;
  glyph?: PlaceholderGlyph;
  imageUrl?: string | null;
  allergenDeclarations?: AllergenDeclarations;
  difficulty: Difficulty;
  servings: number;
  prepTimeMin: number;
  cookTimeMin: number;
  totalTimeMin: number;
  costPerServing?: number;
  tags?: string[];
  dietTags?: string[];
  equipmentCapacityLiters?: number;
  equipmentNeeded?: string[];
  season?: string;
  course?: RecipeCourse;
  category?: RecipeCategory;
  alcoholContent?: number;
  sugarRatio?: number;
  ingredientInfoComplete?: boolean;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  /** US-065 — defaults to 'public' when omitted (see Recipe.visibility). */
  visibility?: RecipeVisibility;
}
