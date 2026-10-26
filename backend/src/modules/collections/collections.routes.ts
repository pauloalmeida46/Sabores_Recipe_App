import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth.middleware';
import { collectionsController } from './collections.controller';

const createSchema = z.object({
  name: z.string().trim().min(1, 'O nome da coleção é obrigatório.'),
});

const patchSchema = z.object({
  name: z.string().trim().min(1).optional(),
  recipeIds: z.array(z.string()).optional(),
});

const addRecipeSchema = z.object({
  recipeId: z.string().min(1, 'recipeId é obrigatório.'),
});

export const collectionsRouter = Router();

// Reading a shared collection never requires a session — AC2/AC3 explicitly
// describe a recipient who just has a token, not an account. Registered
// before `requireAuth` below so it alone stays public.
collectionsRouter.get('/shared/:token', collectionsController.getShared);

// Every other collections route is per-account.
collectionsRouter.use(requireAuth);

collectionsRouter.get('/', collectionsController.list);
collectionsRouter.post('/', validateBody(createSchema), collectionsController.create);
collectionsRouter.patch('/:id', validateBody(patchSchema), collectionsController.patch);
collectionsRouter.delete('/:id', collectionsController.remove);
collectionsRouter.post('/:id/recipes', validateBody(addRecipeSchema), collectionsController.addRecipe);
collectionsRouter.delete('/:id/recipes/:recipeId', collectionsController.removeRecipe);
collectionsRouter.post('/:id/share', collectionsController.share);
