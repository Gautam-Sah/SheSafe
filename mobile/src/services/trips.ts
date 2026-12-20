import type { Trip, TripViewer } from '../types';
import { api } from './api';

export async function startTrip(position: { latitude: number; longitude: number }): Promise<Trip> {
  const { data } = await api.post<{ trip: Trip }>('/trips', {
    latitude: position.latitude,
    longitude: position.longitude,
  });
  return data.trip;
}

export async function fetchActiveTrip(): Promise<Trip | null> {
  const { data } = await api.get<{ trip: Trip | null }>('/trips/active');
  return data.trip;
}

export async function fetchSharedTrips(): Promise<Trip[]> {
  const { data } = await api.get<{ trips: Trip[] }>('/trips/shared');
  return data.trips;
}

export async function fetchTripViewers(): Promise<TripViewer[]> {
  const { data } = await api.get<{ viewers: TripViewer[] }>('/trips/viewers');
  return data.viewers;
}

export async function fetchTrip(tripId: string): Promise<Trip> {
  const { data } = await api.get<{ trip: Trip }>(`/trips/${tripId}`);
  return data.trip;
}

export async function extendTrip(tripId: string): Promise<Trip> {
  const { data } = await api.post<{ trip: Trip }>(`/trips/${tripId}/extend`);
  return data.trip;
}

export async function endTrip(tripId: string): Promise<void> {
  await api.post(`/trips/${tripId}/end`);
}
