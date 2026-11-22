import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import * as authService from './auth.service.js';

export async function register(req: Request, res: Response) {
  const { confirmPassword: _confirmPassword, ...input } = req.body;
  const { token, user } = await authService.registerUser(input);
  res.status(201).json({ token, user });
}

export async function login(req: Request, res: Response) {
  const { token, user } = await authService.loginUser(req.body);
  res.json({ token, user });
}

export async function logout(_req: Request, res: Response) {
  // JWTs are stateless: the client removes the token from secure storage.
  res.json({ message: 'Logged out successfully' });
}

export async function me(req: Request, res: Response) {
  if (!req.userId) throw ApiError.unauthorized();
  const user = await authService.getUserById(req.userId);
  res.json({ user });
}
