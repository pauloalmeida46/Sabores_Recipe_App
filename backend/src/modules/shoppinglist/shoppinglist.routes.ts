import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate';
import {
  addItemSchema,
  bulkAddItemsSchema,
  patchItemSchema,
  shoppingListController,
} from './shoppinglist.controller';

export const shoppingListRouter = Router();

// The shopping list is per-account — every route below requires auth.
shoppingListRouter.use(requireAuth);

// --- Specific routes before the generic /items/:id, same ordering rule as recipes.routes.ts/pantry.routes.ts. ---
shoppingListRouter.get('/insights', shoppingListController.getInsights);
shoppingListRouter.get('/seasonal', shoppingListController.getSeasonal);

shoppingListRouter.get('/', shoppingListController.getList);
shoppingListRouter.post('/items/bulk', validateBody(bulkAddItemsSchema), shoppingListController.addItemsBulk);
shoppingListRouter.post('/items', validateBody(addItemSchema), shoppingListController.addItem);
shoppingListRouter.patch('/items/:id', validateBody(patchItemSchema), shoppingListController.patchItem);
shoppingListRouter.delete('/items/:id', shoppingListController.removeItem);
shoppingListRouter.delete('/', shoppingListController.clearAll);
