import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { importService } from './import.service';

/**
 * Both handlers below are the first recipes-module controllers whose work is
 * genuinely async (`fetch` for the URL path) — every other controller in
 * this module is synchronous and relies on Express 4 catching a *synchronous*
 * throw. Express 4 does NOT forward a rejected Promise to the error handler
 * on its own, so `fromUrl` explicitly `.catch(next)`s; `fromText` stays
 * synchronous but is still wrapped in try/catch for the same reason (defensive
 * consistency, even though AppError.badRequest thrown synchronously here
 * would already propagate fine).
 */
export const importController = {
  fromUrl(req: Request, res: Response, next: NextFunction) {
    const { url } = req.body ?? {};
    if (typeof url !== 'string' || !url.trim()) {
      next(AppError.badRequest('Informe uma URL para importar.'));
      return;
    }
    importService
      .fromUrl(url)
      .then((draft) => res.json(draft))
      .catch(next);
  },

  fromText(req: Request, res: Response, next: NextFunction) {
    const { text } = req.body ?? {};
    if (typeof text !== 'string') {
      next(AppError.badRequest('Informe o texto da receita para importar.'));
      return;
    }
    try {
      res.json(importService.fromText(text));
    } catch (err) {
      next(err);
    }
  },
};
