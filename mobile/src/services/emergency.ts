import type { StoredPoint } from '../storage/types';
import type {
  EmergencyAlert,
  EmergencyOwner,
  EmergencySession,
  LocationPoint,
} from '../types';
import { api } from './api';

export interface Coordinate {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
}

export async function createEmergency(
  coordinate?: Coordinate | null,
): Promise<EmergencySession> {
  const { data } = await api.post<{ emergency: EmergencySession }>(
    '/emergency',
    coordinate ?? {},
  );
  return data.emergency;
}

export async function fetchActiveEmergency(): Promise<EmergencySession | null> {
  const { data } = await api.get<{ emergency: EmergencySession | null }>('/emergency/active');
  return data.emergency;
}

export async function fetchSharedActiveEmergencies(): Promise<EmergencyAlert[]> {
  const { data } = await api.get<{ alerts: EmergencyAlert[] }>('/emergency/shared');
  return data.alerts;
}

export async function fetchEmergency(
  emergencyId: string,
): Promise<{ emergency: EmergencySession; owner: EmergencyOwner }> {
  const { data } = await api.get<{
    emergency: EmergencySession;
    owner: EmergencyOwner;
  }>(`/emergency/${emergencyId}`);
  return data;
}

export async function resolveEmergency(
  emergencyId: string,
  resolvedAt?: string,
): Promise<EmergencySession> {
  const { data } = await api.patch<{ emergency: EmergencySession }>(
    `/emergency/${emergencyId}/resolve`,
    { resolvedAt },
  );
  return data.emergency;
}

export async function uploadPoints(
  emergencySessionId: string,
  points: StoredPoint[],
): Promise<void> {
  await api.post('/location/batch', {
    emergencySessionId,
    points: points.map(({ id, latitude, longitude, accuracy, recordedAt }) => ({
      id,
      latitude,
      longitude,
      accuracy,
      recordedAt,
    })),
  });
}

export async function fetchLocationHistory(emergencyId: string): Promise<LocationPoint[]> {
  const { data } = await api.get<{ locations: LocationPoint[] }>(
    `/emergency/${emergencyId}/location-history`,
  );
  return data.locations;
}
