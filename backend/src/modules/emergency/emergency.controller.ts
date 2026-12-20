import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import * as emergencyService from './emergency.service.js';

function emergencyId(req: Request): string {
  const id = req.params.id;
  if (typeof id !== 'string') throw ApiError.badRequest('Invalid emergency id');
  return id;
}

export async function create(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const emergency = await emergencyService.createEmergency(req.userId, req.body);
  res.status(201).json({ emergency });
}

export async function active(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const emergency = await emergencyService.getActiveEmergency(req.userId);
  res.json({ emergency });
}

export async function shared(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const alerts = await emergencyService.getSharedActiveEmergencies(req.userId);
  res.json({ alerts });
}

export async function detail(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const result = await emergencyService.getEmergencyForViewer(req.userId, emergencyId(req));
  res.json({ emergency: result.session, owner: result.owner });
}

export async function resolve(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const emergency = await emergencyService.resolveEmergency(
    req.userId,
    emergencyId(req),
    req.body,
  );
  res.json({ emergency });
}

export async function locationHistory(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const locations = await emergencyService.getLocationHistory(req.userId, emergencyId(req));
  res.json({ locations });
}

export async function uploadBatch(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  res.json(await emergencyService.recordLocationBatch(req.userId, req.body));
}

export async function updateLocation(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const result = await emergencyService.recordLocation(req.userId, req.body);
  res.status(201).json({ emergency: result.session, location: result.location });
}
