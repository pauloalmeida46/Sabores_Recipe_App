import { Request, Response } from 'express';
import { collectionsService } from './collections.service';

export const collectionsController = {
  list(req: Request, res: Response) {
    res.json({ collections: collectionsService.list(req.userId!) });
  },

  create(req: Request, res: Response) {
    res.status(201).json(collectionsService.create(req.userId!, req.body.name));
  },

  patch(req: Request, res: Response) {
    res.json(collectionsService.patch(req.userId!, req.params.id, req.body));
  },

  remove(req: Request, res: Response) {
    collectionsService.remove(req.userId!, req.params.id);
    res.status(204).send();
  },

  addRecipe(req: Request, res: Response) {
    res.json(collectionsService.addRecipe(req.userId!, req.params.id, req.body.recipeId));
  },

  removeRecipe(req: Request, res: Response) {
    res.json(collectionsService.removeRecipe(req.userId!, req.params.id, req.params.recipeId));
  },

  share(req: Request, res: Response) {
    res.status(201).json(collectionsService.share(req.userId!, req.params.id));
  },

  getShared(req: Request, res: Response) {
    res.json(collectionsService.getShared(req.params.token));
  },
};
