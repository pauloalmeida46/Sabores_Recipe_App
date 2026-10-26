import { Request, Response } from 'express';
import { accompanimentsService } from './accompaniments.service';

export const accompanimentsController = {
  list(req: Request, res: Response) {
    res.json({ recipes: accompanimentsService.suggest(req.params.id, req.userId) });
  },
};
