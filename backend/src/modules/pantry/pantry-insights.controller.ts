import { Request, Response } from 'express';
import { pantryInsightsService } from './pantry-insights.service';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export const pantryInsightsController = {
  expiryAlerts(req: Request, res: Response) {
    const newOnly = req.query.newOnly === 'true';
    res.json(pantryInsightsService.getExpiryAlerts(req.userId!, newOnly));
  },

  ackExpiryAlerts(req: Request, res: Response) {
    pantryInsightsService.ackExpiryAlerts(req.userId!, req.body.itemIds);
    res.status(204).send();
  },

  restockSuggestions(req: Request, res: Response) {
    res.json({ suggestions: pantryInsightsService.getRestockSuggestions(req.userId!) });
  },

  wasteAnalysis(req: Request, res: Response) {
    const requested = req.query.month;
    const month = typeof requested === 'string' && MONTH_PATTERN.test(requested) ? requested : currentMonth();
    res.json(pantryInsightsService.getWasteAnalysis(req.userId!, month));
  },
};
