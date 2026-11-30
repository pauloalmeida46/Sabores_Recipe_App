import { Request, Response } from 'express';
import { z } from 'zod';
import { shoppinglistService } from './shoppinglist.service';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export const addItemSchema = z.object({
  name: z.string().trim().min(1, 'Nome é obrigatório.'),
  quantity: z.number({ invalid_type_error: 'Quantidade deve ser um número.' }).positive('Quantidade deve ser maior que zero.'),
  unit: z.string().trim().min(1, 'Unidade é obrigatória.'),
  category: z.string().trim().min(1).optional(),
});

export const bulkAddItemsSchema = z.object({
  items: z.array(addItemSchema).min(1, 'Informe ao menos um item.'),
});

export const patchItemSchema = z
  .object({
    checked: z.boolean().optional(),
    quantity: z.number().positive('Quantidade deve ser maior que zero.').optional(),
  })
  .refine((data) => data.checked !== undefined || data.quantity !== undefined, {
    message: 'Informe "checked" e/ou "quantity".',
  });

export const setCustomPriceSchema = z.object({
  price: z.number().min(0).optional(),
});

export const shoppingListController = {
  getList(req: Request, res: Response) {
    res.json(shoppinglistService.getShoppingList(req.userId!));
  },

  getInsights(req: Request, res: Response) {
    res.json(shoppinglistService.getInsights(req.userId!));
  },

  getSeasonal(req: Request, res: Response) {
    const requested = req.query.month;
    const month = typeof requested === 'string' && MONTH_PATTERN.test(requested) ? requested : currentMonth();
    res.json(shoppinglistService.getSeasonal(req.userId!, month));
  },

  addItem(req: Request, res: Response) {
    res.status(201).json(shoppinglistService.addManualItem(req.userId!, req.body));
  },

  addItemsBulk(req: Request, res: Response) {
    res.status(201).json({ items: shoppinglistService.addManualItemsBulk(req.userId!, req.body.items) });
  },

  patchItem(req: Request, res: Response) {
    res.json(shoppinglistService.patchItem(req.userId!, req.params.id, req.body));
  },

  removeItem(req: Request, res: Response) {
    shoppinglistService.deleteItem(req.userId!, req.params.id);
    res.status(204).send();
  },

  clearAll(req: Request, res: Response) {
    shoppinglistService.clearAll(req.userId!);
    res.status(204).send();
  },

  /** Mounted on /api/ingredients (substitutions.routes.ts) — see that file for why. */
  setCustomPrice(req: Request, res: Response) {
    shoppinglistService.setCustomPrice(req.userId!, req.params.name, req.body.price);
    res.status(204).send();
  },
};
