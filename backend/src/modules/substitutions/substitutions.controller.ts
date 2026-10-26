import { Request, Response } from 'express';
import { substitutionsService } from './substitutions.service';

export const substitutionsController = {
  lookup(req: Request, res: Response) {
    // US-042 — req.userId is only set when a valid token was sent (route is
    // optionalAuth-gated); substitutionsService.lookup() treats it as
    // optional and falls back to the non-personalized ranking when absent.
    res.json(substitutionsService.lookup(req.params.name, req.userId));
  },
};
