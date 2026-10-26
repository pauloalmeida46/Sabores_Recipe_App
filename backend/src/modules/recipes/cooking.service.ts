/**
 * Guided cooking + timers (US-028 RF48-50, US-029 RF51-52).
 *
 * The cooking session itself is intentionally stateless (no persisted
 * "current step" per user/device — Sprint 1 has no multi-user auth to key
 * that on): "complete a step" simply computes the next step from the
 * recipe's ordered step list rather than mutating any stored progress.
 * Independent countdown timers are handled by the separate Timers module.
 */
import { AppError } from '../../utils/AppError';
import { recipesRepository } from './recipes.repository';
import { safetyAcknowledgementsRepository } from './safety-acknowledgements.repository';
import { cookHistoryRepository } from './cook-history.repository';
import { findSafetyTipForStep, FoodSafetyTip } from './food-safety-tips';
import { summarizeRatings } from '../safety/safety.service';
import {
  RecipeRating,
  RecipeStep,
  RecipeVariant,
  RecipeVariantWithRatingSummary,
  SafetyAcknowledgement,
} from './recipes.types';
import { RatingInput } from './ratings.service';

/** A guided-cooking step, with its food-safety tip (US-031) already resolved and, when a variant is selected, that variant's overrides already applied. */
export interface CookingSessionStep extends RecipeStep {
  safetyTip: FoodSafetyTip | null;
  /** US-055 — present only when this step has a note override from the selected variant. */
  variantNote?: string;
}

/** Mirrors safety.service.ts's `toClient()` for a `Recipe`: strips the raw per-user `ratings` list, replacing it with an aggregate + the requester's own rating. */
function toVariantClient(variant: RecipeVariant, userId: string): RecipeVariantWithRatingSummary {
  const { ratings = [], ...rest } = variant;
  return {
    ...rest,
    ratingSummary: summarizeRatings(ratings),
    myRating: ratings.find((r) => r.userId === userId) ?? null,
  };
}

export const cookingService = {
  /**
   * US-055 — `variantId` is optional: when given (and it's a variant of THIS
   * recipe), each step's `timerSec`/text note is overridden from the
   * variant's `stepOverrides` on top of the base steps. The base recipe's
   * own `steps` are never mutated either way (AC3) — this only changes what
   * this one derived response contains.
   */
  getSession(recipeId: string, variantId?: string) {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    const variant = variantId ? recipesRepository.findVariantById(variantId) : undefined;
    const overridesByStepId = new Map(
      variant && variant.baseRecipeId === recipeId ? variant.stepOverrides.map((o) => [o.stepId, o] as const) : []
    );

    const steps: CookingSessionStep[] = [...recipe.steps]
      .sort((a, b) => a.order - b.order)
      .map((step) => {
        const override = overridesByStepId.get(step.id);
        return {
          ...step,
          timerSec: override?.timerSec ?? step.timerSec,
          variantNote: override?.note,
          safetyTip: findSafetyTipForStep(step, recipe.ingredients),
        };
      });
    return {
      recipeId,
      title: recipe.title,
      // US-033 gate: the frontend only shows icon-based step illustrations
      // when the recipe has no photo at all.
      imageUrl: recipe.imageUrl ?? null,
      totalSteps: steps.length,
      steps,
    };
  },

  /**
   * `ownerId` is optional — this route has no login requirement (see
   * recipes.routes.ts's `optionalAuth`). When the last step of the recipe
   * completes (`nextStep === null`) AND an account is known, a
   * `CookHistoryEntry` is created automatically (US-048) and its id is
   * returned as `historyEntryId` so the client can attach an optional
   * note/photo to it afterwards (PATCH /api/recipes/history/:entryId) —
   * typically right away, from RateRecipeScreen. An anonymous completion
   * simply isn't recorded.
   */
  completeStep(
    recipeId: string,
    stepId: string,
    ownerId?: string
  ): { completedStep: RecipeStep; nextStep: RecipeStep | null; historyEntryId?: string } {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    const steps = [...recipe.steps].sort((a, b) => a.order - b.order);
    const idx = steps.findIndex((s) => s.id === stepId);
    if (idx === -1) throw AppError.notFound(`Passo ${stepId} não encontrado na receita ${recipeId}.`);
    const nextStep = steps[idx + 1] ?? null;

    let historyEntryId: string | undefined;
    if (nextStep === null && ownerId) {
      historyEntryId = cookHistoryRepository.create({ ownerId, recipeId }).id;
    }

    return {
      completedStep: steps[idx],
      nextStep,
      historyEntryId,
    };
  },

  saveVariant(
    ownerId: string,
    recipeId: string,
    label: string,
    stepOverrides: Array<{ stepId: string; timerSec?: number; note?: string }>
  ): RecipeVariant {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);

    const validStepIds = new Set(recipe.steps.map((s) => s.id));
    const invalid = stepOverrides.filter((o) => !validStepIds.has(o.stepId));
    if (invalid.length > 0) {
      throw AppError.badRequest(
        `stepOverrides referencia passos inexistentes: ${invalid.map((o) => o.stepId).join(', ')}.`
      );
    }

    // Saved as a new RecipeVariant — the original recipe is never mutated (AC3).
    return recipesRepository.createVariant({ ownerId, baseRecipeId: recipeId, label, stepOverrides });
  },

  /** US-031 — logs the account's confirmation that they read/complied with a step's food-safety tip. */
  ackSafetyTip(ownerId: string, recipeId: string, stepId: string, tipId: string): SafetyAcknowledgement {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) throw AppError.notFound(`Receita ${recipeId} não encontrada.`);
    const step = recipe.steps.find((s) => s.id === stepId);
    if (!step) throw AppError.notFound(`Passo ${stepId} não encontrado na receita ${recipeId}.`);
    if (!tipId || typeof tipId !== 'string') throw AppError.badRequest('tipId é obrigatório.');
    return safetyAcknowledgementsRepository.create({ ownerId, recipeId, stepId, tipId });
  },

  /** US-055 — this account's own saved variants of a recipe, each with its own rating summary attached (never the raw per-user ratings). */
  listVariants(ownerId: string, recipeId: string): RecipeVariantWithRatingSummary[] {
    return recipesRepository
      .listVariantsForRecipe(ownerId, recipeId)
      .map((v) => toVariantClient(v, ownerId));
  },

  /** US-055 — the requesting account's own rating of this variant, or null. Separate from the base recipe's rating. */
  getVariantRating(recipeId: string, variantId: string, userId: string): RecipeRating | null {
    const variant = findOwnedOrVisibleVariant(recipeId, variantId);
    return variant.ratings?.find((r) => r.userId === userId) ?? null;
  },

  /** US-055 — creates or updates the account's rating of this SPECIFIC variant; never touches the base recipe's `ratings`. */
  upsertVariantRating(
    recipeId: string,
    variantId: string,
    userId: string,
    input: RatingInput
  ): RecipeVariantWithRatingSummary {
    const variant = findOwnedOrVisibleVariant(recipeId, variantId);
    const now = new Date().toISOString();
    const existing = variant.ratings?.find((r) => r.userId === userId);
    const rating: RecipeRating = {
      userId,
      stars: input.stars,
      perceivedDifficulty: input.perceivedDifficulty,
      timeSpentMin: input.timeSpentMin ?? null,
      comment: input.comment?.trim() ?? '',
      measureFeedback: input.measureFeedback,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const updated = recipesRepository.upsertVariantRating(variantId, rating)!;
    return toVariantClient(updated, userId);
  },
};

/** Shared lookup for the two variant-rating methods above: the variant must exist and belong to the given base recipe. */
function findOwnedOrVisibleVariant(recipeId: string, variantId: string): RecipeVariant {
  const variant = recipesRepository.findVariantById(variantId);
  if (!variant || variant.baseRecipeId !== recipeId) {
    throw AppError.notFound(`Versão ${variantId} não encontrada para a receita ${recipeId}.`);
  }
  return variant;
}
