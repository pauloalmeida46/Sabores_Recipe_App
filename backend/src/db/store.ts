/**
 * ============================================================================
 * IN-MEMORY DATA STORE — the ONLY place in the codebase allowed to hold raw
 * application data.
 *
 * Architectural rule (see BACKEND_DATABASE.md): only `*.repository.ts` files
 * may import from this module. Services and controllers must never import
 * `store` directly — they call repository methods instead. This keeps a
 * future swap to PostgreSQL/Prisma isolated to store.ts + the repository
 * files, with zero changes needed in services/controllers/routes.
 *
 * (`app.ts` is the one deliberate exception: it calls `store.scheduleSave()`
 * from the autosave middleware. That's composition-root plumbing, not
 * business logic, so it doesn't go through a repository — see README.md.)
 *
 * Persistence: on boot, if data/db.json exists it is loaded and hydrates
 * every Map below instead of running the normal seed step; otherwise the
 * store seeds from seed-data.ts and immediately writes the first snapshot.
 * After that, app.ts's autosave middleware calls scheduleSave() after any
 * mutating 2xx request, which debounces a full re-serialization to disk.
 * ============================================================================
 */
import {
  CookHistoryEntry,
  Recipe,
  RecipeDraft,
  RecipeNote,
  RecipeUsageContext,
  RecipeVariant,
  SafetyAcknowledgement,
} from '../modules/recipes/recipes.types';
import { OccasionPlan } from '../modules/occasions/occasions.types';
import type { CollaborativeTagVote } from '../modules/recipes/collaborative-tags.types';
import type { Collection, CollectionShareLink } from '../modules/collections/collections.types';
import type { ManualShoppingItem, PurchaseHistoryEntry } from '../modules/shoppinglist/shoppinglist.types';
import { PantryEvent, PantryItem } from '../modules/pantry/pantry.types';
import { Profile } from '../modules/profile/profile.types';
import { PlanDay, Weekday } from '../modules/plan/plan.types';
import { Timer } from '../modules/timers/timers.types';
import { Substitution, SubstitutionHistoryEntry } from '../modules/substitutions/substitutions.types';
import { HouseholdMeasureOverride } from '../modules/conversions/conversions.types';
import { NutritionPer100g } from '../modules/nutrition/nutrition.types';
import type { Session, User } from '../modules/auth/auth.types';
import type { FeedComment } from '../modules/social/social.types';
import type { SyncEntityType, SyncLogEntry } from '../modules/sync/sync.types';
import { techniquesRepository } from '../modules/techniques/techniques.repository';
import { normalizeText } from '../utils/normalize';
import { loadSnapshot, scheduleSnapshotSave, writeSnapshot } from './persistence';
import { maybeRunDailyBackup as runDailyBackupIfNeeded } from './backup';
import {
  seedRecipes,
  seedAllergenDeclarations,
  REMOVED_DEFAULT_RECIPE_IDS,
  seedPantryItems,
  seedProfile,
  seedPlanDays,
  seedSubstitutions,
  seedHouseholdMeasures,
  seedIngredientDensities,
  seedNutritionTable,
  seedUsers,
  seedPantryEvents,
  DEMO_USER_ID,
  USER_MARIA_ID,
  USER_JOAO_ID,
  seedPantryItemsMaria,
  seedProfileMaria,
  seedPlanDaysMaria,
  seedProfileJoao,
} from './seed-data';

type HouseholdMeasureDefault = { measureName: string; standardEquivalentMl: number };

class Store {
  recipes = new Map<string, Recipe>();
  recipeDrafts = new Map<string, RecipeDraft>();
  recipeVariants = new Map<string, RecipeVariant>();
  pantryItems = new Map<string, PantryItem>();
  /** Consumption/discard history log (US-004, US-005) — see pantry-events.repository.ts. */
  pantryEvents = new Map<string, PantryEvent>();
  /** Expiry-alert dedup log (US-003): keyed by `${ownerId}::${isoDateOnly}` → ids already surfaced that day. */
  pantryAlertLog = new Map<string, Set<string>>();
  timers = new Map<string, Timer>();
  /** Keyed by ownerId — each account has its own week, keyed internally by Weekday. */
  planWeeks = new Map<string, Map<Weekday, PlanDay>>();
  /** Keyed by ownerId → set of favorited recipe ids (minimal prerequisite plumbing for US-023/US-056). */
  favorites = new Map<string, Set<string>>();
  /** Keyed by normalized ingredient name. */
  substitutions = new Map<string, Substitution[]>();
  /** US-043 — keyed by ownerId, append-only log of applied substitutions — see substitutions.repository.ts. */
  substitutionHistory = new Map<string, SubstitutionHistoryEntry[]>();
  /** Keyed by normalized measure name; value keeps the original display name (with accents). */
  householdMeasureDefaults = new Map<string, HouseholdMeasureDefault>();
  /** Keyed by `${ownerId}::${normalizedMeasureName}`. */
  householdMeasureOverrides = new Map<string, HouseholdMeasureOverride>();
  /** Keyed by normalized ingredient name, grams per ml. */
  ingredientDensities = new Map<string, number>();
  /** Keyed by normalized ingredient name. */
  nutritionTable = new Map<string, NutritionPer100g>();
  users = new Map<string, User>();
  /** Keyed by session token. */
  sessions = new Map<string, Session>();
  /** Keyed by ownerId — one profile per account (see profile.repository.ts). */
  profiles = new Map<string, Profile>();
  /** Keyed by id — special-occasion menus (US-022), each stamped with its ownerId. */
  occasionPlans = new Map<string, OccasionPlan>();
  /** Append-only food-safety tip confirmation log (US-031) — see safety-acknowledgements.repository.ts. */
  safetyAcknowledgements = new Map<string, SafetyAcknowledgement>();
  /** Completed-preparation history log (US-048) — see cook-history.repository.ts. */
  cookHistoryEntries = new Map<string, CookHistoryEntry>();
  /** Private per-account recipe notes (US-049) — see notes.repository.ts. */
  recipeNotes = new Map<string, RecipeNote>();
  /** Last-used scale/substitutions per account+recipe (US-056), keyed by `${ownerId}::${recipeId}` — see usage-context.repository.ts. */
  recipeUsageContexts = new Map<string, RecipeUsageContext>();
  /** US-052 — collaborative-tag votes, keyed by `${recipeId}::${normalizeText(tag)}` — see collaborative-tags.repository.ts. */
  collaborativeTags = new Map<string, CollaborativeTagVote[]>();
  /** US-053 — thematic recipe collections/folders, keyed by id — see collections.repository.ts. */
  collections = new Map<string, Collection>();
  /** US-053 — temporary share links for a collection, keyed by token — see collections.repository.ts. */
  collectionShareLinks = new Map<string, CollectionShareLink>();
  /** US-057/058 — manually-added shopping list items, keyed by their own `manual:${uuid}` id — see shoppinglist.repository.ts. */
  shoppingListManualItems = new Map<string, ManualShoppingItem>();
  /** US-057 — checked state for BOTH manual: and derived: items, keyed `${ownerId}::${itemId}`. */
  shoppingListCheckedState = new Map<string, boolean>();
  /**
   * US-057 — plan-derived items the owner removed from view, keyed by
   * ownerId -> set of normalized ingredient names. A dismissal persists
   * until manually un-dismissed; it does NOT auto-expire when the underlying
   * plan changes (documented, pragmatic simplification — see
   * shoppinglist.service.ts).
   */
  shoppingListDismissed = new Map<string, Set<string>>();
  /** US-059 — append-only "checked off" purchase log, keyed by id — see shoppinglist.repository.ts. */
  shoppingListPurchaseHistory = new Map<string, PurchaseHistoryEntry>();
  /** US-060 — per-account ingredient price overrides, keyed `${ownerId}::${normalizeText(name)}`. */
  customIngredientPrices = new Map<string, number>();
  /** US-063 — keyed by followerId -> set of followed userIds — see social.repository.ts. */
  follows = new Map<string, Set<string>>();
  /** US-063 — keyed by recipeId -> set of userIds who liked it — see social.repository.ts. */
  feedLikes = new Map<string, Set<string>>();
  /** US-063 — lightweight, casual feed comments (distinct from `Recipe.ratings[].comment`), keyed by id — see social.repository.ts. */
  feedComments = new Map<string, FeedComment>();
  /**
   * US-063 — keyed by ownerId, ISO timestamp of the last time this account
   * fetched its feed. Powers the `isNew` "new since last visit" in-app
   * indicator — see social.service.ts's doc comment (no real push
   * notifications exist in this app).
   */
  lastFeedCheckAt = new Map<string, string>();
  /**
   * US-064 — append-only changelog of pantry/favorite/plan mutations, read by
   * GET /api/sync/changes for the polling-based cross-device sync mechanism
   * (see modules/sync/sync.service.ts for the full design rationale). A
   * plain array (not a Map) since it's append-and-filter, never looked up by
   * id — still wired into hydrate()/toSnapshot() like every other field.
   */
  syncLog: SyncLogEntry[] = [];

  constructor() {
    const snapshot = loadSnapshot();
    if (snapshot) {
      const backfilledPantryEvents = this.hydrate(snapshot);
      const addedSeedRecipes = this.addMissingSeedRecipes();
      const migratedTechniques = this.migrateTechniques();
      const migratedCourse = this.migrateCourse();
      if (
        this.removeDefaultRecipes() ||
        backfilledPantryEvents ||
        addedSeedRecipes ||
        migratedTechniques ||
        migratedCourse
      ) {
        this.persistNow();
      }
      // eslint-disable-next-line no-console
      console.log('[store] snapshot carregado de data/db.json (dados persistidos de uma execução anterior)');
    } else {
      this.seed();
      // eslint-disable-next-line no-console
      console.log('[store] nenhum data/db.json encontrado — dados semeados a partir de seed-data.ts');
      this.persistNow();
    }
    // US-065 — ensure today already has a recipe-catalog backup on boot (see
    // db/backup.ts's doc comment for what "automatic daily" honestly means
    // here). Also called opportunistically from app.ts's autosave middleware
    // so a long-running server that crosses midnight gets one too.
    this.maybeRunDailyBackup();
  }

  /** US-064 — appends one entry to the sync changelog (see sync.types.ts). */
  logSyncChange(ownerId: string, entity: SyncEntityType, entityId: string): void {
    this.syncLog.push({
      id: crypto.randomUUID(),
      ownerId,
      entity,
      entityId,
      changedAt: new Date().toISOString(),
    });
  }

  /** US-065 — see db/backup.ts's doc comment; thin wrapper so callers outside *.repository.ts (app.ts's autosave middleware) never need to import db/backup.ts or reach into the Maps directly. */
  maybeRunDailyBackup(): void {
    runDailyBackupIfNeeded({
      recipes: this.recipes,
      recipeDrafts: this.recipeDrafts,
      recipeVariants: this.recipeVariants,
    });
  }

  private seed() {
    for (const recipe of seedRecipes) this.recipes.set(recipe.id, recipe);
    for (const item of seedPantryItems) this.pantryItems.set(item.id, item);
    for (const event of seedPantryEvents) this.pantryEvents.set(event.id, event);
    for (const user of seedUsers) this.users.set(user.id, user);
    const demoWeek = new Map<Weekday, PlanDay>();
    for (const day of seedPlanDays) demoWeek.set(day.weekday, day);
    this.planWeeks.set(DEMO_USER_ID, demoWeek);
    this.profiles.set(seedProfile.ownerId, seedProfile);
    // Second full demo account (Maria) — own pantry/profile/plan, so US-063
    // (follow/feed) has two real, independently-usable accounts to test with.
    for (const item of seedPantryItemsMaria) this.pantryItems.set(item.id, item);
    const mariaWeek = new Map<Weekday, PlanDay>();
    for (const day of seedPlanDaysMaria) mariaWeek.set(day.weekday, day);
    this.planWeeks.set(USER_MARIA_ID, mariaWeek);
    this.profiles.set(seedProfileMaria.ownerId, seedProfileMaria);
    this.profiles.set(USER_JOAO_ID, seedProfileJoao);
    for (const [key, subs] of Object.entries(seedSubstitutions)) {
      this.substitutions.set(normalizeText(key), subs);
    }
    for (const measure of seedHouseholdMeasures) {
      this.householdMeasureDefaults.set(normalizeText(measure.measureName), measure);
    }
    for (const density of seedIngredientDensities) {
      this.ingredientDensities.set(normalizeText(density.ingredient), density.gramsPerMl);
    }
    for (const entry of seedNutritionTable) {
      this.nutritionTable.set(normalizeText(entry.ingredient), entry);
    }
  }

  /** Returns whether the (legacy, pre-pantry-events) snapshot needed its pantryEvents backfilled from seed data. */
  private hydrate(snapshot: Record<string, unknown>): boolean {
    const entries = <T,>(key: string): T[] => (snapshot[key] as T[] | undefined) ?? [];
    this.recipes = new Map(entries<[string, Recipe]>('recipes'));
    this.recipeDrafts = new Map(entries<[string, RecipeDraft]>('recipeDrafts'));
    this.recipeVariants = new Map(entries<[string, RecipeVariant]>('recipeVariants'));
    this.pantryItems = new Map(entries<[string, PantryItem]>('pantryItems'));
    this.pantryEvents = new Map(entries<[string, PantryEvent]>('pantryEvents'));
    // Backward-compat fallback: a snapshot written before pantry events
    // existed has no 'pantryEvents' key at all, which would otherwise leave
    // the demo account's restock-suggestion/waste-analysis history empty
    // forever (store.ts only seeds from seed-data.ts when there's NO
    // snapshot at all). Backfill the seed history once, same spirit as
    // removeDefaultRecipes()/migrateAllergens() above.
    const backfilledPantryEvents = this.pantryEvents.size === 0;
    if (backfilledPantryEvents) {
      for (const event of seedPantryEvents) this.pantryEvents.set(event.id, event);
    }
    const pantryAlertLogEntries = entries<[string, string[]]>('pantryAlertLog');
    this.pantryAlertLog = new Map(pantryAlertLogEntries.map(([key, ids]) => [key, new Set(ids)]));
    this.timers = new Map(entries<[string, Timer]>('timers'));
    const planWeeksEntries = entries<[string, Array<[Weekday, PlanDay]>]>('planWeeks');
    this.planWeeks = new Map(planWeeksEntries.map(([ownerId, days]) => [ownerId, new Map(days)]));
    const favoritesEntries = entries<[string, string[]]>('favorites');
    this.favorites = new Map(favoritesEntries.map(([ownerId, ids]) => [ownerId, new Set(ids)]));
    // Backward-compat fallback for a snapshot written before plan became
    // per-account — seed the demo user's week from the old single-week shape
    // (or fresh seed data) so an old data/db.json doesn't leave it empty.
    if (this.planWeeks.size === 0) {
      const legacyDays = entries<[Weekday, PlanDay]>('planDays');
      const demoWeek = new Map<Weekday, PlanDay>(legacyDays.length > 0 ? legacyDays : seedPlanDays.map((d) => [d.weekday, d]));
      this.planWeeks.set(DEMO_USER_ID, demoWeek);
    }
    this.substitutions = new Map(entries<[string, Substitution[]]>('substitutions'));
    this.substitutionHistory = new Map(entries<[string, SubstitutionHistoryEntry[]]>('substitutionHistory'));
    this.householdMeasureDefaults = new Map(entries<[string, HouseholdMeasureDefault]>('householdMeasureDefaults'));
    this.householdMeasureOverrides = new Map(entries<[string, HouseholdMeasureOverride]>('householdMeasureOverrides'));
    this.ingredientDensities = new Map(entries<[string, number]>('ingredientDensities'));
    this.nutritionTable = new Map(entries<[string, NutritionPer100g]>('nutritionTable'));
    this.users = new Map(entries<[string, User]>('users'));
    this.sessions = new Map(entries<[string, Session]>('sessions'));
    const profilesEntries = entries<[string, Profile]>('profiles');
    this.profiles = new Map(profilesEntries.length > 0 ? profilesEntries : [[seedProfile.ownerId, seedProfile]]);
    this.occasionPlans = new Map(entries<[string, OccasionPlan]>('occasionPlans'));
    this.safetyAcknowledgements = new Map(entries<[string, SafetyAcknowledgement]>('safetyAcknowledgements'));
    this.cookHistoryEntries = new Map(entries<[string, CookHistoryEntry]>('cookHistoryEntries'));
    this.recipeNotes = new Map(entries<[string, RecipeNote]>('recipeNotes'));
    this.recipeUsageContexts = new Map(entries<[string, RecipeUsageContext]>('recipeUsageContexts'));
    this.collaborativeTags = new Map(entries<[string, CollaborativeTagVote[]]>('collaborativeTags'));
    this.collections = new Map(entries<[string, Collection]>('collections'));
    this.collectionShareLinks = new Map(entries<[string, CollectionShareLink]>('collectionShareLinks'));
    this.shoppingListManualItems = new Map(entries<[string, ManualShoppingItem]>('shoppingListManualItems'));
    this.shoppingListCheckedState = new Map(entries<[string, boolean]>('shoppingListCheckedState'));
    const shoppingListDismissedEntries = entries<[string, string[]]>('shoppingListDismissed');
    this.shoppingListDismissed = new Map(
      shoppingListDismissedEntries.map(([ownerId, names]) => [ownerId, new Set(names)])
    );
    this.shoppingListPurchaseHistory = new Map(
      entries<[string, PurchaseHistoryEntry]>('shoppingListPurchaseHistory')
    );
    this.customIngredientPrices = new Map(entries<[string, number]>('customIngredientPrices'));
    const followsEntries = entries<[string, string[]]>('follows');
    this.follows = new Map(followsEntries.map(([ownerId, ids]) => [ownerId, new Set(ids)]));
    const feedLikesEntries = entries<[string, string[]]>('feedLikes');
    this.feedLikes = new Map(feedLikesEntries.map(([recipeId, ids]) => [recipeId, new Set(ids)]));
    this.feedComments = new Map(entries<[string, FeedComment]>('feedComments'));
    this.lastFeedCheckAt = new Map(entries<[string, string]>('lastFeedCheckAt'));
    this.syncLog = entries<SyncLogEntry>('syncLog');
    this.migrateAllergens();
    return backfilledPantryEvents;
  }

  /**
   * The app no longer ships "default" recipes (no owner, nobody could edit or
   * delete them). Drops them from older snapshots, along with plan slots,
   * timers and variants pointing at them. Returns whether anything changed.
   */
  private removeDefaultRecipes(): boolean {
    const removed = REMOVED_DEFAULT_RECIPE_IDS.filter((id) => {
      const recipe = this.recipes.get(id);
      if (!recipe || recipe.createdByUserId) return false;
      this.recipes.delete(id);
      return true;
    });
    if (removed.length === 0) return false;
    const gone = new Set(removed);
    for (const week of this.planWeeks.values()) {
      for (const day of week.values()) {
        for (const meal of ['almoco', 'jantar', 'lanche'] as const) {
          if (day[meal].recipeId && gone.has(day[meal].recipeId)) day[meal] = { recipeId: null };
        }
      }
    }
    for (const [id, timer] of this.timers) if (timer.recipeId && gone.has(timer.recipeId)) this.timers.delete(id);
    for (const [id, variant] of this.recipeVariants) if (gone.has(variant.baseRecipeId)) this.recipeVariants.delete(id);
    // eslint-disable-next-line no-console
    console.log(`[store] receitas padrão removidas: ${removed.join(', ')}`);
    return true;
  }

  /**
   * Sprint 2 added several new seed recipes (US-015..US-019, US-069 demo
   * data) after some environments already had a persisted data/db.json from
   * before they existed. Since hydrate() replaces `this.recipes` wholesale
   * from the snapshot, those new recipes would otherwise never appear for
   * anyone running against an older snapshot. Same spirit as
   * removeDefaultRecipes()/migrateAllergens(): add only the ones genuinely
   * missing by id, never overwrite an existing (possibly user-edited) recipe
   * that happens to share one of these ids. Returns whether anything changed.
   */
  private addMissingSeedRecipes(): boolean {
    let changed = false;
    for (const recipe of seedRecipes) {
      if (!this.recipes.has(recipe.id)) {
        this.recipes.set(recipe.id, recipe);
        changed = true;
      }
    }
    return changed;
  }

  /**
   * Older snapshots (and any recipe created/edited before US-069 existed)
   * predate the `techniques` field. Backfill it with the same deterministic
   * deriver the live repository uses on create/replace, so every recipe
   * — seeded or user-created — ends up with a real, consistent value instead
   * of `undefined` (which would break `.includes()` checks in search/
   * techniques lookups). Returns whether anything changed.
   */
  private migrateTechniques(): boolean {
    let changed = false;
    for (const recipe of this.recipes.values()) {
      if (!recipe.techniques) {
        recipe.techniques = techniquesRepository.deriveTechniqueIds(recipe.steps.map((s) => s.text));
        changed = true;
      }
    }
    return changed;
  }

  /**
   * US-027: older snapshots (and any recipe created/edited before this field
   * existed) predate `Recipe.course`. Backfill it to 'principal' — the same
   * default recipesRepository.create()/replace() apply for a brand-new
   * recipe that doesn't specify one. Returns whether anything changed.
   */
  private migrateCourse(): boolean {
    let changed = false;
    for (const recipe of this.recipes.values()) {
      if (!recipe.course) {
        recipe.course = 'principal';
        changed = true;
      }
    }
    return changed;
  }

  /**
   * Older snapshots predate the allergen questions: give the seed recipes
   * their known answers, and tie "Diabetes" (a diet restriction with no
   * allergen) to açúcar so it actually filters recipes now.
   */
  private migrateAllergens() {
    for (const recipe of this.recipes.values()) {
      const seeded = seedAllergenDeclarations[recipe.id];
      if (!recipe.allergenDeclarations && seeded) recipe.allergenDeclarations = seeded;
    }
    for (const profile of this.profiles.values()) {
      for (const r of profile.restrictions) {
        if (!r.allergenKey && normalizeText(r.label) === 'diabetes') r.allergenKey = 'açúcar';
      }
    }
  }

  toSnapshot(): Record<string, unknown> {
    return {
      recipes: Array.from(this.recipes.entries()),
      recipeDrafts: Array.from(this.recipeDrafts.entries()),
      recipeVariants: Array.from(this.recipeVariants.entries()),
      pantryItems: Array.from(this.pantryItems.entries()),
      pantryEvents: Array.from(this.pantryEvents.entries()),
      pantryAlertLog: Array.from(this.pantryAlertLog.entries()).map(
        ([key, ids]) => [key, Array.from(ids)] as const
      ),
      timers: Array.from(this.timers.entries()),
      planWeeks: Array.from(this.planWeeks.entries()).map(
        ([ownerId, days]) => [ownerId, Array.from(days.entries())] as const
      ),
      favorites: Array.from(this.favorites.entries()).map(([ownerId, ids]) => [ownerId, Array.from(ids)] as const),
      substitutions: Array.from(this.substitutions.entries()),
      substitutionHistory: Array.from(this.substitutionHistory.entries()),
      householdMeasureDefaults: Array.from(this.householdMeasureDefaults.entries()),
      householdMeasureOverrides: Array.from(this.householdMeasureOverrides.entries()),
      ingredientDensities: Array.from(this.ingredientDensities.entries()),
      nutritionTable: Array.from(this.nutritionTable.entries()),
      users: Array.from(this.users.entries()),
      sessions: Array.from(this.sessions.entries()),
      profiles: Array.from(this.profiles.entries()),
      occasionPlans: Array.from(this.occasionPlans.entries()),
      safetyAcknowledgements: Array.from(this.safetyAcknowledgements.entries()),
      cookHistoryEntries: Array.from(this.cookHistoryEntries.entries()),
      recipeNotes: Array.from(this.recipeNotes.entries()),
      recipeUsageContexts: Array.from(this.recipeUsageContexts.entries()),
      collaborativeTags: Array.from(this.collaborativeTags.entries()),
      collections: Array.from(this.collections.entries()),
      collectionShareLinks: Array.from(this.collectionShareLinks.entries()),
      shoppingListManualItems: Array.from(this.shoppingListManualItems.entries()),
      shoppingListCheckedState: Array.from(this.shoppingListCheckedState.entries()),
      shoppingListDismissed: Array.from(this.shoppingListDismissed.entries()).map(
        ([ownerId, names]) => [ownerId, Array.from(names)] as const
      ),
      shoppingListPurchaseHistory: Array.from(this.shoppingListPurchaseHistory.entries()),
      customIngredientPrices: Array.from(this.customIngredientPrices.entries()),
      follows: Array.from(this.follows.entries()).map(([ownerId, ids]) => [ownerId, Array.from(ids)] as const),
      feedLikes: Array.from(this.feedLikes.entries()).map(([recipeId, ids]) => [recipeId, Array.from(ids)] as const),
      feedComments: Array.from(this.feedComments.entries()),
      lastFeedCheckAt: Array.from(this.lastFeedCheckAt.entries()),
      syncLog: this.syncLog,
    };
  }

  /** Synchronous, immediate write — used once at boot for the first snapshot. */
  persistNow(): void {
    writeSnapshot(this.toSnapshot());
  }

  /** Debounced autosave — called from app.ts's autosave middleware. */
  scheduleSave(): void {
    scheduleSnapshotSave(() => this.toSnapshot());
  }
}

export const store = new Store();
