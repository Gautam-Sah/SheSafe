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

export type CreateEmergencyInput = z.infer<typeof createEmergencySchema>;
export type LocationUpdateInput = z.infer<typeof locationUpdateSchema>;
