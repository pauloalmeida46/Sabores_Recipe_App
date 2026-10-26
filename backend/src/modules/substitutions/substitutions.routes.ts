import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate';
import { substitutionsController } from './substitutions.controller';
import { setCustomPriceSchema, shoppingListController } from '../shoppinglist/shoppinglist.controller';

export const substitutionsRouter = Router();

// US-042 — optionalAuth so this stays public/browsable (same reasoning as
// recipes.routes.ts's /search, /:id, etc.) but personalizes the ranking
// against the requesting account's pantry when a valid session is present.
substitutionsRouter.get('/:name/substitutions', optionalAuth, substitutionsController.lookup);

// US-060 — per-account custom ingredient price override, used by the recipe
// cost-estimate feature. Lives in the shoppinglist module (same store map as
// the rest of that feature's data) but mounted here since this router
// already owns the `/api/ingredients/:name/...` namespace.
substitutionsRouter.put(
  '/:name/custom-price',
  requireAuth,
  validateBody(setCustomPriceSchema),
  shoppingListController.setCustomPrice
);
