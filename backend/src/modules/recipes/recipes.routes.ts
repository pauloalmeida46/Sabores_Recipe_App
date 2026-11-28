import { Router } from 'express';
import { requireAuth, optionalAuth } from '../../middleware/auth.middleware';
import { recipesController } from './recipes.controller';
import { duplicateController } from './duplicate.controller';
import { draftsRouter } from './drafts.routes';
import { importController } from './import.controller';
import { searchController } from './search.controller';
import { cookingController } from './cooking.controller';
import { scalingController } from './scaling.controller';
import { equipmentAdaptController } from './equipment-adapt.controller';
import { suggestionsController } from './suggestions.controller';
import { nutritionRouter } from '../nutrition/nutrition.routes';
import { validateBody } from '../../middleware/validate';
import { ratingsController, ratingSchema } from './ratings.controller';
import { favoritesController, favoriteSchema } from './favorites.controller';
import { accompanimentsController } from './accompaniments.controller';
import { cookHistoryController, cookHistoryPatchSchema } from './cook-history.controller';
import { notesController, noteTextSchema } from './notes.controller';
import { communityRatingsController } from './community-ratings.controller';
import { collaborativeTagsController, tagVoteSchema } from './collaborative-tags.controller';
import { costEstimateController } from './cost-estimate.controller';
import { videoController } from './video.controller';
import { difficultyController } from './difficulty.controller';

export const recipesRouter = Router();

// --- Specific, single-segment routes MUST be registered before the generic
// GET /:id (otherwise Express would match "/search" etc. as id="search"). ---
// `optionalAuth` on every route that attaches computed `safety` so
// `req.userId` is available when the client sends a token — the recipe
// catalog itself stays public/browsable either way (see safety.service.ts).
recipesRouter.get('/search', optionalAuth, searchController.search);
// US-051 — aggregate, ANONYMIZED rater data for the device's own local
// similarity computation (see community-ratings.service.ts and
// frontend/src/utils/socialRecommendations.ts); public, no personal data.
recipesRouter.get('/community-ratings', optionalAuth, communityRatingsController.list);
// Pantry-based suggestions need to know WHICH account's pantry to check now
// that pantry is per-account (it used to read the single shared pantry) —
// not explicitly called out in the task spec, but required for this to
// still compile/behave correctly, so this one extra read route needs auth.
recipesRouter.get('/suggestions', requireAuth, suggestionsController.list);
// US-006 — registered above the generic GET /:id for the same reason /suggestions is.
recipesRouter.get('/leftover-suggestions', requireAuth, suggestionsController.leftovers);
// US-050 — this account's progression suggestions; registered above the generic GET /:id for the same reason /suggestions is.
recipesRouter.get('/progression-suggestions', requireAuth, difficultyController.progressionSuggestions);
recipesRouter.post('/check-duplicate', optionalAuth, duplicateController.check);
// US-009 — import a recipe from a link or a pasted/uploaded text file. Also
// reused by US-008's photo-recognition flow: the client runs on-device OCR
// (ML Kit, see NewRecipeChooseScreen.tsx) on the photo and sends the
// extracted TEXT here, instead of this endpoint receiving the image itself —
// the heuristic section-parser below doesn't care where its input text came
// from. `optionalAuth` is enough: importing doesn't persist anything, it
// just returns a RecipeDraftPayload-shaped object for the client to
// review/edit before saving.
recipesRouter.post('/import/url', optionalAuth, importController.fromUrl);
recipesRouter.post('/import/text', optionalAuth, importController.fromText);
recipesRouter.use('/drafts', draftsRouter);
// Minimal favorites plumbing (prerequisite for the later US-023/US-056
// group) — per-account, needs a real session. Registered above the generic
// GET /:id for the same reason /search and /suggestions are.
recipesRouter.get('/favorites', requireAuth, favoritesController.list);
// US-048 — this account's completed-preparation history; per-account, needs a session.
// Registered above the generic GET /:id for the same reason /favorites is.
recipesRouter.get('/history', requireAuth, cookHistoryController.list);
recipesRouter.patch(
  '/history/:entryId',
  requireAuth,
  validateBody(cookHistoryPatchSchema),
  cookHistoryController.patch
);

// --- Multi-segment /:id/... routes (also safe before the generic /:id). ---
recipesRouter.post('/:id/track-use', optionalAuth, recipesController.trackUse);
recipesRouter.get('/:id/cooking-session', cookingController.getSession);
// US-048 — `optionalAuth` (not `requireAuth`): this route never required a
// session before. A logged-in account completing the LAST step of a session
// gets a CookHistoryEntry recorded automatically (see cooking.service.ts);
// an anonymous completion still works exactly as before, just unrecorded.
recipesRouter.post('/:id/cooking-session/steps/:stepId/complete', optionalAuth, cookingController.completeStep);
// US-031 — logs the account's confirmation of a step's food-safety tip; needs a session (stored per-owner).
recipesRouter.post(
  '/:id/cooking-session/steps/:stepId/ack-safety-tip',
  requireAuth,
  cookingController.ackSafetyTip
);
// save-variant stamps ownership (RecipeVariant.ownerId), so — unlike the rest
// of the cooking-session routes, which don't touch safety or ownership —
// this one specific route requires a real session instead of optionalAuth.
recipesRouter.post('/:id/cooking-session/save-variant', requireAuth, cookingController.saveVariant);
// US-055 — this account's own saved variants of the recipe, each with its
// own (separate from the base recipe's) rating summary attached.
recipesRouter.get('/:id/variants', requireAuth, cookingController.listVariants);
recipesRouter.get('/:id/variants/:variantId/rating', requireAuth, cookingController.getVariantRating);
recipesRouter.put(
  '/:id/variants/:variantId/rating',
  requireAuth,
  validateBody(ratingSchema),
  cookingController.upsertVariantRating
);
// US-056 — `optionalAuth` (not `requireAuth`): this route never required a
// session before. When a token is present, scaling.service.ts upserts the
// account's "last used servings" for this recipe; an anonymous call still
// scales exactly as before, just without recording usage context.
recipesRouter.post('/:id/scale', optionalAuth, scalingController.scale);
// US-037 — read-only preview (never mutates the stored recipe), same auth
// level as /scale and /apply-substitution above: no account-specific data is
// read or written, so no auth middleware is needed here either.
recipesRouter.post('/:id/adapt-equipment', equipmentAdaptController.adapt);
// US-027 — only meaningful for a 'principal' recipe (empty list otherwise, see
// accompaniments.service.ts); optionalAuth so safety-filtering of the
// suggested sides applies when a session happens to be present, same
// reasoning as /search and /suggestions above.
recipesRouter.get('/:id/accompaniments', optionalAuth, accompanimentsController.list);
// US-056 — same `optionalAuth` reasoning as /scale above: records the
// account's "last used substitution" for this ingredient when logged in,
// skipped silently otherwise.
recipesRouter.post('/:id/apply-substitution', optionalAuth, scalingController.applySubstitution);
recipesRouter.post('/:id/merge', optionalAuth, duplicateController.merge);
// Each account's rating lives on the recipe itself (one per user) — needs a session.
recipesRouter.get('/:id/rating', requireAuth, ratingsController.getMine);
recipesRouter.put('/:id/rating', requireAuth, validateBody(ratingSchema), ratingsController.upsert);
// Favorite toggle lives on the recipe itself, one per account — needs a session.
recipesRouter.put('/:id/favorite', requireAuth, validateBody(favoriteSchema), favoritesController.setFavorite);
// US-049 — private per-account notes on a recipe; always needs a session
// (both to attribute a new note and to scope reads to the requester's own).
recipesRouter.get('/:id/notes', requireAuth, notesController.list);
recipesRouter.post('/:id/notes', requireAuth, validateBody(noteTextSchema), notesController.create);
recipesRouter.patch('/:id/notes/:noteId', requireAuth, validateBody(noteTextSchema), notesController.update);
recipesRouter.delete('/:id/notes/:noteId', requireAuth, notesController.remove);
// US-052 — collaborative tags suggested by OTHER users, validated via
// reputation-weighted voting (see collaborative-tags.service.ts). Voting
// needs a session (one vote per user); reading the visible tags is public.
recipesRouter.post('/:id/tags', requireAuth, validateBody(tagVoteSchema), collaborativeTagsController.vote);
recipesRouter.get('/:id/tags', optionalAuth, collaborativeTagsController.list);
recipesRouter.use(nutritionRouter); // adds GET /:id/nutrition
// US-060 — optionalAuth (not requireAuth): the estimate works for an
// anonymous request too, it just can't apply any of the account's custom
// ingredient prices then (see cost-estimate.service.ts).
recipesRouter.get('/:id/cost-estimate', optionalAuth, costEstimateController.get);
// US-040 — generates (or returns the cached) silent slideshow .mp4 for this
// recipe; optionalAuth for the same reason /:id itself is (getById's own
// visibility check handles a private, non-owned recipe).
recipesRouter.get('/:id/video', optionalAuth, videoController.get);

// --- Generic CRUD ---
recipesRouter.get('/:id', optionalAuth, recipesController.getById);
// Editing/deleting require a session — only the recipe's creator may do it
// (checked in recipes.service). Seed recipes (createdByUserId null) are
// read-only catalog entries.
recipesRouter.put('/:id', requireAuth, recipesController.update);
recipesRouter.delete('/:id', requireAuth, recipesController.remove);
recipesRouter.get('/', optionalAuth, recipesController.list);
// POST /api/recipes requires auth so the recipe can be stamped with
// createdByUserId; GET/list/search/etc. stay public/unauthenticated.
recipesRouter.post('/', requireAuth, recipesController.create);
