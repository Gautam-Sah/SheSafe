/** Phones check in every 5 seconds, so this allows for a few lost messages. Same in mobile. */
export const LOST_AFTER_MS = 20_000;
export const FUTURE_TOLERANCE_MS = 60_000;

export type Connection = 'live' | 'lost';

export interface HeartbeatFix {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  recordedAt: Date;
}

/** Derived from the stored time, so the answer is the same after a server restart. */
export function connectionOf(lastSeenAt: Date | null, now = Date.now()): Connection {
  return lastSeenAt && now - lastSeenAt.getTime() < LOST_AFTER_MS ? 'live' : 'lost';
}
