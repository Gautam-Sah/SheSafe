import type { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      /** Set by the requireAuth middleware. */
      userId?: string;
    }
  }
}

export type AuthenticatedRequest = Request & { userId: string };
