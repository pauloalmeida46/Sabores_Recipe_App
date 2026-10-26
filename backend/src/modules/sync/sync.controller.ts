import { Request, Response } from 'express';
import { syncService } from './sync.service';

export const syncController = {
  getChanges(req: Request, res: Response) {
    res.json(syncService.getChangesSince(req.userId!, req.query.since));
  },
};
