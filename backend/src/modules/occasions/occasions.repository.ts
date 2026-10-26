import { store } from '../../db/store';
import { OccasionCreateInput, OccasionPatchInput, OccasionPlan } from './occasions.types';

export const occasionsRepository = {
  list(ownerId: string): OccasionPlan[] {
    return Array.from(store.occasionPlans.values())
      .filter((o) => o.ownerId === ownerId)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  },

  findById(id: string): OccasionPlan | undefined {
    return store.occasionPlans.get(id);
  },

  create(ownerId: string, input: OccasionCreateInput): OccasionPlan {
    const now = new Date().toISOString();
    const occasion: OccasionPlan = {
      id: crypto.randomUUID(),
      ownerId,
      title: input.title,
      eventDate: input.eventDate,
      guestCount: input.guestCount,
      recipeIds: input.recipeIds,
      createdAt: now,
      updatedAt: now,
    };
    store.occasionPlans.set(occasion.id, occasion);
    return occasion;
  },

  patch(id: string, input: OccasionPatchInput): OccasionPlan | undefined {
    const existing = store.occasionPlans.get(id);
    if (!existing) return undefined;
    const updated: OccasionPlan = {
      ...existing,
      title: input.title ?? existing.title,
      eventDate: input.eventDate ?? existing.eventDate,
      guestCount: input.guestCount ?? existing.guestCount,
      recipeIds: input.recipeIds ?? existing.recipeIds,
      updatedAt: new Date().toISOString(),
    };
    store.occasionPlans.set(id, updated);
    return updated;
  },

  remove(id: string): boolean {
    return store.occasionPlans.delete(id);
  },
};
