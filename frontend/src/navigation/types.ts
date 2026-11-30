import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PlanSlot, Weekday } from '../api/plan';
import type { ImportedRecipeDraft } from '../api/recipes';

export type RootStackParamList = {
  Login: undefined;
  SignUp: undefined;
  /** Pass `{ screen: 'Recipes' }` etc. to open a specific tab. */
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  RecipeDetail: { recipeId: string };
  /** `variantId` (US-055) — selects a saved variant whose stepOverrides apply on top of the base steps. */
  GuidedCooking: { recipeId: string; variantId?: string };
  /** US-040 — narrated step-by-step walkthrough; NOT a real generated/exportable video (see RecipeVideoModeScreen.tsx). */
  RecipeVideoMode: { recipeId: string };
  ShoppingList: undefined;
  NewRecipeChoose: undefined;
  ImportRecipe: undefined;
  /** `recipeId` opens the form in edit mode for an existing recipe; `planSlot`
   * adds the newly created recipe to that meal of the weekly plan;
   * `importedDraft` (US-009) seeds the form from a link/text import. */
  NewRecipeForm:
    | { photoUri?: string; recipeId?: string; planSlot?: PlanSlot; importedDraft?: ImportedRecipeDraft }
    | undefined;
  /** `historyEntryId` (US-048) — set when opened right after completing a guided-cooking session, so the optional note/photo PATCHes that same entry.
   * `variantId` (US-055) — when set, rates THAT saved variant instead of the base recipe (separate rating history). */
  RateRecipe: { recipeId: string; historyEntryId?: string; variantId?: string };
  PantryInsights: undefined;
  /** US-048 — "histórico de receitas preparadas". */
  CookHistory: undefined;
  TechniqueDetail: { techniqueId: string };
  /** US-022 — undefined/no `occasionId` opens the create form; an existing id opens its detail view. */
  OccasionPlan: { occasionId?: string } | undefined;
  /** US-025 — the merged, optimized prep schedule for one weekday's 3 meal slots. */
  DayPrepSchedule: { weekday: Weekday };
  /** US-053 — "Minhas coleções": thematic recipe folders. */
  Collections: undefined;
  /** US-053 — opens with a token already filled in (e.g. from "Compartilhar" on `Collections`) or blank for the user to paste one. */
  SharedCollection: { token?: string } | undefined;
  /** US-062 — scans a recipe QR code fully offline and opens `NewRecipeForm` with the decoded draft on success. */
  ScanRecipeQr: undefined;
  /** US-065/066 — "Backup e nuvem": automatic daily backup list/restore + encrypted export/import. */
  Backup: undefined;
  /** US-063 — read-only view of another account (reached by tapping a "Pessoas" row, not the follow button). */
  UserProfile: { userId: string };
};

export type TabParamList = {
  Home: undefined;
  Pantry: undefined;
  Recipes: undefined;
  Plan: undefined;
  /** US-063 — day-grouped timeline of recipes from followed accounts, with like/comment and a "Pessoas" discovery section. Its own tab now, not just a link off Profile. */
  Feed: undefined;
  Profile: undefined;
};

export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

export type RootScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;
