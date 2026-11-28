import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth.middleware';
import { AppError } from '../../utils/AppError';
import { planController } from './plan.controller';
import { MEAL_SLOTS, PlanSlotRef, WEEKDAYS } from './plan.types';

const setMealSchema = z.object({
  recipeId: z.string().nullable(),
});

// Destructive action — same explicit-confirm pattern as backupService.restore,
// so the API never trusts the UI's own confirmation Alert alone.
const clearWeekSchema = z.object({
  confirm: z.literal(true),
});

const slotRefSchema = z.object({
  weekday: z.string(),
  meal: z.string(),
});

// Shape-only (string fields present) — the actual enum membership check runs
// in `validateSwapSlots` below, alongside `validateWeekdayAndMeal`, so both
// routes report the same clear "weekday/meal inválido" message style.
const swapSchema = z.object({
  from: slotRefSchema,
  to: slotRefSchema,
});

// US-025 — see plan-schedule.service.ts's header comment for why this is a
// POST body (a frequently-growing list of step ids) rather than a CSV query
// param. The whole field is optional — an empty/missing list just means
// "nothing completed yet".
const daysScheduleSchema = z.object({
  completedStepIds: z.array(z.string()).optional().default([]),
});

export const planRouter = Router();

// Weekly plan is per-account — every route below requires auth.
planRouter.use(requireAuth);

function isValidWeekday(value: string): value is (typeof WEEKDAYS)[number] {
  return WEEKDAYS.includes(value as (typeof WEEKDAYS)[number]);
}

function isValidMeal(value: string): value is (typeof MEAL_SLOTS)[number] {
  return MEAL_SLOTS.includes(value as (typeof MEAL_SLOTS)[number]);
}

function validateWeekdayParam(req: Request, _res: Response, next: NextFunction) {
  if (!isValidWeekday(req.params.weekday)) {
    return next(AppError.badRequest(`weekday inválido: "${req.params.weekday}". Use um de ${WEEKDAYS.join(', ')}.`));
  }
  next();
}

function validateWeekdayAndMeal(req: Request, _res: Response, next: NextFunction) {
  if (!isValidWeekday(req.params.weekday)) {
    return next(AppError.badRequest(`weekday inválido: "${req.params.weekday}". Use um de ${WEEKDAYS.join(', ')}.`));
  }
  if (!isValidMeal(req.params.meal)) {
    return next(AppError.badRequest(`meal inválido: "${req.params.meal}". Use um de ${MEAL_SLOTS.join(', ')}.`));
  }
  next();
}

// US-026 — two recipe ids as query params (short, static values set once per
// check, same reasoning as search.controller.ts's filters — unlike
// `/:weekday/schedule`'s growing completedStepIds list, this never grows).
function validateCompatibilityQuery(req: Request, _res: Response, next: NextFunction) {
  const { recipeAId, recipeBId } = req.query;
  if (typeof recipeAId !== 'string' || typeof recipeBId !== 'string' || !recipeAId || !recipeBId) {
    return next(AppError.badRequest('Informe recipeAId e recipeBId como query params.'));
  }
  next();
}

/** Same weekday/meal enum check as `validateWeekdayAndMeal`, applied to both `from` and `to` in the swap body. */
function validateSwapSlots(req: Request, _res: Response, next: NextFunction) {
  const { from, to } = req.body as { from: PlanSlotRef; to: PlanSlotRef };
  for (const [label, slot] of [['from', from], ['to', to]] as const) {
    if (!isValidWeekday(slot.weekday)) {
      return next(AppError.badRequest(`${label}.weekday inválido: "${slot.weekday}". Use um de ${WEEKDAYS.join(', ')}.`));
    }
    if (!isValidMeal(slot.meal)) {
      return next(AppError.badRequest(`${label}.meal inválido: "${slot.meal}". Use um de ${MEAL_SLOTS.join(', ')}.`));
    }
  }
  next();
}

planRouter.get('/week/nutrition/comparison', planController.weekNutritionComparison);
planRouter.get('/week/nutrition', planController.weekNutrition);
planRouter.get('/week', planController.getWeek);
// "Limpar planejamento da semana" — empties every slot; requires an explicit
// confirm, same belt-and-suspenders spirit as backupService.restore.
planRouter.post('/week/clear', validateBody(clearWeekSchema), planController.clearWeek);
planRouter.put('/week/:weekday/:meal', validateWeekdayAndMeal, validateBody(setMealSchema), planController.setMeal);
// US-020 — auto-generate the whole week; no required body (an empty {} is fine).
planRouter.post('/generate', planController.generate);
// US-023 — same as above, but restricted to the account's favorites and
// gated on a minimum favorites count (see plan-generate-diet.service.ts).
planRouter.post('/generate-diet', planController.generateDiet);
// US-021 — tap-based "mover" swap between two slots (see plan.routes.ts's
// sibling comment in the frontend PlanScreen for why this isn't a real drag
// gesture: no drag-and-drop library is installed in this project).
planRouter.post('/swap', validateBody(swapSchema), validateSwapSlots, planController.swap);
// US-025 — cross-recipe optimized prep schedule for one weekday (POST so an
// evolving completed-step-ids list can be sent as a body — see
// plan-schedule.service.ts's header comment for why this isn't a GET).
planRouter.post(
  '/:weekday/schedule',
  validateWeekdayParam,
  validateBody(daysScheduleSchema),
  planController.daySchedule
);
// US-026 — equipment-conflict check between two recipes planned for the same meal.
planRouter.get('/compatibility', validateCompatibilityQuery, planController.compatibility);
