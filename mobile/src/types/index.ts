export interface User {
  _id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface EmergencyContact {
  _id: string;
  name: string;
  phone: string;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export type EmergencyStatus = 'active' | 'resolved';

export interface EmergencySession {
  _id: string;
  userId: string;
  status: EmergencyStatus;
  startedAt: string;
  resolvedAt: string | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastLocationAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencyOwner {
  _id: string;
  name: string;
  phone: string;
}

export interface LocationPoint {
  _id: string;
  emergencySessionId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
}

export interface EmergencyAlert {
  emergencyId: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  status: EmergencyStatus;
  startedAt: string;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastLocationAt: string | null;
  lastSeenAt: string | null;
}

/** Sent when the server hears from a phone, or notices that it has gone quiet. */
export interface EmergencyPresence {
  emergencyId: string;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastLocationAt: string | null;
  lastSeenAt: string | null;
}

export interface Trip {
  tripId: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  startedAt: string;
  expiresAt: string;
  lastLatitude: number;
  lastLongitude: number;
  lastLocationAt: string;
  lastSeenAt: string;
}

export interface TripViewer {
  name: string;
  phone: string;
  hasAccount: boolean;
}

export interface NearbyFacility {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  phone: string | null;
  openNow: boolean | null;
  mapsUri: string | null;
}

export interface ApiErrorPayload {
  error?: string;
  message?: string;
  details?: { field: string; message: string }[];
}
