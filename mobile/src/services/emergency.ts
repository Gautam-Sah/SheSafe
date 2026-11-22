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

export async function resolveEmergency(emergencyId: string): Promise<EmergencySession> {
  const { data } = await api.patch<{ emergency: EmergencySession }>(
    `/emergency/${emergencyId}/resolve`,
  );
  return data.emergency;
}

export async function updateLocation(
  emergencySessionId: string,
  coordinate: Coordinate,
): Promise<{ emergency: EmergencySession; location: LocationPoint }> {
  const { data } = await api.post<{
    emergency: EmergencySession;
    location: LocationPoint;
  }>('/location/update', {
    emergencySessionId,
    latitude: coordinate.latitude,
    longitude: coordinate.longitude,
    accuracy: coordinate.accuracy ?? undefined,
  });
  return data;
}

export async function fetchLocationHistory(emergencyId: string): Promise<LocationPoint[]> {
  const { data } = await api.get<{ locations: LocationPoint[] }>(
    `/emergency/${emergencyId}/location-history`,
  );
  return data.locations;
}
