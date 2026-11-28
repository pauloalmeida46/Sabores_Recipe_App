import { Request, Response } from 'express';
import { z } from 'zod';
import { cookHistoryService } from './cook-history.service';

export const cookHistoryPatchSchema = z.object({
  note: z.string().max(1000, 'A anotação pode ter no máximo 1000 caracteres.').optional(),
  photoUrl: z.string().nullable().optional(),
  /** US-006 — "sobrou comida?" checkbox on RateRecipeScreen. */
  hadLeftovers: z.boolean().optional(),
});

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function num(v: unknown): number | undefined {
  const s = str(v);
  if (s === undefined) return undefined;
  const n = Number(s);
  return Number.isNaN(n) ? undefined : n;
}

export const cookHistoryController = {
  list(req: Request, res: Response) {
    const q = req.query;
    const entries = cookHistoryService.list(req.userId!, {
      dateFrom: str(q.dateFrom),
      dateTo: str(q.dateTo),
      minRating: num(q.minRating),
      maxRating: num(q.maxRating),
    });
    res.json({ entries });
  },

  patch(req: Request, res: Response) {
    res.json(cookHistoryService.patch(req.userId!, req.params.entryId, req.body));
  },
};
