export type RestrictionKind = 'allergy' | 'diet';

export interface Restriction {
  id: string;
  label: string;
  kind: RestrictionKind;
  /** Normalized allergen key this restriction maps to for safety checks (allergy kind only). */
  allergenKey?: string;
  active: boolean;
}

export interface EquipmentItem {
  id: string;
  label: string;
  active: boolean;
}

export interface ProfilePreferences {
  expiryNoticeDays: number;
  syncDevices: boolean;
  autoBackup: string;
}

export interface DailyGoals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  sugar: number;
}

export interface Profile {
  id: string;
  ownerId: string;
  name: string;
  firstName: string;
  restrictions: Restriction[];
  skillLevel: 'Iniciante' | 'Intermediário' | 'Avançado';
  equipment: EquipmentItem[];
  preferences: ProfilePreferences;
  dailyGoals: DailyGoals;
  /**
   * US-051 (RF90) — optional, simple profile attributes used ONLY as inputs
   * to the client-side social-recommendation similarity heuristic (see
   * frontend/src/utils/socialRecommendations.ts). Never required, never
   * exposed raw to other accounts — the community-ratings endpoint only ever
   * sends out a coarse `ageBand` derived from `age` (see
   * recipes/community-ratings.service.ts), never the number itself.
   */
  age?: number;
  region?: string;
}

export interface ProfilePatchInput {
  name?: string;
  firstName?: string;
  skillLevel?: 'Iniciante' | 'Intermediário' | 'Avançado';
  preferences?: Partial<ProfilePreferences>;
  dailyGoals?: Partial<DailyGoals>;
  equipment?: EquipmentItem[];
  /** US-051 — simple, optional, editable like the rest of the profile. */
  age?: number;
  region?: string;
}
