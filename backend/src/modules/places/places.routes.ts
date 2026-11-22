import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import * as placesController from './places.controller.js';
import { nearbyQuerySchema, staticMapQuerySchema } from './places.schema.js';

export const policeRouter = Router();
export const hospitalsRouter = Router();
export const mapRouter = Router();

policeRouter.use(requireAuth);
hospitalsRouter.use(requireAuth);
mapRouter.use(requireAuth);

policeRouter.get(
  '/nearby',
  validateQuery(nearbyQuerySchema),
  asyncHandler(placesController.policeNearby),
);

hospitalsRouter.get(
  '/nearby',
  validateQuery(nearbyQuerySchema),
  asyncHandler(placesController.hospitalsNearby),
);

mapRouter.get(
  '/static',
  validateQuery(staticMapQuerySchema),
  asyncHandler(placesController.staticMap),
);
