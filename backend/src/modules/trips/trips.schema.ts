import { z } from 'zod';

export const tripIdSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid trip id'),
});

export const startTripSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export type StartTripInput = z.infer<typeof startTripSchema>;
