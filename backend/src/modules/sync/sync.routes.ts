import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { syncController } from './sync.controller';

export const syncRouter = Router();

// Sync state is per-account — every route below requires auth.
syncRouter.use(requireAuth);

syncRouter.get('/changes', syncController.getChanges);
