import { z } from 'zod';
import * as emergencyService from '../emergency/emergency.service.js';
import * as tripsService from '../trips/trips.service.js';
import { FUTURE_TOLERANCE_MS, LOST_AFTER_MS } from './connection.js';

const SWEEP_INTERVAL_MS = 5_000;
const objectId = z.string().regex(/^[a-f\d]{24}$/i);

export const heartbeatSchema = z
  .object({
    emergencyId: objectId.optional(),
    tripId: objectId.optional(),
    fix: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracy: z.number().min(0).max(100_000).nullish(),
        recordedAt: z.coerce.date(),
      })
      .nullish(),
  })
  .refine((data) => data.emergencyId || data.tripId, { message: 'Nothing to update' });

/** Still counts as contact when the location time is implausible; only the location is dropped. */
export async function recordPresence(
  userId: string,
  input: z.infer<typeof heartbeatSchema>,
): Promise<{ emergencyActive?: boolean; tripActive?: boolean }> {
  const fix =
    input.fix && input.fix.recordedAt.getTime() <= Date.now() + FUTURE_TOLERANCE_MS
      ? input.fix
      : null;
  const result: { emergencyActive?: boolean; tripActive?: boolean } = {};
  if (input.emergencyId) {
    result.emergencyActive = await emergencyService.recordHeartbeat(userId, input.emergencyId, fix);
  }
  if (input.tripId) {
    result.tripActive = await tripsService.recordHeartbeat(userId, input.tripId, fix);
  }
  return result;
}

export async function sweepPresence(now = Date.now()): Promise<void> {
  const silentBefore = new Date(now - LOST_AFTER_MS);
  await emergencyService.sweepEmergencies(silentBefore);
  await tripsService.sweepTrips(silentBefore, now);
}

export function startPresenceSweep(): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void sweepPresence()
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error('Presence sweep failed:', error);
      })
      .finally(() => {
        running = false;
      });
  }, SWEEP_INTERVAL_MS);
  return () => clearInterval(timer);
}
