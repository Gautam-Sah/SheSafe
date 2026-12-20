import type { NearbyFacility } from '../types';
import { API_URL, TUNNEL_HEADERS, api, getAuthToken } from './api';

export type FacilityType = 'police' | 'hospital';

export async function fetchNearbyFacilities(
  type: FacilityType,
  latitude: number,
  longitude: number,
  radius?: number,
): Promise<NearbyFacility[]> {
  const path = type === 'police' ? '/police/nearby' : '/hospitals/nearby';
  const { data } = await api.get<{ results: NearbyFacility[] }>(path, {
    params: { latitude, longitude, ...(radius ? { radius } : {}) },
  });
  return data.results;
}

export interface StaticMapOptions {
  latitude: number;
  longitude: number;
  zoom?: number;
  points?: { latitude: number; longitude: number }[];
}

export function staticMapUrl({
  latitude,
  longitude,
  zoom = 14,
  points = [],
}: StaticMapOptions): string {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    zoom: String(zoom),
    width: '600',
    height: '320',
  });
  if (points.length > 0) {
    params.set(
      'points',
      points
        .slice(0, 10)
        .map((point) => `${point.latitude},${point.longitude}`)
        .join(';'),
    );
  }
  return `${API_URL}/map/static?${params.toString()}`;
}

export function mapImageHeaders(): Record<string, string> | undefined {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}`, ...TUNNEL_HEADERS } : undefined;
}
