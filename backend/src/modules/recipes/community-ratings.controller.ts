import { Request, Response } from 'express';
import { communityRatingsService } from './community-ratings.service';

export const communityRatingsController = {
  /** GET /api/recipes/community-ratings — public aggregate data (US-051). */
  list(_req: Request, res: Response) {
    res.json({ communityRatings: communityRatingsService.list() });
  },
};
