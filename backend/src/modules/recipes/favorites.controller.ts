import { Request, Response } from 'express';
import { z } from 'zod';
import { favoritesService } from './favorites.service';

export const favoriteSchema = z.object({
  favorite: z.boolean(),
});

export const favoritesController = {
  list(req: Request, res: Response) {
    res.json({ recipes: favoritesService.list(req.userId!) });
  },

  setFavorite(req: Request, res: Response) {
    favoritesService.setFavorite(req.userId!, req.params.id, req.body.favorite);
    res.status(204).send();
  },
};
