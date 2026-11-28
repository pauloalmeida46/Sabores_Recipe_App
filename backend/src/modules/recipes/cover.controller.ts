import { Request, Response, NextFunction } from 'express';
import { coverService } from './cover.service';

export const coverController = {
  /** US-050-adjacent cosmetic fix — see cover.service.ts's header for what this is (and isn't). */
  async get(req: Request, res: Response, next: NextFunction) {
    try {
      const filePath = await coverService.getOrGenerate(req.params.bucket);
      res.sendFile(filePath);
    } catch (err) {
      next(err);
    }
  },
};
