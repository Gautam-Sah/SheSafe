import * as Location from 'expo-location';
import { create } from 'zustand';
import { serverNow } from '../lib/clock';
import { isWorthSaving } from '../lib/recorder';
import { getCurrentUserId } from '../services/currentUser';
import * as emergencyService from '../services/emergency';
import type { Coordinate } from '../services/emergency';
import { getFreshFix, getKnownPosition, type Fix } from '../services/locationFeed';
import { outbox } from '../services/outbox';
import {
  connectSocket,
  disconnectSocket,
  joinEmergencyRoom,
  leaveEmergencyRoom,
} from '../services/socket';
import { localStore } from '../storage/localStore';
import type {
  EmergencyAlert,
  EmergencyPresence,
  EmergencySession,
  LocationPoint,
} from '../types';
import { errorKind, getApiErrorMessage } from '../utils/errors';
import { canTryNetwork, isOnline } from './networkStore';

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
  /** The SOS was ended on this phone, but the server has not been told yet. */
  endPending: boolean;
  /** An SOS request got no answer, so the server may have started one. */
  startUnconfirmed: boolean;
  bootstrapped: boolean;
  bootstrap: () => Promise<void>;
  reconcile: () => Promise<void>;
  startSOS: () => Promise<EmergencySession>;
  startTracking: () => Promise<void>;
  stopTracking: () => void;
  trackingFailed: () => void;
  recordFix: (fix: Fix) => Promise<void>;
  resolve: () => Promise<void>;
  clearResolved: () => void;
  receiveAlert: (alert: EmergencyAlert) => void;
  dismissAlert: (emergencyId: string) => void;
  applyLocationUpdate: (payload: SocketLocationPayload) => void;
  applyPresence: (payload: EmergencyPresence) => void;
  applyResolved: (emergencyId: string) => void;
  reset: () => void;
}

let socketListenersAttached = false;

const sessionKey = (userId: string) => `${userId}:emergency`;

/** Keeps the running SOS on the phone, so that it survives a restart without internet. */
async function saveSession(session: EmergencySession | null): Promise<void> {
  const userId = getCurrentUserId();
  if (!userId) return;
  try {
    if (session?.status === 'active') {
      await localStore.set(sessionKey(userId), JSON.stringify(session));
    } else {
      await localStore.remove(sessionKey(userId));
    }
  } catch {
    // Sharing still works from memory if the phone's storage fails.
  }
}

async function loadSession(): Promise<EmergencySession | null> {
  const userId = getCurrentUserId();
  if (!userId) return null;
  try {
    const saved = await localStore.get(sessionKey(userId));
    return saved ? (JSON.parse(saved) as EmergencySession) : null;
  } catch {
    return null;
  }
}

async function unsentEnds(): Promise<Set<string>> {
  const userId = getCurrentUserId();
  if (!userId) return new Set();
  const { ends } = await outbox.pending(userId);
  return new Set(ends.filter((end) => end.kind === 'emergency').map((end) => end.id));
}

/**
 * Starts an SOS. If the answer was lost, or one is already running, the server may hold an SOS
 * that this phone does not know about, so look for it before reporting a failure.
 */
async function createOrAdopt(coordinate: Coordinate | null): Promise<EmergencySession> {
  try {
    return await emergencyService.createEmergency(coordinate);
  } catch (error) {
    const kind = errorKind(error);
    if (kind !== 'network' && kind !== 'gone') throw error;
    const active = await emergencyService.fetchActiveEmergency().catch(() => null);
    if (active && !(await unsentEnds()).has(active._id)) return active;
    throw error;
  }
}

/** The alert is already out: now ask for permission, switch GPS on and send the position. */
async function locateAfterAlert(sessionId: string): Promise<void> {
  const store = useEmergencyStore.getState;
  const running = () => store().session?._id === sessionId && store().session?.status === 'active';
  await store().startTracking();
  if (!running() || !store().tracking) return;
  // This follows a tap, so Android may ask to switch location on. Leave time to answer.
  const fix = await getFreshFix(5_000, 60_000, true);
  if (!fix || !running()) return;
  // Tracking stops if location was off a moment ago.
  if (!store().tracking) await store().startTracking();
  await store().recordFix(fix);
}

async function refreshSharedAlerts(): Promise<void> {
  try {
    const alerts = await emergencyService.fetchSharedActiveEmergencies();
    const active = new Set(alerts.map((alert) => alert.emergencyId));
    // An SOS that ended while this phone was offline is missing from the list.
    for (const alert of useEmergencyStore.getState().alerts) {
      if (!active.has(alert.emergencyId)) {
        useEmergencyStore.getState().applyResolved(alert.emergencyId);
      }
    }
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
  socket.on('emergency:presence', (payload: EmergencyPresence) => {
    useEmergencyStore.getState().applyPresence(payload);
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
  endPending: false,
  startUnconfirmed: false,
  bootstrapped: false,

  bootstrap: async () => {
    attachSocketListeners();
    if (get().bootstrapped) return;
    set({ bootstrapped: true });

    // Show a running SOS straight away, even without internet.
    const saved = await loadSession();
    if (saved?.status === 'active' && !get().session) {
      set({ session: saved, lastLocationAt: saved.lastLocationAt });
      void get().startTracking();
    }
    await Promise.all([refreshSharedAlerts(), get().reconcile()]);
  },

  /** Sends what is waiting, then matches this phone with the server. Runs on each reconnect. */
  reconcile: async () => {
    const userId = getCurrentUserId();
    if (!userId || get().starting || get().resolving) return;
    try {
      await outbox.flush();
      const ended = await unsentEnds();
      set({ endPending: ended.size > 0 });

      const before = get().session;
      const active = await emergencyService.fetchActiveEmergency();
      // Ignore the answer if an SOS was started or ended while waiting for it.
      const current = get().session;
      if (getCurrentUserId() !== userId || get().starting || get().resolving) return;
      if (current?._id !== before?._id || current?.status !== before?.status) return;
      set({ startUnconfirmed: false });

      if (active && !ended.has(active._id)) {
        if (current?._id === active._id && current.status === 'active') return;
        set({ session: active, lastLocationAt: active.lastLocationAt });
        await saveSession(active);
        void get().startTracking();
      } else if (!active && current?.status === 'active') {
        get().applyResolved(current._id);
      }
    } catch {
      // Still offline. The saved SOS keeps running and this is repeated on reconnect.
    }
  },

  startSOS: async () => {
    set({ starting: true, error: null, trackingError: null });
    try {
      // Alert first. Waiting for GPS or a permission answer could delay the call for help forever.
      const coordinate = await getKnownPosition();

      // An earlier SOS that ended offline must be closed before a new one can start.
      if ((await unsentEnds()).size > 0) await outbox.flushEnds();
      const session = await createOrAdopt(coordinate);
      await saveSession(session);
      set({
        session,
        endPending: false,
        startUnconfirmed: false,
        starting: false,
        locations: [],
        lastLocationAt: session.lastLocationAt,
        trackingError: null,
      });
      if (coordinate) {
        // Ensure the owner's history includes the first captured point immediately.
        void emergencyService
          .fetchLocationHistory(session._id)
          .then((locations) => set({ locations }))
          .catch(() => undefined);
      }
      void locateAfterAlert(session._id);
      return session;
    } catch (error) {
      const unconfirmed = errorKind(error) === 'network';
      set({
        starting: false,
        startUnconfirmed: unconfirmed,
        error: unconfirmed ? null : getApiErrorMessage(error),
      });
      throw error;
    }
  },

  startTracking: async () => {
    const session = get().session;
    if (!session || session.status !== 'active' || get().tracking) return;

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

    if (get().session?._id !== session._id || get().session?.status !== 'active') return;
    // services/sharing.ts sees this and switches GPS on.
    set({ tracking: true, trackingError: null });
    void joinEmergencyRoom(session._id);
  },

  trackingFailed: () => {
    set({
      tracking: false,
      trackingError: 'Could not start GPS tracking. Check that location services are enabled.',
    });
  },

  stopTracking: () => {
    const session = get().session;
    if (session) leaveEmergencyRoom(session._id);
    set({ tracking: false });
  },

  /** Saves the point on the phone first, so that losing the connection cannot lose it. */
  recordFix: async (fix) => {
    const { session, tracking } = get();
    const userId = getCurrentUserId();
    if (!userId || !tracking || session?.status !== 'active') return;
    const { lastLatitude, lastLongitude, lastLocationAt } = session;
    const last =
      lastLatitude !== null && lastLongitude !== null && lastLocationAt
        ? { latitude: lastLatitude, longitude: lastLongitude, at: Date.parse(lastLocationAt) }
        : null;
    if (!isWorthSaving(last, { ...fix, at: Date.parse(fix.recordedAt) })) return;
    const point = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy: fix.accuracy,
      recordedAt: fix.recordedAt,
    };
    const updated = {
      ...session,
      lastLatitude: fix.latitude,
      lastLongitude: fix.longitude,
      lastLocationAt: fix.recordedAt,
    };
    set((state) => ({
      session: updated,
      locations: appendLocation(state.locations, {
        ...point,
        _id: point.id,
        emergencySessionId: session._id,
      }),
      lastLocationAt: fix.recordedAt,
    }));
    try {
      await outbox.addPoint({ ...point, userId, sessionId: session._id });
      // Skip if the SOS ended while the point was being stored.
      if (get().session?._id === session._id && get().session?.status === 'active') {
        await saveSession(updated);
      } else {
        await saveSession(get().session);
      }
      if (canTryNetwork()) await outbox.flush();
    } catch {
      set({ trackingError: 'Could not save your location on this phone.' });
    }
  },

  resolve: async () => {
    const session = get().session;
    if (!session || session.status !== 'active') return;
    set({ resolving: true, error: null });
    const endedAt = new Date(serverNow()).toISOString();

    const finish = async (resolved: EmergencySession, endPending: boolean) => {
      get().stopTracking();
      set({ session: resolved, resolving: false, endPending });
      await saveSession(null);
    };
    const endedHere: EmergencySession = { ...session, status: 'resolved', resolvedAt: endedAt };

    try {
      if (isOnline()) {
        try {
          // Contacts are told first. Points still waiting are accepted afterwards.
          const resolved = await emergencyService.resolveEmergency(session._id, endedAt);
          await finish(resolved, false);
          void outbox.flush().catch(() => undefined);
          return;
        } catch (error) {
          const kind = errorKind(error);
          if (kind === 'gone') {
            // Already ended on the server.
            await finish(endedHere, false);
            void outbox.flush().catch(() => undefined);
            return;
          }
          if (kind !== 'network') throw error;
        }
      }
      const userId = getCurrentUserId();
      if (!userId) throw new Error('Please sign in again.');
      await outbox.queueEnd(userId, { kind: 'emergency', id: session._id, endedAt });
      await finish(endedHere, true);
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
              lastLocationAt: payload.recordedAt,
              lastSeenAt: new Date(serverNow()).toISOString(),
            }
          : alert,
      );

      if (!state.session || state.session._id !== payload.emergencyId) {
        return { alerts };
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

  applyPresence: ({ emergencyId, ...seen }) => {
    set((state) => ({
      alerts: state.alerts.map((alert) =>
        alert.emergencyId === emergencyId ? { ...alert, ...seen } : alert,
      ),
    }));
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
    if (get().session?.status === 'resolved') return;
    get().stopTracking();
    set((state) => ({
      session: state.session
        ? { ...state.session, status: 'resolved', resolvedAt: new Date().toISOString() }
        : null,
    }));
    void saveSession(null);
  },

  reset: () => {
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
      endPending: false,
      startUnconfirmed: false,
      bootstrapped: false,
    });
  },
}));
