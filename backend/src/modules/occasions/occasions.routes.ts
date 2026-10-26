import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth.middleware';
import { occasionsController } from './occasions.controller';

const createSchema = z.object({
  title: z.string().trim().min(1, 'Título é obrigatório.'),
  eventDate: z.string().trim().min(1, 'Data do evento é obrigatória.'),
  guestCount: z
    .number({ invalid_type_error: 'Número de convidados deve ser um número.' })
    .int()
    .positive('Número de convidados deve ser maior que zero.'),
  recipeIds: z.array(z.string()).min(1, 'Selecione ao menos uma receita para o cardápio.'),
});

const updateSchema = z.object({
  title: z.string().trim().min(1).optional(),
  eventDate: z.string().trim().min(1).optional(),
  guestCount: z.number().int().positive('Número de convidados deve ser maior que zero.').optional(),
  recipeIds: z.array(z.string()).optional(),
});

export const occasionsRouter = Router();

// Occasion plans are per-account — every route below requires auth.
occasionsRouter.use(requireAuth);

occasionsRouter.get('/', occasionsController.list);
occasionsRouter.post('/', validateBody(createSchema), occasionsController.create);
occasionsRouter.get('/:id', occasionsController.getById);
occasionsRouter.patch('/:id', validateBody(updateSchema), occasionsController.update);
occasionsRouter.delete('/:id', occasionsController.remove);
