import { Router } from 'express';
import type { z } from 'zod';
import { requireAuth } from '../../middleware/requireAuth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { findZones, saveReports, zoneReportsSchema, zonesQuerySchema } from './zones.service.js';

export const zonesRouter = Router();

zonesRouter.use(requireAuth);

zonesRouter.get(
  '/',
  validateQuery(zonesQuerySchema),
  asyncHandler(async (req, res) => {
    const { latitude, longitude } = req.query as unknown as z.infer<typeof zonesQuerySchema>;
    res.json(await findZones(latitude, longitude));
  }),
);
zonesRouter.post(
  '/reports',
  validateBody(zoneReportsSchema),
  asyncHandler(async (req, res) => {
    if (!req.userId) throw ApiError.unauthorized();
    res.json({ accepted: await saveReports(req.userId, req.body) });
  }),
);
