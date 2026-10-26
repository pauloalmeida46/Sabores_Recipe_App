import { Router } from 'express';
import { optionalAuth } from '../../middleware/auth.middleware';
import { techniquesController } from './techniques.controller';

export const techniquesRouter = Router();

// optionalAuth so the bundled recipe list's `safety` reflects the caller's
// own restrictions when a session is present, same reasoning as recipes.routes.ts.
techniquesRouter.get('/', optionalAuth, techniquesController.list);
techniquesRouter.get('/:id', optionalAuth, techniquesController.getById);
