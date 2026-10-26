import { store } from '../../db/store';
import { SafetyAcknowledgement } from './recipes.types';

export interface SafetyAcknowledgementCreateInput {
  ownerId: string;
  recipeId: string;
  stepId: string;
  tipId: string;
}

/**
 * Append-only log of food-safety tip confirmations (US-031). Kept in a
 * sibling file to recipes.repository.ts rather than folded into it — same
 * module, same architectural rule (only *.repository.ts imports store.ts),
 * but a different concern (append-only event log vs. recipe CRUD) — mirrors
 * pantry-events.repository.ts's split from pantry.repository.ts.
 */
export const safetyAcknowledgementsRepository = {
  create(input: SafetyAcknowledgementCreateInput): SafetyAcknowledgement {
    const ack: SafetyAcknowledgement = {
      id: crypto.randomUUID(),
      ownerId: input.ownerId,
      recipeId: input.recipeId,
      stepId: input.stepId,
      tipId: input.tipId,
      createdAt: new Date().toISOString(),
    };
    store.safetyAcknowledgements.set(ack.id, ack);
    return ack;
  },

  listByOwner(ownerId: string): SafetyAcknowledgement[] {
    return Array.from(store.safetyAcknowledgements.values())
      .filter((ack) => ack.ownerId === ownerId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
};
