import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate';
import { backupController } from './backup.controller';

const exportSchema = z.object({
  password: z.string().min(8, 'A senha deve ter ao menos 8 caracteres.'),
});

const encryptedFileSchema = z.object({
  salt: z.string().min(1),
  iv: z.string().min(1),
  authTag: z.string().min(1),
  ciphertext: z.string().min(1),
  sha256: z.string().min(1),
  createdAt: z.string().min(1),
});

const importSchema = z.object({
  password: z.string().min(1, 'Senha é obrigatória.'),
  file: encryptedFileSchema,
});

export const backupRouter = Router();

// Backup/restore is per-account — every route below requires auth.
backupRouter.use(requireAuth);

backupRouter.get('/list', backupController.list);
// `restore`'s own `{ confirm: true }` requirement is validated inside
// backup.service.ts (for a tailored error message) rather than via zod here.
backupRouter.post('/restore', backupController.restore);
backupRouter.post('/export-encrypted', validateBody(exportSchema), backupController.exportEncrypted);
backupRouter.post('/import-encrypted', validateBody(importSchema), backupController.importEncrypted);
