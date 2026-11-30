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
  /**
   * US-024 (RF59) — optional anthropometric data; ALL THREE must be present
   * for the weight-goal adjustment in plan-generate-diet.service.ts to kick
   * in (AC3: with any missing, that adjustment layer is simply skipped and
   * diet-plan generation behaves exactly as before). The PDF doesn't specify
   * where these are captured — kept as plain profile fields, same as `age`.
   */
  heightCm?: number;
  currentWeightKg?: number;
  goalWeightKg?: number;
  /** Public-facing profile picture (feed "Pessoas" list, public profile view) — a plain URL, same convention as Recipe.imageUrl. No edit UI yet; only ever set via seed data for the 3 demo accounts. */
  avatarUrl?: string;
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
  /** US-024 — see Profile's own doc comment for these three fields. */
  heightCm?: number;
  currentWeightKg?: number;
  goalWeightKg?: number;
}

/**
 * Response shape of GET /api/profile (US-024) — `bmi` is derived on every
 * read from `heightCm`/`currentWeightKg` (never stored, so it's always
 * consistent with whatever was patched last), `null` when either is missing.
 */
export interface ProfileWithBmi extends Profile {
  bmi: number | null;
  /** US-063 — how many accounts follow this one; computed fresh on every read (see social.repository.ts), never stored here. */
  followerCount: number;
}
