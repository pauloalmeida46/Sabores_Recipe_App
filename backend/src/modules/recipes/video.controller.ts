import { NextFunction, Request, Response } from 'express';
import { recipesService } from './recipes.service';
import { videoService } from './video.service';

export const videoController = {
  /**
   * US-040 — see video.service.ts's header for exactly what this does and
   * doesn't do. `getOrGenerate` is async (renders each caption card via
   * sharp before shelling out to ffmpeg) — Express 4 doesn't forward a
   * rejected promise to the error handler on its own, so this `.catch(next)`s
   * explicitly, same pattern as import.controller.ts's `fromUrl`.
   */
  get(req: Request, res: Response, next: NextFunction) {
    // Reuses getById's existing visibility check (404s a private recipe not
    // owned by the requester) instead of re-implementing it here.
    const recipe = recipesService.getById(req.params.id, req.userId);
    videoService
      .getOrGenerate(recipe.id, recipe.title, recipe.steps)
      .then((filePath) => res.sendFile(filePath))
      .catch(next);
  },
};
