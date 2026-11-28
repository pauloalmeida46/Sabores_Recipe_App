import { Router } from 'express';
import { coverController } from './cover.controller';

export const coverRouter = Router();

coverRouter.get('/:bucket', coverController.get);
