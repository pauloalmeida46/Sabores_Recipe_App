import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth.middleware';
import { pantryController } from './pantry.controller';
import { pantryInsightsController } from './pantry-insights.controller';

const createSchema = z.object({
  name: z.string().trim().min(1, 'Nome é obrigatório.'),
  quantity: z.number({ invalid_type_error: 'Quantidade deve ser um número.' }).positive('Quantidade deve ser maior que zero.'),
  unit: z.string().trim().min(1, 'Unidade é obrigatória.'),
  category: z.string().trim().min(1, 'Categoria é obrigatória.'),
  expiresAt: z.string().datetime().nullable().optional().or(z.string().date().nullable().optional()),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  quantity: z.number().positive('Quantidade deve ser maior que zero.').optional(),
  unit: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  expiresAt: z.string().nullable().optional(),
  urgent: z.boolean().optional(),
  // US-064 — optional optimistic-concurrency check (see pantry.service.ts#update).
  expectedUpdatedAt: z.string().optional(),
});

const ackExpiryAlertsSchema = z.object({
  itemIds: z.array(z.string()).min(1, 'Informe ao menos um item.'),
});

export const pantryRouter = Router();

// Pantry is per-account — every route below requires auth.
pantryRouter.use(requireAuth);

pantryRouter.get('/summary', pantryController.summary);

// --- Insights (US-003/004/005) — specific routes registered before the
// generic '/' and '/:id' CRUD below, same ordering rule as recipes.routes.ts. ---
pantryRouter.get('/insights/expiry-alerts', pantryInsightsController.expiryAlerts);
pantryRouter.post(
  '/insights/expiry-alerts/ack',
  validateBody(ackExpiryAlertsSchema),
  pantryInsightsController.ackExpiryAlerts
);
pantryRouter.get('/insights/restock-suggestions', pantryInsightsController.restockSuggestions);
pantryRouter.get('/insights/waste-analysis', pantryInsightsController.wasteAnalysis);

pantryRouter.get('/', pantryController.list);
pantryRouter.post('/', validateBody(createSchema), pantryController.create);
pantryRouter.patch('/:id', validateBody(updateSchema), pantryController.update);
pantryRouter.delete('/:id', pantryController.remove);
