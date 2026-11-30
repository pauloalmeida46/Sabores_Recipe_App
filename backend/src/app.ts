import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';
import { store } from './db/store';
import { authRouter } from './modules/auth/auth.routes';
import { pantryRouter } from './modules/pantry/pantry.routes';
import { recipesRouter } from './modules/recipes/recipes.routes';
import { conversionsRouter } from './modules/conversions/conversions.routes';
import { substitutionsRouter } from './modules/substitutions/substitutions.routes';
import { profileRouter } from './modules/profile/profile.routes';
import { planRouter } from './modules/plan/plan.routes';
import { timersRouter } from './modules/timers/timers.routes';
import path from 'node:path';
import { uploadsRouter } from './modules/uploads/uploads.routes';
import { UPLOADS_DIR, UPLOADS_PUBLIC_PREFIX } from './modules/uploads/uploads.service';
import { techniquesRouter } from './modules/techniques/techniques.routes';
import { occasionsRouter } from './modules/occasions/occasions.routes';
import { collectionsRouter } from './modules/collections/collections.routes';
import { shoppingListRouter } from './modules/shoppinglist/shoppinglist.routes';
import { socialRouter } from './modules/social/social.routes';
import { syncRouter } from './modules/sync/sync.routes';
import { backupRouter } from './modules/backup/backup.routes';
import { assistantRouter } from './modules/assistant/assistant.routes';

export const app = express();

app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

/**
 * Lightweight autosave: after any mutating (non-GET) request that succeeded
 * (2xx), schedule a debounced snapshot write (see db/persistence.ts) so the
 * in-memory store survives a restart. This is the one deliberate exception
 * to "only *.repository.ts imports db/store" — app.ts is the composition
 * root wiring infrastructure plumbing, not business logic, and store.ts
 * exposes `scheduleSave()` specifically for this purpose.
 *
 * NOTE on placement: this must be registered BEFORE the routers, not after.
 * A route handler that sends a response (res.json/res.send) never calls
 * next() afterwards, so a middleware mounted after the routers would simply
 * never run for any successfully-handled request. Registering the
 * `res.on('finish', ...)` listener here — then calling next() immediately so
 * the real route still handles the request — works regardless of ordering,
 * because the 'finish' event fires whenever the response actually completes.
 */
app.use((req, res, next) => {
  res.on('finish', () => {
    if (req.method !== 'GET' && res.statusCode >= 200 && res.statusCode < 300) {
      store.scheduleSave();
      // US-065 — opportunistic daily-backup check (cheap no-op once today's
      // file already exists) so a long-running dev server that crosses
      // midnight still gets a fresh backup on its next mutating request,
      // not just at the next restart. See db/backup.ts's doc comment.
      store.maybeRunDailyBackup();
    }
  });
  next();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'sabores-backend', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/pantry', pantryRouter);
app.use('/api/recipes', recipesRouter);
app.use('/api/conversions', conversionsRouter);
app.use('/api/ingredients', substitutionsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/plan', planRouter);
app.use('/api/timers', timersRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/techniques', techniquesRouter);
app.use('/api/occasions', occasionsRouter);
app.use('/api/collections', collectionsRouter);
app.use('/api/shopping-list', shoppingListRouter);
app.use('/api/social', socialRouter);
app.use('/api/sync', syncRouter);
app.use('/api/backup', backupRouter);
app.use('/api/assistant', assistantRouter);

// Recipe photos uploaded via POST /api/uploads/images.
app.use(UPLOADS_PUBLIC_PREFIX, express.static(UPLOADS_DIR));

// Real recipe photos supplied by the team and committed to the repo (NOT the
// ephemeral data/uploads above) — e.g. assets/recipe-photos/risoto-cogumelos.jpg,
// named after the recipe's own id, wired up as that recipe's imageUrl in
// seed-data.ts. Being part of the repo, these survive every Render redeploy,
// unlike anything written to data/ at runtime.
app.use('/recipe-photos', express.static(path.join(__dirname, '..', 'assets', 'recipe-photos')));

app.use(notFoundHandler);
app.use(errorHandler);
