import { Request, Response } from 'express';
import { z } from 'zod';
import { ratingsService } from './ratings.service';

export const ratingSchema = z.object({
  stars: z.number().int().min(1, 'Escolha de 1 a 5 estrelas.').max(5, 'Escolha de 1 a 5 estrelas.'),
  perceivedDifficulty: z.enum(['Mais fácil', 'Como esperado', 'Mais difícil']),
  timeSpentMin: z.number().int().positive('O tempo gasto precisa ser maior que zero.').max(1440).nullable().optional(),
  comment: z.string().max(1000, 'O comentário pode ter no máximo 1000 caracteres.').optional(),
  // US-034 (RF60-61): optional — leaving it unanswered is a valid choice (AC2).
  measureFeedback: z.enum(['correct', 'too_little', 'too_much']).optional(),
});

export const ratingsController = {
  getMine(req: Request, res: Response) {
    res.json({ rating: ratingsService.getMine(req.params.id, req.userId!) });
  },

  upsert(req: Request, res: Response) {
    res.json(ratingsService.upsert(req.params.id, req.userId!, req.body));
  },
};
