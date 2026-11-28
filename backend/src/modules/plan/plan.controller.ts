import { Request, Response } from 'express';
import { planService } from './plan.service';
import { planGenerateService } from './plan-generate.service';
import { planGenerateDietService } from './plan-generate-diet.service';
import { planScheduleService } from './plan-schedule.service';
import { compatibilityService } from './compatibility.service';
import { MealSlot, PlanSlotRef, Weekday } from './plan.types';

export const planController = {
  getWeek(req: Request, res: Response) {
    res.json(planService.getWeek(req.userId!));
  },

  clearWeek(req: Request, res: Response) {
    res.json(planService.clearWeek(req.userId!));
  },

  setMeal(req: Request, res: Response) {
    const weekday = req.params.weekday as Weekday;
    const meal = req.params.meal as MealSlot;
    const day = planService.setMeal(req.userId!, weekday, meal, req.body.recipeId);
    res.json(day);
  },

  generate(req: Request, res: Response) {
    res.json(planGenerateService.generate(req.userId!));
  },

  generateDiet(req: Request, res: Response) {
    res.json(planGenerateDietService.generate(req.userId!));
  },

  daySchedule(req: Request, res: Response) {
    const weekday = req.params.weekday as Weekday;
    const completedStepIds: string[] = Array.isArray(req.body?.completedStepIds) ? req.body.completedStepIds : [];
    res.json(planScheduleService.buildSchedule(req.userId!, weekday, completedStepIds));
  },

  swap(req: Request, res: Response) {
    const { from, to } = req.body as { from: PlanSlotRef; to: PlanSlotRef };
    res.json(planService.swap(req.userId!, from, to));
  },

  weekNutrition(req: Request, res: Response) {
    res.json(planService.weekNutrition(req.userId!));
  },

  weekNutritionComparison(req: Request, res: Response) {
    res.json(planService.weekNutritionComparison(req.userId!));
  },

  compatibility(req: Request, res: Response) {
    const { recipeAId, recipeBId } = req.query as { recipeAId: string; recipeBId: string };
    res.json(compatibilityService.check(recipeAId, recipeBId));
  },
};
