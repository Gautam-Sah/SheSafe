import { Router, type Request } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { startTripSchema, tripIdSchema } from './trips.schema.js';
import * as tripsService from './trips.service.js';

export const tripsRouter = Router();

tripsRouter.use(requireAuth);

function userId(req: Request): string {
  if (!req.userId) throw ApiError.unauthorized();
  return req.userId;
}

const tripId = (req: Request) => String(req.params.id);

tripsRouter.post(
  '/',
  validateBody(startTripSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json({ trip: await tripsService.startTrip(userId(req), req.body) });
  }),
);
tripsRouter.get(
  '/active',
  asyncHandler(async (req, res) => {
    res.json({ trip: await tripsService.getActiveTrip(userId(req)) });
  }),
);
tripsRouter.get(
  '/shared',
  asyncHandler(async (req, res) => {
    res.json({ trips: await tripsService.listSharedTrips(userId(req)) });
  }),
);
tripsRouter.get(
  '/viewers',
  asyncHandler(async (req, res) => {
    res.json({ viewers: await tripsService.listViewers(userId(req)) });
  }),
);
tripsRouter.get(
  '/:id',
  validateParams(tripIdSchema),
  asyncHandler(async (req, res) => {
    res.json({ trip: await tripsService.getTripForViewer(userId(req), tripId(req)) });
  }),
);
tripsRouter.post(
  '/:id/extend',
  validateParams(tripIdSchema),
  asyncHandler(async (req, res) => {
    res.json({ trip: await tripsService.extendTrip(userId(req), tripId(req)) });
  }),
);
tripsRouter.post(
  '/:id/end',
  validateParams(tripIdSchema),
  asyncHandler(async (req, res) => {
    await tripsService.endTrip(userId(req), tripId(req));
    res.json({ message: 'Trip ended' });
  }),
);
