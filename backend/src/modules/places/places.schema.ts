import { z } from 'zod';
import { env } from '../../config/env.js';

export const nearbyQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radius: z.coerce
    .number()
    .int()
    .min(100)
    .max(50_000)
    .default(env.GOOGLE_PLACES_RADIUS_METERS),
});

export const staticMapQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  zoom: z.coerce.number().int().min(1).max(20).default(14),
  width: z.coerce.number().int().min(200).max(640).default(600),
  height: z.coerce.number().int().min(150).max(640).default(320),
  points: z
    .string()
    .max(500)
    .regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?(;-?\d+(\.\d+)?,-?\d+(\.\d+)?){0,9}$/, 'Invalid map points')
    .optional(),
});

export type NearbyQuery = z.infer<typeof nearbyQuerySchema>;
export type StaticMapQuery = z.infer<typeof staticMapQuerySchema>;
