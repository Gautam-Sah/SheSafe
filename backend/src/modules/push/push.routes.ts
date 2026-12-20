import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { registerToken, removeToken } from './push.service.js';

const tokenSchema = z.object({
  token: z
    .string()
    .max(200)
    .regex(/^Expo(nent)?PushToken\[[^\]\s]+\]$/, 'Invalid push token'),
});

export const pushRouter = Router();

pushRouter.post(
  '/token',
  requireAuth,
  validateBody(tokenSchema),
  asyncHandler(async (req, res) => {
    if (!req.userId) throw ApiError.unauthorized();
    await registerToken(req.userId, req.body.token);
    res.status(204).end();
  }),
);

// No login needed: a phone may only get to send this after its login has ended, and only that
// phone knows its token.
pushRouter.delete(
  '/token',
  validateBody(tokenSchema),
  asyncHandler(async (req, res) => {
    await removeToken(req.body.token);
    res.status(204).end();
  }),
);
