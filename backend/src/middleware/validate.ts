import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { ApiError } from '../utils/ApiError.js';

function formatIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

/** Parses and replaces req.body with the validated payload. */
export function validateBody<T extends z.ZodType>(schema: T): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(ApiError.badRequest('Validation failed', formatIssues(result.error)));
    }
    req.body = result.data;
    next();
  };
}

/** Validates req.query and replaces it on success. */
export function validateQuery<T extends z.ZodType>(schema: T): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return next(ApiError.badRequest('Invalid query parameters', formatIssues(result.error)));
    }
    // Express 5 defines req.query with a getter, so replace the property instead of
    // mutating it. Mutating the returned object loses schema defaults (e.g. map width/height).
    Object.defineProperty(req, 'query', {
      value: result.data,
      writable: true,
      enumerable: true,
      configurable: true,
    });
    next();
  };
}

/** Validates req.params and replaces them on success (Express 5 allows this). */
export function validateParams<T extends z.ZodType>(schema: T): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return next(ApiError.badRequest('Invalid request parameters', formatIssues(result.error)));
    }
    req.params = result.data as typeof req.params;
    next();
  };
}
