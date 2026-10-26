import { store } from '../../db/store';
import { PantryEvent, PantryEventType } from './pantry.types';

export interface PantryEventCreateInput {
  ownerId: string;
  itemId: string;
  itemName: string;
  category: string;
  quantity: number;
  unit: string;
  type: PantryEventType;
}

/**
 * Consumption/discard history log (US-004, US-005). Kept in a sibling file
 * to pantry.repository.ts rather than folded into it — same module, same
 * architectural rule (only *.repository.ts imports store.ts), but a
 * different concern (append-only event log vs. mutable item CRUD).
 */
export const pantryEventsRepository = {
  create(input: PantryEventCreateInput): PantryEvent {
    const event: PantryEvent = {
      id: crypto.randomUUID(),
      ownerId: input.ownerId,
      itemId: input.itemId,
      itemName: input.itemName,
      category: input.category,
      quantity: input.quantity,
      unit: input.unit,
      type: input.type,
      createdAt: new Date().toISOString(),
    };
    store.pantryEvents.set(event.id, event);
    return event;
  },

  listByOwner(ownerId: string): PantryEvent[] {
    return Array.from(store.pantryEvents.values())
      .filter((event) => event.ownerId === ownerId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
};
