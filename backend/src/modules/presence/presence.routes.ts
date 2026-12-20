import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { heartbeatSchema, recordPresence } from './presence.service.js';

export const presenceRouter = Router();

/** The socket heartbeat over HTTP: a locked phone cannot keep its socket connected. */
presenceRouter.post(
  '/',
  requireAuth,
  validateBody(heartbeatSchema),
  asyncHandler(async (req, res) => {
    if (!req.userId) throw ApiError.unauthorized();
    res.json(await recordPresence(req.userId, req.body));
  }),
);
