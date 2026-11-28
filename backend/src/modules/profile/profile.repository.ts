import { store } from '../../db/store';
import { createDefaultProfile } from '../../db/seed-data';
import { EquipmentItem, Profile, ProfilePatchInput, Restriction, RestrictionKind } from './profile.types';
import { normalizeText } from '../../utils/normalize';
import { ALLERGENS, AllergenKey } from '../allergens/allergens';

export const profileRepository = {
  find(ownerId: string): Profile | undefined {
    return store.profiles.get(ownerId);
  },

  /**
   * Creates a fresh default profile for `ownerId` if one doesn't already
   * exist — idempotent. Called at signup (auth.service.ts) so every account
   * has exactly one profile from the moment it exists, and defensively on
   * first access here too in case an account somehow predates provisioning.
   */
  ensure(ownerId: string): Profile {
    const existing = store.profiles.get(ownerId);
    if (existing) return existing;
    const profile = createDefaultProfile(ownerId);
    store.profiles.set(ownerId, profile);
    return profile;
  },

  patch(ownerId: string, input: ProfilePatchInput): Profile | undefined {
    const profile = store.profiles.get(ownerId);
    if (!profile) return undefined;
    if (input.name !== undefined) profile.name = input.name;
    if (input.firstName !== undefined) profile.firstName = input.firstName;
    if (input.skillLevel !== undefined) profile.skillLevel = input.skillLevel;
    if (input.preferences) Object.assign(profile.preferences, input.preferences);
    if (input.dailyGoals) Object.assign(profile.dailyGoals, input.dailyGoals);
    if (input.equipment) profile.equipment = input.equipment;
    // US-051 — simple optional fields, patched the same way as the rest.
    if (input.age !== undefined) profile.age = input.age;
    if (input.region !== undefined) profile.region = input.region;
    // US-024 — same pattern; `bmi` is NOT patched here, it's derived on every read (see profile.service.ts).
    if (input.heightCm !== undefined) profile.heightCm = input.heightCm;
    if (input.currentWeightKg !== undefined) profile.currentWeightKg = input.currentWeightKg;
    if (input.goalWeightKg !== undefined) profile.goalWeightKg = input.goalWeightKg;
    return profile;
  },

  listRestrictions(ownerId: string): Restriction[] | undefined {
    return store.profiles.get(ownerId)?.restrictions;
  },

  addRestriction(ownerId: string, label: string, kind: RestrictionKind, allergenKey?: string): Restriction | undefined {
    const profile = store.profiles.get(ownerId);
    if (!profile) return undefined;
    const restriction: Restriction = {
      id: crypto.randomUUID(),
      label,
      kind,
      // Prefer an explicitly given allergen name (e.g. "nozes") — falling back to
      // the full label would normalize to something like "alergia a nozes",
      // which never matches an ingredient's `allergens` tag (e.g. "nozes") and
      // silently makes the restriction a no-op for the safety-certification check.
      allergenKey: kind === 'allergy' ? normalizeText(allergenKey || label) : undefined,
      active: true,
    };
    profile.restrictions.push(restriction);
    return restriction;
  },

  removeRestriction(ownerId: string, id: string): boolean {
    const profile = store.profiles.get(ownerId);
    if (!profile) return false;
    const before = profile.restrictions.length;
    profile.restrictions = profile.restrictions.filter((r) => r.id !== id);
    return profile.restrictions.length < before;
  },

  /**
   * Turns on the restriction for each allergen in `keys` (creating it if the
   * account doesn't have one yet) and turns off the others from the fixed
   * list. Existing restrictions keep their own label (e.g. "Doença celíaca").
   */
  setBlockedAllergens(ownerId: string, keys: AllergenKey[]): Profile | undefined {
    const profile = store.profiles.get(ownerId);
    if (!profile) return undefined;
    const wanted = new Set(keys.map(normalizeText));
    for (const allergen of ALLERGENS) {
      const norm = normalizeText(allergen.key);
      const matching = profile.restrictions.filter((r) => r.allergenKey && normalizeText(r.allergenKey) === norm);
      if (matching.length > 0) {
        for (const r of matching) r.active = wanted.has(norm);
      } else if (wanted.has(norm)) {
        profile.restrictions.push({
          id: crypto.randomUUID(),
          label: allergen.label,
          kind: 'allergy',
          allergenKey: allergen.key,
          active: true,
        });
      }
    }
    return profile;
  },

  setRestrictionActive(ownerId: string, id: string, active: boolean): Restriction | undefined {
    const profile = store.profiles.get(ownerId);
    if (!profile) return undefined;
    const restriction = profile.restrictions.find((r) => r.id === id);
    if (!restriction) return undefined;
    restriction.active = active;
    return restriction;
  },

  listEquipment(ownerId: string): EquipmentItem[] | undefined {
    return store.profiles.get(ownerId)?.equipment;
  },
};
