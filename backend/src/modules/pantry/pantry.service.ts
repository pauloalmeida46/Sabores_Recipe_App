import { AppError } from '../../utils/AppError';
import { pantryRepository } from './pantry.repository';
import { pantryEventsRepository } from './pantry-events.repository';
import { cookHistoryRepository } from '../recipes/cook-history.repository';
import { PantryEventType, PantryItem, PantryItemCreateInput, PantryPatchInput, PantrySummary } from './pantry.types';

export const pantryService = {
  list(ownerId: string): PantryItem[] {
    return pantryRepository.list(ownerId);
  },

  getSummary(ownerId: string): PantrySummary {
    const items = pantryRepository.list(ownerId);
    const now = Date.now();
    const soonThresholdMs = 4 * 24 * 60 * 60 * 1000; // 4 days, mirrors "vence em X dias" mock tone
    const byCategory: Record<string, number> = {};
    let expiringSoon = 0;
    for (const item of items) {
      byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
      if (item.expiresAt) {
        const diff = new Date(item.expiresAt).getTime() - now;
        if (diff >= 0 && diff <= soonThresholdMs) expiringSoon += 1;
      }
    }
    // US-048's cook-history tracking exists for real since Sprint 2 (see
    // cook-history.repository.ts) — this used to be a Sprint 1 placeholder
    // (`preparedThisMonth: 12`, always, for every account) because that
    // history didn't exist yet; it was just never wired up afterwards.
    const nowDate = new Date();
    const preparedThisMonth = cookHistoryRepository.listByOwner(ownerId).filter((entry) => {
      const completed = new Date(entry.completedAt);
      return completed.getFullYear() === nowDate.getFullYear() && completed.getMonth() === nowDate.getMonth();
    }).length;

    return {
      total: items.length,
      expiringSoon,
      preparedThisMonth,
      byCategory,
    };
  },

  create(ownerId: string, input: PantryItemCreateInput): PantryItem {
    const existing = pantryRepository.findByNormalizedNameAndUnit(ownerId, input.name, input.unit);
    if (existing) {
      return pantryRepository.incrementQuantity(existing.id, input.quantity);
    }
    return pantryRepository.create(ownerId, input);
  },

  update(ownerId: string, id: string, patch: PantryPatchInput): PantryItem {
    if (patch.quantity !== undefined && patch.quantity <= 0) {
      throw AppError.badRequest('Quantidade deve ser maior que zero.');
    }
    const existing = pantryRepository.findById(id);
    if (!existing || existing.ownerId !== ownerId) {
      throw AppError.notFound(`Item de despensa ${id} não encontrado.`);
    }

    // US-064 (RF112) — "latest-timestamp-wins" conflict resolution: a caller
    // that read this item at some point and now wants to edit it may send
    // back the `updatedAt` it last saw. If the item has since been changed
    // elsewhere (another device), that timestamp no longer matches — reject
    // the stale write with 409 and hand back the current (newer) state
    // instead of silently clobbering it. Omitting `expectedUpdatedAt` (every
    // caller before this feature, and still every caller that doesn't care
    // about conflicts) skips this check entirely — unconditional write,
    // exactly like before.
    const { expectedUpdatedAt, ...rest } = patch;
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== existing.updatedAt) {
      throw AppError.conflict(
        'Este item foi atualizado em outro dispositivo desde a última sincronização. Veja o estado mais recente e tente novamente.',
        { currentItem: existing }
      );
    }

    const updated = pantryRepository.update(id, rest);
    if (!updated) throw AppError.notFound(`Item de despensa ${id} não encontrado.`);
    return updated;
  },

  remove(ownerId: string, id: string, reason: PantryEventType = 'consumido'): void {
    const existing = pantryRepository.findById(id);
    if (!existing || existing.ownerId !== ownerId) {
      throw AppError.notFound(`Item de despensa ${id} não encontrado.`);
    }
    // US-004/005: log the consumption/discard event with the item's last
    // known quantity/unit/category BEFORE it's deleted, so restock and waste
    // insights have history to work from. Existing delete response (204, no
    // body) is unchanged.
    pantryEventsRepository.create({
      ownerId,
      itemId: existing.id,
      itemName: existing.name,
      category: existing.category,
      quantity: existing.quantity,
      unit: existing.unit,
      type: reason,
    });
    pantryRepository.remove(id);
  },
};
