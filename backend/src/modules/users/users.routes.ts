import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as usersController from './users.controller.js';
import {
  changePasswordSchema,
  phoneStatusQuerySchema,
  updateProfileSchema,
} from './users.schema.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);

usersRouter.get('/me', asyncHandler(usersController.getProfile));
usersRouter.get(
  '/phone-status',
  validateQuery(phoneStatusQuerySchema),
  asyncHandler(usersController.phoneStatus),
);
usersRouter.patch('/me', validateBody(updateProfileSchema), asyncHandler(usersController.updateProfile));
usersRouter.patch(
  '/me/password',
  validateBody(changePasswordSchema),
  asyncHandler(usersController.changePassword),
);
usersRouter.delete('/me', asyncHandler(usersController.deleteAccount));
