import { Request, Response } from 'express';
import { costEstimateService } from './cost-estimate.service';

export const costEstimateController = {
  get(req: Request, res: Response) {
    res.json(costEstimateService.estimate(req.params.id, req.userId));
  },
};
