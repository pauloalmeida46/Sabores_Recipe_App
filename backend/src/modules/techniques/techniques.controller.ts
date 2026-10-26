import { Request, Response } from 'express';
import { techniquesService } from './techniques.service';

export const techniquesController = {
  list(_req: Request, res: Response) {
    res.json({ techniques: techniquesService.list() });
  },

  getById(req: Request, res: Response) {
    res.json(techniquesService.getById(req.params.id, req.userId));
  },
};
