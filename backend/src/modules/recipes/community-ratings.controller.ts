import { Request, Response } from 'express';
import { communityRatingsService } from './community-ratings.service';

export const communityRatingsController = {
  /** GET /api/recipes/community-ratings — aggregate data scoped to this account's visible recipes (US-051). */
  list(req: Request, res: Response) {
    res.json({ communityRatings: communityRatingsService.list(req.userId) });
  },
};
