import { Request, Response } from 'express';
import { suggestionsService } from './suggestions.service';
import { leftoversService } from './leftovers.service';

export const suggestionsController = {
  list(req: Request, res: Response) {
    res.json(suggestionsService.list(req.userId!));
  },

  /** US-006 — GET /api/recipes/leftover-suggestions. */
  leftovers(req: Request, res: Response) {
    res.json(leftoversService.suggest(req.userId!));
  },
};
