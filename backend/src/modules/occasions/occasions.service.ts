/**
 * Special-occasion menu planning (US-022, RF40-41).
 *
 * The whole point of this module is that scaling + the prep timeline are
 * NEVER cached on the stored `OccasionPlan` — every read (`getDetail`, and
 * the detail returned fresh by create/patch) recomputes both straight from
 * the CURRENT `guestCount` and the recipes' current data. That's what makes
 * "recalcular tudo ao alterar o número de convidados" (AC) true for free:
 * there's nothing to invalidate, PATCHing `guestCount` just changes what the
 * next read computes.
 */
import { AppError } from '../../utils/AppError';
import { normalizeText } from '../../utils/normalize';
import { recipesRepository } from '../recipes/recipes.repository';
import { scalingService } from '../recipes/scaling.service';
import { Recipe } from '../recipes/recipes.types';
import { occasionsRepository } from './occasions.repository';
import {
  OccasionCreateInput,
  OccasionDetail,
  OccasionPatchInput,
  OccasionPlan,
  OccasionPrepScheduleEntry,
  OccasionScaledRecipe,
} from './occasions.types';

/**
 * Prep-timeline heuristic ("quantos dias antes preparar cada receita") — the
 * AC is loose here ("gere um cronograma de preparo com antecedência"), so
 * this is a reasoned judgment call, documented the same way
 * scaling.service.ts documents its equipment-capacity-warning estimate:
 *
 *  1. Make-ahead-friendly (up to 2 days before): a recipe whose title reads
 *     like a cake/pie-type dessert ("bolo"/"torta" — these keep well and
 *     traditionally get made ahead), tagged 'sobremesa' via `course`, or
 *     carrying an "assado" tag/dietTag (roasted/baked dishes reheat fine).
 *     This is a deliberately simple keyword check, NOT a real
 *     freezability/shelf-life classifier — overengineering that isn't worth
 *     it for a loose AC (explicitly called out in the task notes).
 *  2. Otherwise, anything with a substantial totalTimeMin (> 90 minutes)
 *     still benefits from a 1-day head start (marinating, slow braises,
 *     doughs that need resting, etc.).
 *  3. Everything else defaults to day-of (0 days before) — quick dishes best
 *     made fresh.
 */
function computeLeadDays(recipe: Recipe): number {
  const titleNorm = normalizeText(recipe.title);
  const tagsNorm = [...recipe.tags, ...recipe.dietTags].map(normalizeText);
  const makeAheadFriendly =
    titleNorm.includes('bolo') ||
    titleNorm.includes('torta') ||
    recipe.course === 'sobremesa' ||
    tagsNorm.some((t) => t.includes('assado'));
  if (makeAheadFriendly) return 2;
  if (recipe.totalTimeMin > 90) return 1;
  return 0;
}

function findOwned(id: string, ownerId: string): OccasionPlan {
  const occasion = occasionsRepository.findById(id);
  if (!occasion) throw AppError.notFound(`Plano de ocasião ${id} não encontrado.`);
  if (occasion.ownerId !== ownerId) {
    throw AppError.forbidden('Você só pode acessar seus próprios planos de ocasião.');
  }
  return occasion;
}

function validateRecipeIds(recipeIds: string[]): void {
  const missing = recipeIds.filter((id) => !recipesRepository.findById(id));
  if (missing.length > 0) {
    throw AppError.badRequest(`Receita(s) não encontrada(s): ${missing.join(', ')}.`);
  }
}

/** Recomputed fresh every call — see header comment. */
function buildDetail(occasion: OccasionPlan): OccasionDetail {
  const scaledRecipes: OccasionScaledRecipe[] = [];
  const leadDaysByRecipeId = new Map<string, number>();

  for (const recipeId of occasion.recipeIds) {
    const recipe = recipesRepository.findById(recipeId);
    if (!recipe) continue; // deleted since being added to the menu — skip gracefully
    const scaled = scalingService.scale(recipeId, occasion.guestCount);
    scaledRecipes.push({
      recipeId,
      title: recipe.title,
      scaledIngredients: scaled.ingredients,
      warning: scaled.warning,
    });
    leadDaysByRecipeId.set(recipeId, computeLeadDays(recipe));
  }

  const idsByLeadDays = new Map<number, string[]>();
  for (const [recipeId, daysBefore] of leadDaysByRecipeId) {
    const list = idsByLeadDays.get(daysBefore) ?? [];
    list.push(recipeId);
    idsByLeadDays.set(daysBefore, list);
  }
  const prepSchedule: OccasionPrepScheduleEntry[] = Array.from(idsByLeadDays.entries())
    .map(([daysBefore, recipeIds]) => ({ daysBefore, recipeIds }))
    .sort((a, b) => b.daysBefore - a.daysBefore); // furthest-ahead first

  return { occasion, scaledRecipes, prepSchedule };
}

export const occasionsService = {
  list(ownerId: string): OccasionPlan[] {
    return occasionsRepository.list(ownerId);
  },

  getDetail(ownerId: string, id: string): OccasionDetail {
    return buildDetail(findOwned(id, ownerId));
  },

  create(ownerId: string, input: OccasionCreateInput): OccasionDetail {
    validateRecipeIds(input.recipeIds);
    const occasion = occasionsRepository.create(ownerId, input);
    return buildDetail(occasion);
  },

  patch(ownerId: string, id: string, input: OccasionPatchInput): OccasionDetail {
    findOwned(id, ownerId);
    if (input.recipeIds) validateRecipeIds(input.recipeIds);
    const updated = occasionsRepository.patch(id, input);
    if (!updated) throw AppError.notFound(`Plano de ocasião ${id} não encontrado.`);
    return buildDetail(updated);
  },

  remove(ownerId: string, id: string): void {
    findOwned(id, ownerId);
    occasionsRepository.remove(id);
  },
};
