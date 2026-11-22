import * as Location from 'expo-location';
import { create } from 'zustand';
import * as emergencyService from '../services/emergency';
import type { Coordinate } from '../services/emergency';
import {
  connectSocket,
  disconnectSocket,
  joinEmergencyRoom,
  leaveEmergencyRoom,
} from '../services/socket';
import type { EmergencyAlert, EmergencySession, LocationPoint } from '../types';
import { getApiErrorMessage } from '../utils/errors';

interface SocketLocationPayload {
  emergencyId: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
  status: string;
}

interface EmergencyState {
  session: EmergencySession | null;
  locations: LocationPoint[];
  alerts: EmergencyAlert[];
  starting: boolean;
  resolving: boolean;
  tracking: boolean;
  error: string | null;
  trackingError: string | null;
  lastLocationAt: string | null;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  startSOS: () => Promise<EmergencySession>;
  startTracking: () => Promise<void>;
  stopTracking: () => void;
  resolve: () => Promise<void>;
  clearResolved: () => void;
  receiveAlert: (alert: EmergencyAlert) => void;
  dismissAlert: (emergencyId: string) => void;
  applyLocationUpdate: (payload: SocketLocationPayload) => void;
  applyResolved: (emergencyId: string) => void;
  reset: () => void;
}

let locationSubscription: Location.LocationSubscription | null = null;
let socketListenersAttached = false;

async function refreshSharedAlerts(): Promise<void> {
  try {
    const alerts = await emergencyService.fetchSharedActiveEmergencies();
    for (const alert of alerts) {
      useEmergencyStore.getState().receiveAlert(alert);
    }
  } catch {
    // Live socket alerts still work if the catch-up request fails.
  }
}

function attachSocketListeners(): void {
  const socket = connectSocket();
  if (!socket || socketListenersAttached) return;
  socketListenersAttached = true;

  socket.on('emergency:alert', (alert: EmergencyAlert) => {
    useEmergencyStore.getState().receiveAlert(alert);
  });
  socket.on('emergency:location-updated', (payload: SocketLocationPayload) => {
    useEmergencyStore.getState().applyLocationUpdate(payload);
  });
  socket.on('emergency:resolved', (payload: { emergencyId: string }) => {
    useEmergencyStore.getState().applyResolved(payload.emergencyId);
  });
  socket.on('connect', () => {
    const session = useEmergencyStore.getState().session;
    if (session?.status === 'active') {
      void joinEmergencyRoom(session._id);
    }
    // Recover alerts for emergencies started while this app was offline.
    void refreshSharedAlerts();
  });
}

function appendLocation(locations: LocationPoint[], next: LocationPoint): LocationPoint[] {
  if (
    locations.some(
      (location) =>
        location._id === next._id ||
        (location.recordedAt === next.recordedAt &&
          location.latitude === next.latitude &&
          location.longitude === next.longitude),
    )
  ) {
    return locations;
  }
  return [...locations, next].slice(-1000);
}

export const useEmergencyStore = create<EmergencyState>((set, get) => ({
  session: null,
  locations: [],
  alerts: [],
  starting: false,
  resolving: false,
  tracking: false,
  error: null,
  trackingError: null,
  lastLocationAt: null,
  bootstrapped: false,

  bootstrap: async () => {
    attachSocketListeners();
    if (get().bootstrapped) return;
    set({ bootstrapped: true });

    try {
      const sharedAlerts = await emergencyService.fetchSharedActiveEmergencies();
      for (const alert of sharedAlerts) {
        get().receiveAlert(alert);
      }
    } catch {
      // Live socket alerts still work without the catch-up request.
    }

    try {
      const active = await emergencyService.fetchActiveEmergency();
      if (!active) return;
      set({ session: active, lastLocationAt: active.updatedAt });
      void get().startTracking();
    } catch {
      // Silent: the home screen still works without an active session.
    }
  },

  startSOS: async () => {
    set({ starting: true, error: null, trackingError: null });
    try {
      let coordinate: Coordinate | null = null;
      let locationError: string | null = null;

      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) {
        try {
          const position = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.High,
          });
          coordinate = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy ?? null,
          };
        } catch {
          locationError = 'GPS is unavailable right now. The alert was created without a location.';
        }
      } else {
        locationError =
          'Location permission was denied. The alert was created without a location.';
      }

      const session = await emergencyService.createEmergency(coordinate);
      set({
        session,
        starting: false,
        locations: [],
        lastLocationAt: coordinate ? new Date().toISOString() : null,
        trackingError: locationError,
      });
      if (coordinate) {
        // Ensure the owner's history includes the first captured point immediately.
        void emergencyService
          .fetchLocationHistory(session._id)
          .then((locations) => set({ locations }))
          .catch(() => undefined);
      }
      void get().startTracking();
      return session;
    } catch (error) {
      const message = getApiErrorMessage(error);
      set({ starting: false, error: message });
      throw error;
    }
  },

  startTracking: async () => {
    const session = get().session;
    if (!session || session.status !== 'active' || locationSubscription) return;

    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (!permission.granted) {
      set({
        tracking: false,
        trackingError:
          'Location sharing is off because permission was denied. Enable it in Android settings to share live location.',
      });
      return;
    }

    set({ tracking: true, trackingError: null });
    void joinEmergencyRoom(session._id);

    try {
      locationSubscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 10_000,
          distanceInterval: 10,
        },
        (position) => {
          const current = get().session;
          if (!current || current.status !== 'active') return;
          void emergencyService
            .updateLocation(current._id, {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracy: position.coords.accuracy ?? null,
            })
            .then(({ emergency, location }) => {
              set((state) => ({
                session: emergency,
                locations: appendLocation(state.locations, location),
                lastLocationAt: location.recordedAt,
                trackingError: null,
              }));
            })
            .catch((error: unknown) => {
              set({ trackingError: getApiErrorMessage(error) });
            });
        },
      );
    } catch {
      set({
        tracking: false,
        trackingError: 'Could not start GPS tracking. Check that location services are enabled.',
      });
    }
  },

  stopTracking: () => {
    locationSubscription?.remove();
    locationSubscription = null;
    const session = get().session;
    if (session) leaveEmergencyRoom(session._id);
    set({ tracking: false });
  },

  resolve: async () => {
    const session = get().session;
    if (!session || session.status !== 'active') return;
    set({ resolving: true, error: null });
    try {
      const resolved = await emergencyService.resolveEmergency(session._id);
      get().stopTracking();
      set({ session: resolved, resolving: false });
    } catch (error) {
      set({ resolving: false, error: getApiErrorMessage(error) });
      throw error;
    }
  },

  clearResolved: () => {
    set({
      session: null,
      locations: [],
      tracking: false,
      trackingError: null,
      lastLocationAt: null,
      error: null,
    });
  },

  receiveAlert: (alert) => {
    set((state) => ({
      alerts: [alert, ...state.alerts.filter((item) => item.emergencyId !== alert.emergencyId)].slice(
        0,
        5,
      ),
    }));
  },

  dismissAlert: (emergencyId) => {
    set((state) => ({
      alerts: state.alerts.filter((alert) => alert.emergencyId !== emergencyId),
    }));
  },

  applyLocationUpdate: (payload) => {
    set((state) => {
      const alerts = state.alerts.map((alert) =>
        alert.emergencyId === payload.emergencyId
          ? {
              ...alert,
              lastLatitude: payload.latitude,
              lastLongitude: payload.longitude,
            }
          : alert,
      );

      if (!state.session || state.session._id !== payload.emergencyId) {
        return { alerts, lastLocationAt: payload.recordedAt };
      }

      const point: LocationPoint = {
        _id: `${payload.emergencyId}-${payload.recordedAt}`,
        emergencySessionId: payload.emergencyId,
        latitude: payload.latitude,
        longitude: payload.longitude,
        accuracy: payload.accuracy,
        recordedAt: payload.recordedAt,
      };

      return {
        alerts,
        session: {
          ...state.session,
          lastLatitude: payload.latitude,
          lastLongitude: payload.longitude,
        },
        locations: appendLocation(state.locations, point),
        lastLocationAt: payload.recordedAt,
      };
    });
  },

  applyResolved: (emergencyId) => {
    if (get().session?._id !== emergencyId) {
      set((state) => ({
        alerts: state.alerts.map((alert) =>
          alert.emergencyId === emergencyId ? { ...alert, status: 'resolved' } : alert,
        ),
      }));
      return;
    }
    get().stopTracking();
    set((state) => ({
      session: state.session
        ? { ...state.session, status: 'resolved', resolvedAt: new Date().toISOString() }
        : null,
    }));
  },

  reset: () => {
    locationSubscription?.remove();
    locationSubscription = null;
    disconnectSocket();
    socketListenersAttached = false;
    set({
      session: null,
      locations: [],
      alerts: [],
      starting: false,
      resolving: false,
      tracking: false,
      error: null,
      trackingError: null,
      lastLocationAt: null,
      bootstrapped: false,
    });
  },
}));
