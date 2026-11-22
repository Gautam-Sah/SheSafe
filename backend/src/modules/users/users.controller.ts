import type { Request, Response } from 'express';
import { User } from '../../models/User.js';
import { ApiError } from '../../utils/ApiError.js';
import * as usersService from './users.service.js';

export async function getProfile(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const user = await User.findById(req.userId);
  if (!user) throw ApiError.notFound('Account not found');
  res.json({ user });
}

export async function phoneStatus(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const phone = (req.query as { phone: string }).phone;
  const user = await User.exists({ phone });
  res.json({ exists: Boolean(user) });
}

export async function updateProfile(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const user = await usersService.updateProfile(req.userId, req.body);
  res.json({ user });
}

export async function changePassword(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  await usersService.changePassword(req.userId, req.body);
  res.json({ message: 'Password updated successfully' });
}

export async function deleteAccount(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  await usersService.deleteAccount(req.userId);
  res.json({ message: 'Account deleted successfully' });
}
