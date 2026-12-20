import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier');

const latitude = z.coerce.number().min(-90).max(90);
const longitude = z.coerce.number().min(-180).max(180);
const accuracy = z.coerce.number().min(0).max(100_000);

export const emergencyIdSchema = z.object({ id: objectId });

export const createEmergencySchema = z
  .object({
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    accuracy: accuracy.optional(),
  })
  .refine((data) => (data.latitude === undefined) === (data.longitude === undefined), {
    message: 'Latitude and longitude must be provided together',
    path: ['latitude'],
  });

export const locationUpdateSchema = z.object({
  emergencySessionId: objectId,
  latitude,
  longitude,
  accuracy: accuracy.optional(),
});

/** Body is optional: older clients resolve without one. */
export const resolveEmergencySchema = z.preprocess(
  (value) => value ?? {},
  z.object({ resolvedAt: z.coerce.date().optional() }),
);

// Points are checked one by one in the service so that one bad point cannot block the rest.
export const locationBatchSchema = z.object({
  emergencySessionId: objectId,
  points: z.array(z.unknown()).min(1).max(100),
});

export const offlinePointSchema = z.object({
  id: z.string().min(1).max(64),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000).nullish(),
  recordedAt: z.coerce.date(),
});

export type ResolveEmergencyInput = z.infer<typeof resolveEmergencySchema>;
export type LocationBatchInput = z.infer<typeof locationBatchSchema>;
export type CreateEmergencyInput = z.infer<typeof createEmergencySchema>;
export type LocationUpdateInput = z.infer<typeof locationUpdateSchema>;
