import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as emergencyController from './emergency.controller.js';
import {
  createEmergencySchema,
  emergencyIdSchema,
  locationBatchSchema,
  locationUpdateSchema,
  resolveEmergencySchema,
} from './emergency.schema.js';

export const emergencyRouter = Router();
export const locationRouter = Router();

emergencyRouter.use(requireAuth);
locationRouter.use(requireAuth);

emergencyRouter.post(
  '/',
  validateBody(createEmergencySchema),
  asyncHandler(emergencyController.create),
);
emergencyRouter.get('/active', asyncHandler(emergencyController.active));
emergencyRouter.get('/shared', asyncHandler(emergencyController.shared));
emergencyRouter.get(
  '/:id',
  validateParams(emergencyIdSchema),
  asyncHandler(emergencyController.detail),
);
emergencyRouter.patch(
  '/:id/resolve',
  validateParams(emergencyIdSchema),
  validateBody(resolveEmergencySchema),
  asyncHandler(emergencyController.resolve),
);
emergencyRouter.get(
  '/:id/location-history',
  validateParams(emergencyIdSchema),
  asyncHandler(emergencyController.locationHistory),
);

locationRouter.post(
  '/update',
  validateBody(locationUpdateSchema),
  asyncHandler(emergencyController.updateLocation),
);
locationRouter.post(
  '/batch',
  validateBody(locationBatchSchema),
  asyncHandler(emergencyController.uploadBatch),
);
