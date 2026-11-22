import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import type { NearbyQuery, StaticMapQuery } from './places.schema.js';
import * as placesService from './places.service.js';

function nearbyQuery(req: Request): NearbyQuery {
  return req.query as unknown as NearbyQuery;
}

export async function policeNearby(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const results = await placesService.findNearbyFacilities('police', nearbyQuery(req));
  res.json({ results });
}

export async function hospitalsNearby(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const results = await placesService.findNearbyFacilities('hospital', nearbyQuery(req));
  res.json({ results });
}

export async function staticMap(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const image = await placesService.fetchStaticMap(req.query as unknown as StaticMapQuery);
  res.set('Cache-Control', 'private, max-age=60');
  res.type('image/png').send(image);
}
