import { Request, Response } from 'express';
import { z } from 'zod';
import { collaborativeTagsService } from './collaborative-tags.service';

export const tagVoteSchema = z.object({
  tag: z.string().trim().min(1, 'A tag é obrigatória.').max(40, 'A tag pode ter no máximo 40 caracteres.'),
});

export const collaborativeTagsController = {
  vote(req: Request, res: Response) {
    collaborativeTagsService.voteTag(req.params.id, req.userId!, req.body.tag);
    res.status(201).json({ ok: true });
  },

  list(req: Request, res: Response) {
    res.json({ tags: collaborativeTagsService.listVisibleTags(req.params.id) });
  },
};
