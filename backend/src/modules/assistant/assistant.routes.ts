import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate';
import { assistantController } from './assistant.controller';

const querySchema = z.object({
  intent: z.enum(['pantry_status', 'recipe_suggestion']),
});

export const assistantRouter = Router();

// Same bearer-token requireAuth as every other protected route in this app —
// see assistant.service.ts's doc comment for why (and for what a REAL
// Alexa/Google deployment would use instead, which is out of scope here).
assistantRouter.use(requireAuth);

assistantRouter.post('/query', validateBody(querySchema), assistantController.query);
