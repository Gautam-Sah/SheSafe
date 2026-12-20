import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { verifyAccessToken } from '../utils/jwt.js';

const WINDOW_MS = 15 * 60 * 1000;
const SIGNED_OUT_LIMIT = 300;
const common = {
  windowMs: WINDOW_MS,
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
};

function ipKey(req: Request): string {
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

/** The account behind a valid login, so that people on one network do not share a limit. */
function accountKey(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    return `user:${verifyAccessToken(header.slice('Bearer '.length).trim()).sub}`;
  } catch {
    return null;
  }
}

/** Counts each signed-in account separately, and everyone else by internet address. */
export function accountLimiter(signedInLimit: number) {
  return rateLimit({
    ...common,
    limit: (req) => (accountKey(req) ? signedInLimit : SIGNED_OUT_LIMIT),
    keyGenerator: (req) => accountKey(req) ?? ipKey(req),
    message: { error: 'Too many requests, please try again later' },
  });
}

/** SOS and trip traffic has its own allowance, so nothing else in the app can use it up. */
export const SAFETY_PATHS = ['/api/emergency', '/api/location', '/api/presence', '/api/trips'];
export const safetyLimiter = accountLimiter(1_500);
export const globalLimiter = accountLimiter(600);

// Only failed attempts count, so a shared network cannot lock people out by signing in normally.
const failedAttempts = {
  ...common,
  skipSuccessfulRequests: true,
  message: { error: 'Too many authentication attempts, please try again later' },
};

/** Guessing one account's password. */
export const authLimiter = rateLimit({
  ...failedAttempts,
  limit: 20,
  keyGenerator: (req) => {
    const email: unknown = req.body?.email;
    const account = typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : '';
    return `${ipKey(req)}:${account}`;
  },
});

/** Guessing across many accounts from one address. */
export const authNetworkLimiter = rateLimit({ ...failedAttempts, limit: 100, keyGenerator: ipKey });
