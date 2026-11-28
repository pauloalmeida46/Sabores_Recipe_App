import { Request, Response } from 'express';
import { difficultyService } from './difficulty.service';
import { attachSafetyToMany } from '../safety/safety.service';

export const difficultyController = {
  progressionSuggestions(req: Request, res: Response) {
    const candidates = difficultyService.progressionSuggestions(req.userId!);
    const suggestions = attachSafetyToMany(candidates, req.userId).filter((r) => r.safety !== 'unsafe');
    res.json({ suggestions });
  },
};
