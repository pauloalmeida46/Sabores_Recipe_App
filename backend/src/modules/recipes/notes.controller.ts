import { Request, Response } from 'express';
import { z } from 'zod';
import { notesService } from './notes.service';

export const noteTextSchema = z.object({
  text: z.string().min(1, 'O texto da anotação é obrigatório.').max(2000, 'A anotação pode ter no máximo 2000 caracteres.'),
});

export const notesController = {
  list(req: Request, res: Response) {
    res.json({ notes: notesService.list(req.userId!, req.params.id) });
  },

  create(req: Request, res: Response) {
    res.status(201).json(notesService.create(req.userId!, req.params.id, req.body.text));
  },

  update(req: Request, res: Response) {
    res.json(notesService.update(req.userId!, req.params.noteId, req.body.text));
  },

  remove(req: Request, res: Response) {
    notesService.remove(req.userId!, req.params.noteId);
    res.status(204).send();
  },
};
