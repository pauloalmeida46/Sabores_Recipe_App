import { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { equipmentAdaptService } from './equipment-adapt.service';

export const equipmentAdaptController = {
  adapt(req: Request, res: Response) {
    const targetEquipment = req.body?.targetEquipment;
    if (!targetEquipment || typeof targetEquipment !== 'string') {
      throw AppError.badRequest('targetEquipment é obrigatório e deve ser uma string.');
    }
    // US-037 AC3 — equipmentAdaptService.adapt() returns `{ ok: false, message }`
    // (not a thrown error) when the pair isn't in the conversion table, so this
    // always responds 200; res.json() reflects whichever shape it returned.
    res.json(equipmentAdaptService.adapt(req.params.id, targetEquipment));
  },
};
