import { Router } from 'express';
import { imageUpload } from '../../middleware/upload';
import { requireAuth } from '../../middleware/auth.middleware';
import { uploadsController } from './uploads.controller';

export const uploadsRouter = Router();

// Only logged-in users can upload (same rule as creating a recipe).
uploadsRouter.post('/images', requireAuth, imageUpload.single('image'), uploadsController.uploadImage);
