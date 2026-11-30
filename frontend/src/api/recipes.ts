import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './client';
import { API_BASE_URL } from './config';
import type { AllergenDeclarations } from '../utils/allergens';

/**
 * Local mirrors of the backend shapes we consume (see
 * app/backend/src/modules/recipes/recipes.types.ts and recipes.validation.ts).
 * We don't import types across the frontend/backend package boundary.
 */

export type Difficulty = 'Fácil' | 'Intermediário' | 'Avançado';
export type PlaceholderGlyph = 'fork' | 'circle' | 'lines' | 'plus';
export type ScalingRule = 'linear' | 'fixed' | 'sqrt';
export type SafetyStatus = 'certified' | 'unsafe' | 'unknown';
/** US-027 — a recipe's role on the table; only 'principal' gets accompaniment suggestions. */
export type RecipeCourse = 'principal' | 'acompanhamento' | 'entrada' | 'sobremesa';
/** US-068 — distinguishes drink recipes (which use alcoholContent/sugarRatio) from food; defaults to 'comida' server-side when absent. */
export type RecipeCategory = 'comida' | 'bebida';
/** US-050 — computed server-side from objective recipe data, never set by the user. */
export type SkillLevel = 'Iniciante' | 'Intermediário' | 'Avançado';

export type PerceivedDifficulty = 'Mais fácil' | 'Como esperado' | 'Mais difícil';
/** US-034 — optional answer to "as quantidades estavam corretas?"; left unanswered is valid (AC2). */
export type MeasureFeedback = 'correct' | 'too_little' | 'too_much';

/** The logged-in account's rating of a recipe (stored on the recipe, one per user). */
export interface RecipeRating {
  userId: string;
  stars: number;
  perceivedDifficulty: PerceivedDifficulty;
  timeSpentMin: number | null;
  comment: string;
  measureFeedback?: MeasureFeedback;
  createdAt: string;
  updatedAt: string;
}

export interface RatingSummary {
  average: number | null;
  count: number;
}

export interface RatingInput {
  stars: number;
  perceivedDifficulty: PerceivedDifficulty;
  timeSpentMin?: number | null;
  comment?: string;
  measureFeedback?: MeasureFeedback;
}

export interface RecipeIngredient {
  id?: string;
  name: string;
  quantity: number;
  unit: string;
  note?: string;
  isKeyIngredient?: boolean;
  allergens?: string[];
  containsTraceAllergens?: string[];
  scalingRule?: ScalingRule;
}

export interface RecipeStep {
  id?: string;
  order?: number;
  text: string;
  timerSec?: number;
  stationLabel?: string;
  ingredientRefs: string[];
}

/** Body accepted by draft upsert / finalize, and the direct-create endpoint. */
export interface RecipeCreatePayload {
  title: string;
  cuisine: string;
  glyph?: PlaceholderGlyph;
  /** Relative URL returned by `uploadImage` (api/uploads.ts), or null for no photo. */
  imageUrl?: string | null;
  /** Answers to "A receita contém X?" (sim/não/não sei) for each allergen. */
  allergenDeclarations?: AllergenDeclarations;
  difficulty: Difficulty;
  servings: number;
  prepTimeMin: number;
  cookTimeMin: number;
  totalTimeMin: number;
  tags?: string[];
  dietTags?: string[];
  equipmentNeeded?: string[];
  /** US-068 — defaults to 'comida' server-side when omitted. */
  category?: RecipeCategory;
  /** US-068 — % ABV; only meaningful when category is 'bebida'. */
  alcoholContent?: number;
  /** US-068 — grams of sugar per serving; only meaningful when category is 'bebida'. */
  sugarRatio?: number;
  ingredientInfoComplete?: boolean;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

/** Minimal slice of `RecipeWithSafety` this app reads. */
export interface RecipeWithSafety {
  id: string;
  title: string;
  safety: SafetyStatus;
}

export interface RecipeDraft {
  id: string;
  ownerId: string;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateCandidate {
  score: number;
  possibleDuplicate: boolean;
  recipe: RecipeWithSafety;
}

export interface DuplicateCheckResult {
  candidates: DuplicateCandidate[];
}

export type MergeChoice = 'keepExisting' | 'keepDraft';

export interface MergeChoices {
  title: MergeChoice;
  mergeIngredients: 'union' | MergeChoice;
  mergeSteps: 'union' | MergeChoice;
}

export interface MergeDraft {
  title?: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

/**
 * `data` accepts any plain object here (typed as `object` rather than
 * `Record<string, unknown>` so a concrete interface like `RecipeCreatePayload`
 * can be passed straight through without a TS index-signature mismatch) —
 * it's serialized as-is and the backend only checks its shape on finalize.
 */

/**
 * US-011 — draft autosave. The backend derives ownership from the
 * `Authorization` header (see `requireAuth` in
 * `app/backend/src/modules/recipes/drafts.routes.ts`) — it no longer accepts
 * a client-supplied `ownerId`.
 */
export function createDraft(data: object = {}): Promise<RecipeDraft> {
  return apiPost<RecipeDraft>('/recipes/drafts', { data });
}

export function upsertDraft(id: string, data: object): Promise<RecipeDraft> {
  return apiPut<RecipeDraft>(`/recipes/drafts/${id}`, { data });
}

export function finalizeDraft(id: string): Promise<RecipeWithSafety> {
  return apiPost<RecipeWithSafety>(`/recipes/drafts/${id}/finalize`);
}

/** US-010 — duplicate detection & guided merge. */
export function checkDuplicate(payload: {
  title: string;
  ingredients: { name: string }[];
  steps: { text: string }[];
}): Promise<DuplicateCheckResult> {
  return apiPost<DuplicateCheckResult>('/recipes/check-duplicate', payload);
}

export function mergeRecipe(
  recipeId: string,
  draft: MergeDraft,
  choices: MergeChoices
): Promise<RecipeWithSafety> {
  return apiPost<RecipeWithSafety>(`/recipes/${recipeId}/merge`, { draft, choices });
}

/** US-002 — pantry-based recipe suggestions. Slice of `RecipeWithSafety` this screen renders. */
export interface SuggestionRecipe {
  id: string;
  title: string;
  cuisine: string;
  glyph: PlaceholderGlyph;
  imageUrl?: string | null;
  difficulty: Difficulty;
  servings: number;
  totalTimeMin: number;
  calories: number;
  costPerServing: number;
  tags: string[];
  safety: SafetyStatus;
}

export interface RecipeSuggestion {
  recipe: SuggestionRecipe;
  pantryHave: number;
  pantryTotal: number;
  missingIngredients: string[];
  soonestExpiry: string | null;
}

export interface SuggestionsResult {
  suggestions: RecipeSuggestion[];
  empty: boolean;
  message?: string;
  guidance?: string[];
  fallbackSuggestions?: RecipeSuggestion[];
}

export function getSuggestions(): Promise<SuggestionsResult> {
  return apiGet<SuggestionsResult>('/recipes/suggestions');
}

/**
 * US-012/US-014/US-028/US-029 — recipe detail, search, scaling, substitution,
 * nutrition, and guided-cooking/timers screens.
 *
 * `RecipeDetail`'s `ingredients`/`steps` mirror the backend's real shape
 * (`RecipeIngredient`/`RecipeStep` in
 * app/backend/src/modules/recipes/recipes.types.ts), where `id` (and, for
 * steps, `order`) are always present — unlike the optional-id versions above
 * used for create/draft payloads, where the id doesn't exist yet client-side.
 * Reused (rather than duplicated) for the cooking-session/step-complete
 * responses below, since those carry the exact same shape.
 */
export interface RecipeDetailIngredient {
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

export interface RecipeDetailStep {
  id: string;
  order: number;
  text: string;
  timerSec?: number;
  stationLabel?: string;
  ingredientRefs: string[];
  /** Per-step photo — STATIC, manually-set example image (never AI-generated); see GuidedCookingScreen.tsx. Rare: unset for almost every step. */
  imageUrl?: string | null;
  /**
   * US-031 — only present on steps returned by `getCookingSession` (computed
   * server-side by matching the step against a small food-safety keyword
   * catalog); undefined elsewhere (e.g. plain `RecipeDetail.steps`). `null`
   * means the catalog genuinely found nothing relevant for this step (AC3).
   */
  safetyTip?: { id: string; text: string } | null;
  /** US-055 — present only when a `?variantId=` was passed to `getCookingSession` and that variant has a note override for this step. */
  variantNote?: string;
}

export interface RecipeDetail {
  id: string;
  title: string;
  cuisine: string;
  glyph: PlaceholderGlyph;
  imageUrl?: string | null;
  difficulty: Difficulty;
  servings: number;
  prepTimeMin: number;
  cookTimeMin: number;
  totalTimeMin: number;
  durationMin: number;
  tags: string[];
  dietTags: string[];
  allergens: string[];
  ingredientInfoComplete: boolean;
  equipmentCapacityLiters?: number;
  equipmentNeeded: string[];
  season?: string;
  /** US-068 — defaults to 'comida' server-side when not set. */
  category?: RecipeCategory;
  /** US-068 — % ABV; only present/meaningful when category is 'bebida'. */
  alcoholContent?: number;
  /** US-068 — grams of sugar per serving; only present/meaningful when category is 'bebida'. */
  sugarRatio?: number;
  usageCount: number;
  lastUsedAt: string | null;
  calories: number;
  costPerServing: number;
  ingredients: RecipeDetailIngredient[];
  steps: RecipeDetailStep[];
  safety: SafetyStatus;
  /** Account that created the recipe; null for the shared seed catalog. Only the creator can edit/delete. */
  createdByUserId: string | null;
  allergenDeclarations?: AllergenDeclarations;
  /** The viewer's blocked allergens this recipe contains (non-empty when unsafe). */
  blockedAllergens?: string[];
  ratingSummary: RatingSummary;
  /** This account's own rating, or null if it hasn't rated the recipe. */
  myRating: RecipeRating | null;
  /** Whether the logged-in account favorited this recipe (US-023/US-056 prerequisite). */
  myFavorite: boolean;
  /** US-027 — defaults to 'principal' server-side when not set. */
  course?: RecipeCourse;
  /**
   * US-056 — this account's last-used servings/substitutions, only present
   * when the recipe is one of its favorites. `null`/absent for a favorite
   * never prepared, or for a non-favorite recipe.
   */
  usageContext?: {
    lastServings?: number;
    lastSubstitutions: Array<{ ingredientId: string; ingredientName: string; substitutionName: string }>;
  } | null;
  /** US-050 — computed server-side from objective recipe data, never set by the user. */
  skillLevel: SkillLevel;
  /** US-063 — same like mechanism the feed already uses, now on every recipe response. */
  likeCount: number;
  myLike: boolean;
  /** Display name of `createdByUserId` — lets any screen showing someone else's recipe (collections, favorites) credit its author. */
  authorName: string;
}

/** US-050 — this account's progression suggestions (empty until it has completed enough 'Iniciante' recipes). */
export async function getProgressionSuggestions(): Promise<RecipeDetail[]> {
  const result = await apiGet<{ suggestions: RecipeDetail[] }>('/recipes/progression-suggestions');
  return result.suggestions;
}

/** Every recipe the account can see (its own + the shared catalog), with safety computed for it. */
export async function listRecipes(): Promise<RecipeDetail[]> {
  const result = await apiGet<{ recipes: RecipeDetail[] }>('/recipes');
  return result.recipes;
}

export function getRecipe(id: string): Promise<RecipeDetail> {
  return apiGet<RecipeDetail>(`/recipes/${id}`);
}

/**
 * US-040 — direct download URL for the recipe's generated .mp4 (see
 * app/backend/.../video.service.ts for what this actually produces). Not
 * routed through `apiGet` because it's a binary file, downloaded with
 * `expo-file-system`'s `File.downloadFileAsync` instead of `fetch`+`json()`.
 */
export function getRecipeVideoUrl(id: string): string {
  return `${API_BASE_URL}/recipes/${id}/video`;
}

/** Replaces an existing recipe (creator only). */
export function updateRecipe(id: string, payload: RecipeCreatePayload): Promise<RecipeDetail> {
  return apiPut<RecipeDetail>(`/recipes/${id}`, payload);
}

/** Creates or updates this account's rating of the recipe. */
export function saveRating(id: string, input: RatingInput): Promise<RecipeDetail> {
  return apiPut<RecipeDetail>(`/recipes/${id}/rating`, input);
}

/** Deletes a recipe (creator only). */
export function deleteRecipe(id: string): Promise<void> {
  return apiDelete<void>(`/recipes/${id}`);
}

/** Idempotent add/remove of this account's favorite flag on a recipe (US-023/US-056 prerequisite). */
export function setFavorite(id: string, favorite: boolean): Promise<void> {
  return apiPut<void>(`/recipes/${id}/favorite`, { favorite });
}

/** Every recipe the account favorited (US-023/US-056 — list screen comes later; this just exposes the data). */
export async function listFavorites(): Promise<RecipeDetail[]> {
  const result = await apiGet<{ recipes: RecipeDetail[] }>('/recipes/favorites');
  return result.recipes;
}

export interface SearchRecipesParams {
  q?: string;
  maxDurationMin?: number;
  difficulty?: string;
  diet?: string;
  allergens?: string[];
  season?: string;
  equipment?: string[];
  /** Technique id (see api/techniques.ts) — US-015. */
  technique?: string;
  highlightIngredient?: string;
  excludeIngredient?: string;
  sort?: 'relevance' | 'recent' | 'popular';
  /** Only recipes created by the logged-in account. */
  mine?: boolean;
  /** US-068 — 'bebida' shows only drink recipes; omitted shows everything. */
  category?: RecipeCategory;
}

export interface SearchRecipesResult {
  results: RecipeDetail[];
  message?: string;
  suggestion?: string;
}

/** Builds the query string ourselves — skips undefined/empty values, joins array params with commas. */
export function searchRecipes(params: SearchRecipesParams): Promise<SearchRecipesResult> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.maxDurationMin !== undefined) qs.set('maxDurationMin', String(params.maxDurationMin));
  if (params.difficulty) qs.set('difficulty', params.difficulty);
  if (params.diet) qs.set('diet', params.diet);
  if (params.allergens && params.allergens.length > 0) qs.set('allergens', params.allergens.join(','));
  if (params.season) qs.set('season', params.season);
  if (params.equipment && params.equipment.length > 0) qs.set('equipment', params.equipment.join(','));
  if (params.technique) qs.set('technique', params.technique);
  if (params.highlightIngredient) qs.set('highlightIngredient', params.highlightIngredient);
  if (params.excludeIngredient) qs.set('excludeIngredient', params.excludeIngredient);
  if (params.sort) qs.set('sort', params.sort);
  if (params.mine) qs.set('mine', 'true');
  if (params.category) qs.set('category', params.category);

  const queryString = qs.toString();
  return apiGet<SearchRecipesResult>(`/recipes/search${queryString ? `?${queryString}` : ''}`);
}

/** US-036 — a step's recalculated timer when scaling down; mirrors the backend's `ScaledStepTiming`. */
export interface ScaledStepTiming {
  stepId: string;
  timerSec?: number;
}

export interface ScaleRecipeResult {
  recipeId: string;
  originalServings: number;
  targetServings: number;
  ratio: number;
  ingredients: RecipeIngredient[];
  warning?: string;
  /** US-034 — whether the measure-feedback adjustment was applied (see backend scaling.service.ts). */
  adjustmentApplied: boolean;
  /** Plain-language explanation; only present when `adjustmentApplied` is true. */
  adjustmentNote?: string;
  /** US-036 — per-step adjusted timers; only present when scaling DOWN (`targetServings < originalServings`). */
  scaledSteps?: ScaledStepTiming[];
  /** US-036 — recalculated total prep+cook time in minutes; only present when scaling DOWN. */
  estimatedTotalTimeMin?: number;
}

export function scaleRecipe(id: string, targetServings: number): Promise<ScaleRecipeResult> {
  return apiPost<ScaleRecipeResult>(`/recipes/${id}/scale`, { targetServings });
}

/**
 * US-037 — fixed list of equipment labels offered on the "Adaptar para outro
 * equipamento" picker, kept in sync with the backend's conversion table
 * (app/backend/src/modules/conversions/equipment-conversion.ts) and the
 * exact labels seeded on recipes' `equipmentNeeded`.
 */
export const EQUIPMENT_LABELS = ['Fogão', 'Forno', 'Air fryer', 'Panela de pressão'] as const;

/** US-037 — one step's adapted timer/temperature note; mirrors the backend's `AdaptedStep`. */
export interface AdaptedStep {
  stepId: string;
  timerSec?: number;
  note?: string;
}

export type AdaptEquipmentResult =
  | { ok: true; fromEquipment: string; targetEquipment: string; adaptedSteps: AdaptedStep[] }
  | { ok: false; message: string };

/** POST /recipes/:id/adapt-equipment — AC3: an `ok: false` result (conversion not available for this pair) is a normal 200 response, not a thrown error. */
export function adaptEquipment(id: string, targetEquipment: string): Promise<AdaptEquipmentResult> {
  return apiPost<AdaptEquipmentResult>(`/recipes/${id}/adapt-equipment`, { targetEquipment });
}

export interface ApplySubstitutionResult {
  recipeId: string;
  ingredients: RecipeIngredient[];
}

export function applySubstitution(
  id: string,
  ingredientId: string,
  substitutionName: string
): Promise<ApplySubstitutionResult> {
  return apiPost<ApplySubstitutionResult>(`/recipes/${id}/apply-substitution`, {
    ingredientId,
    substitutionName,
  });
}

export interface NutritionTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

export interface RecipeNutritionResult {
  recipeId: string;
  servings: number;
  totals: NutritionTotals;
  perServing: NutritionTotals;
  missingData: Array<{ ingredientId: string; name: string; reason: string }>;
}

export function getNutrition(id: string): Promise<RecipeNutritionResult> {
  return apiGet<RecipeNutritionResult>(`/recipes/${id}/nutrition`);
}

/**
 * US-060 — dynamic/overridable cost-per-serving estimate. NOT a real pricing
 * API: a flat mock price per ingredient category (see backend's
 * cost-estimate.service.ts/utils/mockPrices.ts) unless the account set a
 * custom price for that specific ingredient.
 */
export interface RecipeCostEstimate {
  recipeId: string;
  servings: number;
  costPerServing: number;
  totalCost: number;
  /** False when any ingredient's price fell back to the fully-generic mock price (AC3). */
  complete: boolean;
  incompleteFor: string[];
}

export function getCostEstimate(id: string): Promise<RecipeCostEstimate> {
  return apiGet<RecipeCostEstimate>(`/recipes/${id}/cost-estimate`);
}

export interface CookingSessionResult {
  recipeId: string;
  title: string;
  /** US-033 gate — icon-based step illustrations only show when this is null/undefined. */
  imageUrl?: string | null;
  totalSteps: number;
  steps: RecipeDetailStep[];
}

/** US-055 — `variantId` applies that saved variant's step overrides (timer/note) on top of the base steps, server-side. */
export function getCookingSession(id: string, variantId?: string): Promise<CookingSessionResult> {
  const qs = variantId ? `?variantId=${encodeURIComponent(variantId)}` : '';
  return apiGet<CookingSessionResult>(`/recipes/${id}/cooking-session${qs}`);
}

export interface CompleteStepResult {
  completedStep: RecipeDetailStep;
  nextStep: RecipeDetailStep | null;
  /** US-048 — present only when this was the LAST step AND the request was authenticated. */
  historyEntryId?: string;
}

export function completeStep(id: string, stepId: string): Promise<CompleteStepResult> {
  return apiPost<CompleteStepResult>(`/recipes/${id}/cooking-session/steps/${stepId}/complete`);
}

/**
 * US-048 — "histórico de receitas preparadas" (RF85-86). `CookHistoryEntry`
 * is the raw PATCH response (attaching a note/photo); `CookHistoryListItem`
 * is the richer, joined shape the history screen renders (mirrors the
 * backend's cook-history.service.ts).
 */
export interface CookHistoryEntry {
  id: string;
  recipeId: string;
  completedAt: string;
  note?: string;
  photoUrl?: string | null;
  /** US-006 — "sobrou comida?" checkbox on RateRecipeScreen. */
  hadLeftovers?: boolean;
}

export interface CookHistoryListItem extends CookHistoryEntry {
  recipeTitle: string;
  recipeGlyph: PlaceholderGlyph;
  recipeImageUrl?: string | null;
  /** The account's own rating of this recipe, or null if unrated. */
  rating: number | null;
}

export interface CookHistoryFilters {
  dateFrom?: string;
  dateTo?: string;
  minRating?: number;
  maxRating?: number;
}

export async function getCookHistory(filters: CookHistoryFilters = {}): Promise<CookHistoryListItem[]> {
  const qs = new URLSearchParams();
  if (filters.dateFrom) qs.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) qs.set('dateTo', filters.dateTo);
  if (filters.minRating != null) qs.set('minRating', String(filters.minRating));
  if (filters.maxRating != null) qs.set('maxRating', String(filters.maxRating));
  const queryString = qs.toString();
  const result = await apiGet<{ entries: CookHistoryListItem[] }>(
    `/recipes/history${queryString ? `?${queryString}` : ''}`
  );
  return result.entries;
}

/** Attaches an optional note/photo/leftovers-flag to an already-created history entry (e.g. from RateRecipeScreen). */
export function patchCookHistoryEntry(
  entryId: string,
  patch: { note?: string; photoUrl?: string | null; hadLeftovers?: boolean }
): Promise<CookHistoryEntry> {
  return apiPatch<CookHistoryEntry>(`/recipes/history/${entryId}`, patch);
}

/** US-006 — recipes that reuse ingredients from recent preparations marked "sobrou comida". */
export interface LeftoverSuggestion {
  recipe: SuggestionRecipe;
  reusesIngredients: string[];
}

export interface LeftoverSuggestionsResult {
  empty: boolean;
  message?: string;
  sourceIngredients: string[];
  suggestions: LeftoverSuggestion[];
}

export function getLeftoverSuggestions(): Promise<LeftoverSuggestionsResult> {
  return apiGet<LeftoverSuggestionsResult>('/recipes/leftover-suggestions');
}

/**
 * US-049 — private per-account notes on a recipe (RF87). Never visible to
 * other users.
 */
export interface RecipeNote {
  id: string;
  recipeId: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export async function getRecipeNotes(recipeId: string): Promise<RecipeNote[]> {
  const result = await apiGet<{ notes: RecipeNote[] }>(`/recipes/${recipeId}/notes`);
  return result.notes;
}

export function createRecipeNote(recipeId: string, text: string): Promise<RecipeNote> {
  return apiPost<RecipeNote>(`/recipes/${recipeId}/notes`, { text });
}

export function updateRecipeNote(recipeId: string, noteId: string, text: string): Promise<RecipeNote> {
  return apiPatch<RecipeNote>(`/recipes/${recipeId}/notes/${noteId}`, { text });
}

export function deleteRecipeNote(recipeId: string, noteId: string): Promise<void> {
  return apiDelete<void>(`/recipes/${recipeId}/notes/${noteId}`);
}

/** US-031 — logs this account's confirmation of a step's food-safety tip. */
export function ackSafetyTip(id: string, stepId: string, tipId: string): Promise<void> {
  return apiPost<void>(`/recipes/${id}/cooking-session/steps/${stepId}/ack-safety-tip`, { tipId });
}

/** Bumps `usageCount`/`lastUsedAt` server-side (feeds search's relevance ranking) — response body isn't needed by callers. */
export function trackUse(id: string): Promise<void> {
  return apiPost<void>(`/recipes/${id}/track-use`);
}

/**
 * US-027 — compatible side/starter/dessert suggestions for a 'principal'
 * recipe. Minimal slice of `RecipeWithSafety` this screen renders; empty for
 * a non-'principal' recipe (see the backend's accompaniments.service.ts).
 */
export interface AccompanimentRecipe {
  id: string;
  title: string;
  glyph: PlaceholderGlyph;
  imageUrl?: string | null;
  cuisine: string;
  difficulty: Difficulty;
  totalTimeMin: number;
  durationMin: number;
  course?: RecipeCourse;
}

export async function getAccompaniments(id: string): Promise<AccompanimentRecipe[]> {
  const result = await apiGet<{ recipes: AccompanimentRecipe[] }>(`/recipes/${id}/accompaniments`);
  return result.recipes;
}

/**
 * US-009 — import a recipe from a link or a text file. Mirrors the backend's
 * `RecipeDraftPayload` (see import.service.ts), but as a `Partial`-ish shape:
 * extraction is best-effort, so any field can legitimately come back missing
 * (e.g. no `cuisine` on most recipe sites' JSON-LD) — the user fills in the
 * rest on the review form, exactly like the photo-recognition flow.
 */
export interface ImportedRecipeDraft {
  title?: string;
  cuisine?: string;
  difficulty?: Difficulty;
  servings?: number;
  prepTimeMin?: number;
  cookTimeMin?: number;
  totalTimeMin?: number;
  tags?: string[];
  ingredients?: RecipeIngredient[];
  steps?: RecipeStep[];
}

/** POST /api/recipes/import/url — fetches the page server-side and extracts schema.org Recipe JSON-LD. */
export function importRecipeFromUrl(url: string): Promise<ImportedRecipeDraft> {
  return apiPost<ImportedRecipeDraft>('/recipes/import/url', { url });
}

/** POST /api/recipes/import/text — heuristic section-based parser over pasted/loaded plain text. */
export function importRecipeFromText(text: string): Promise<ImportedRecipeDraft> {
  return apiPost<ImportedRecipeDraft>('/recipes/import/text', { text });
}

/**
 * US-051 (RF90) — anonymized aggregate rater data for the local (on-device)
 * social-recommendation similarity computation; see
 * utils/socialRecommendations.ts for where the actual filtering/ranking math
 * runs. Never a userId/name, only the profile attributes needed for
 * similarity plus the star rating.
 */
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

export async function getCommunityRatings(): Promise<CommunityRecipeRatings[]> {
  const result = await apiGet<{ communityRatings: CommunityRecipeRatings[] }>('/recipes/community-ratings');
  return result.communityRatings;
}

/** US-052 (RF91-92) — collaborative tags suggested by other users, visible once enough reputable votes back them. */
export interface VisibleCollaborativeTag {
  tag: string;
  votes: number;
}

export async function getCollaborativeTags(recipeId: string): Promise<VisibleCollaborativeTag[]> {
  const result = await apiGet<{ tags: VisibleCollaborativeTag[] }>(`/recipes/${recipeId}/tags`);
  return result.tags;
}

/** One vote per account per normalized tag text — rejected server-side if this is your own recipe. */
export function voteCollaborativeTag(recipeId: string, tag: string): Promise<void> {
  return apiPost<void>(`/recipes/${recipeId}/tags`, { tag });
}

/**
 * US-055 (RF96) — a recipe's saved alternative versions, each carrying its
 * OWN rating summary (kept separate from the base recipe's, see the
 * backend's `RecipeVariantWithRatingSummary`).
 */
export interface RecipeVariant {
  id: string;
  baseRecipeId: string;
  label: string;
  stepOverrides: Array<{ stepId: string; timerSec?: number; note?: string }>;
  ratingSummary: RatingSummary;
  myRating: RecipeRating | null;
  createdAt: string;
}

export async function listRecipeVariants(recipeId: string): Promise<RecipeVariant[]> {
  const result = await apiGet<{ variants: RecipeVariant[] }>(`/recipes/${recipeId}/variants`);
  return result.variants;
}

export function getVariantRating(recipeId: string, variantId: string): Promise<{ rating: RecipeRating | null }> {
  return apiGet<{ rating: RecipeRating | null }>(`/recipes/${recipeId}/variants/${variantId}/rating`);
}

/** Creates or updates this account's rating of a SPECIFIC variant — never affects the base recipe's rating. */
export function saveVariantRating(recipeId: string, variantId: string, input: RatingInput): Promise<RecipeVariant> {
  return apiPut<RecipeVariant>(`/recipes/${recipeId}/variants/${variantId}/rating`, input);
}
