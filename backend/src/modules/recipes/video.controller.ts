import { Request, Response } from 'express';
import { recipesService } from './recipes.service';
import { videoService } from './video.service';

export const videoController = {
  /** US-040 — see video.service.ts's header for exactly what this does and doesn't do. */
  get(req: Request, res: Response) {
    // Reuses getById's existing visibility check (404s a private recipe not
    // owned by the requester) instead of re-implementing it here.
    const recipe = recipesService.getById(req.params.id, req.userId);
    const filePath = videoService.getOrGenerate(recipe.id, recipe.title, recipe.steps);
    res.sendFile(filePath);
  },
};
