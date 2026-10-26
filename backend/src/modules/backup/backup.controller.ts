import { Request, Response } from 'express';
import { backupService } from './backup.service';

export const backupController = {
  list(_req: Request, res: Response) {
    res.json(backupService.listBackups());
  },

  restore(req: Request, res: Response) {
    res.json(backupService.restore(req.body));
  },

  exportEncrypted(req: Request, res: Response) {
    res.json(backupService.exportEncrypted(req.userId!, req.body.password));
  },

  importEncrypted(req: Request, res: Response) {
    res.json(backupService.importEncrypted(req.userId!, req.body.password, req.body.file));
  },
};
