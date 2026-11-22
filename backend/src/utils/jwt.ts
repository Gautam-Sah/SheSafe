import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ApiError } from './ApiError.js';

export interface AccessTokenPayload {
  sub: string;
}

export function signAccessToken(userId: string): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: 'women-safety-api',
  };
  return jwt.sign({}, env.JWT_SECRET, { ...options, subject: userId });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { issuer: 'women-safety-api' });
    if (typeof decoded === 'string' || !decoded.sub) {
      throw new Error('Missing subject');
    }
    return { sub: decoded.sub };
  } catch {
    throw ApiError.unauthorized('Invalid or expired token');
  }
}
