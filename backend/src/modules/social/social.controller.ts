import { Request, Response } from 'express';
import { z } from 'zod';
import { socialService } from './social.service';

export const commentTextSchema = z.object({
  text: z
    .string()
    .min(1, 'O comentário não pode ficar vazio.')
    .max(500, 'O comentário pode ter no máximo 500 caracteres.'),
});

export const socialController = {
  listUsers(req: Request, res: Response) {
    res.json({ users: socialService.listDiscoverableUsers(req.userId!) });
  },

  getPublicProfile(req: Request, res: Response) {
    res.json(socialService.getPublicProfile(req.userId!, req.params.id));
  },

  follow(req: Request, res: Response) {
    socialService.follow(req.userId!, req.params.userId);
    res.status(204).send();
  },

  unfollow(req: Request, res: Response) {
    socialService.unfollow(req.userId!, req.params.userId);
    res.status(204).send();
  },

  getFeed(req: Request, res: Response) {
    res.json(socialService.getFeed(req.userId!));
  },

  like(req: Request, res: Response) {
    socialService.like(req.userId!, req.params.id);
    res.status(204).send();
  },

  unlike(req: Request, res: Response) {
    socialService.unlike(req.userId!, req.params.id);
    res.status(204).send();
  },

  listComments(req: Request, res: Response) {
    res.json({ comments: socialService.listComments(req.params.id) });
  },

  addComment(req: Request, res: Response) {
    res.status(201).json(socialService.addComment(req.userId!, req.params.id, req.body.text));
  },
};
