import { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { uploadsService } from './uploads.service';

export const uploadsController = {
  uploadImage(req: Request, res: Response) {
    if (!req.file) {
      throw AppError.badRequest('Nenhuma imagem enviada. Envie um arquivo no campo "image".');
    }
    res.status(201).json(uploadsService.saveImage(req.file));
  },
};
