import { Request, Response } from 'express';
import { occasionsService } from './occasions.service';

export const occasionsController = {
  list(req: Request, res: Response) {
    res.json({ occasions: occasionsService.list(req.userId!) });
  },

  getById(req: Request, res: Response) {
    res.json(occasionsService.getDetail(req.userId!, req.params.id));
  },

  create(req: Request, res: Response) {
    res.status(201).json(occasionsService.create(req.userId!, req.body));
  },

  update(req: Request, res: Response) {
    res.json(occasionsService.patch(req.userId!, req.params.id, req.body));
  },

  remove(req: Request, res: Response) {
    occasionsService.remove(req.userId!, req.params.id);
    res.status(204).send();
  },
};
