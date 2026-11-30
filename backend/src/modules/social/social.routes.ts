import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { validateBody } from '../../middleware/validate';
import { commentTextSchema, socialController } from './social.controller';

/** US-063 (RF109-110) — "Seguir usuários e receber novidades em feed". Every route needs a session. */
export const socialRouter = Router();

// Discovery — other accounts to follow (also reused as the empty-feed suggestion list, see social.service.ts#getFeed).
socialRouter.get('/users', requireAuth, socialController.listUsers);
// Tapping a "Pessoas" row (not the follow button) — view-only, doesn't follow.
socialRouter.get('/users/:id', requireAuth, socialController.getPublicProfile);

socialRouter.post('/follow/:userId', requireAuth, socialController.follow);
socialRouter.delete('/follow/:userId', requireAuth, socialController.unfollow);

// Fetching the feed also stamps `lastFeedCheckAt` — see social.service.ts#getFeed's doc comment.
socialRouter.get('/feed', requireAuth, socialController.getFeed);

socialRouter.post('/recipes/:id/like', requireAuth, socialController.like);
socialRouter.delete('/recipes/:id/like', requireAuth, socialController.unlike);

socialRouter.get('/recipes/:id/comments', requireAuth, socialController.listComments);
socialRouter.post(
  '/recipes/:id/comments',
  requireAuth,
  validateBody(commentTextSchema),
  socialController.addComment
);
