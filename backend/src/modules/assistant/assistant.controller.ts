import { Request, Response } from 'express';
import { assistantService } from './assistant.service';

export const assistantController = {
  query(req: Request, res: Response) {
    res.json(assistantService.query(req.userId!, req.body.intent));
  },
};
