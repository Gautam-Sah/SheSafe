import { api } from './api';
import type { Fix } from './locationFeed';

export interface Heartbeat {
  emergencyId?: string;
  tripId?: string;
  fix: Pick<Fix, 'latitude' | 'longitude' | 'accuracy' | 'recordedAt'> | null;
}

export interface HeartbeatReply {
  emergencyActive?: boolean;
  tripActive?: boolean;
}

/** Used while the phone is locked, when the socket cannot stay connected. */
export async function postHeartbeat(heartbeat: Heartbeat): Promise<HeartbeatReply> {
  const { data } = await api.post<HeartbeatReply>('/presence', heartbeat);
  return data;
}
