import { Request, Response } from 'express';
import { cookingService } from './cooking.service';

export const cookingController = {
  getSession(req: Request, res: Response) {
    // US-055 — optional ?variantId= applies that variant's stepOverrides on top of the base steps.
    const variantId = typeof req.query.variantId === 'string' ? req.query.variantId : undefined;
    res.json(cookingService.getSession(req.params.id, variantId));
  },

  completeStep(req: Request, res: Response) {
    res.json(cookingService.completeStep(req.params.id, req.params.stepId, req.userId));
  },

  saveVariant(req: Request, res: Response) {
    const { label, stepOverrides } = req.body;
    res.status(201).json(cookingService.saveVariant(req.userId!, req.params.id, label, stepOverrides ?? []));
  },

  ackSafetyTip(req: Request, res: Response) {
    const { tipId } = req.body;
    res.status(201).json(cookingService.ackSafetyTip(req.userId!, req.params.id, req.params.stepId, tipId));
  },

  listVariants(req: Request, res: Response) {
    res.json({ variants: cookingService.listVariants(req.userId!, req.params.id) });
  },

  getVariantRating(req: Request, res: Response) {
    res.json({ rating: cookingService.getVariantRating(req.params.id, req.params.variantId, req.userId!) });
  },

  upsertVariantRating(req: Request, res: Response) {
    res.json(cookingService.upsertVariantRating(req.params.id, req.params.variantId, req.userId!, req.body));
  },
};
