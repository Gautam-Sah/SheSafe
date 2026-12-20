import * as Location from 'expo-location';
import { create } from 'zustand';
import { serverNow } from '../lib/clock';
import { getCurrentUserId } from '../services/currentUser';
import { getFreshFix } from '../services/locationFeed';
import { outbox } from '../services/outbox';
import { connectSocket } from '../services/socket';
import * as tripService from '../services/trips';
import { localStore } from '../storage/localStore';
import type { Trip, TripViewer } from '../types';
import { errorKind, getApiErrorMessage } from '../utils/errors';
import { isOnline } from './networkStore';

interface TripState {
  /** The signed-in person's own trip. */
  trip: Trip | null;
  /** Trips that other people share with them. */
  shared: Trip[];
  viewers: TripViewer[] | null;
  sheetOpen: boolean;
  busy: boolean;
  error: string | null;
  notice: string | null;
  endPending: boolean;
  bootstrap: () => Promise<void>;
  reconcile: () => Promise<void>;
  openSheet: () => void;
  closeSheet: () => void;
  start: () => Promise<boolean>;
  extend: () => Promise<void>;
  end: () => Promise<void>;
  applyUpdate: (trip: Trip) => void;
  applyEnded: (tripId: string, reason: string) => void;
  clearNotice: () => void;
  reset: () => void;
}

const TIME_LIMIT_NOTICE = 'Your trip reached its time limit, so location sharing has stopped.';
const tripKey = (userId: string) => `${userId}:trip`;
let listenersAttached = false;

async function saveTrip(trip: Trip | null): Promise<void> {
  const userId = getCurrentUserId();
  if (!userId) return;
  try {
    if (trip) await localStore.set(tripKey(userId), JSON.stringify(trip));
    else await localStore.remove(tripKey(userId));
  } catch {
    // Sharing still works from memory if the phone's storage fails.
  }
}

async function unsentEnds(): Promise<Set<string>> {
  const userId = getCurrentUserId();
  if (!userId) return new Set();
  const { ends } = await outbox.pending(userId);
  return new Set(ends.filter((end) => end.kind === 'trip').map((end) => end.id));
}

function attachListeners(): void {
  const socket = connectSocket();
  if (!socket || listenersAttached) return;
  listenersAttached = true;
  socket.on('trip:updated', (trip: Trip) => useTripStore.getState().applyUpdate(trip));
  socket.on('trip:ended', ({ tripId, reason }: { tripId: string; reason: string }) =>
    useTripStore.getState().applyEnded(tripId, reason),
  );
  socket.on('connect', () => void useTripStore.getState().reconcile());
}

export const useTripStore = create<TripState>((set, get) => ({
  trip: null,
  shared: [],
  viewers: null,
  sheetOpen: false,
  busy: false,
  error: null,
  notice: null,
  endPending: false,

  bootstrap: async () => {
    attachListeners();
    const userId = getCurrentUserId();
    if (!userId) return;
    try {
      const saved = await localStore.get(tripKey(userId));
      if (saved && !get().trip && getCurrentUserId() === userId) {
        set({ trip: JSON.parse(saved) as Trip });
      }
    } catch {
      // The server copy is loaded below.
    }
    await get().reconcile();
  },

  reconcile: async () => {
    const userId = getCurrentUserId();
    if (!userId || get().busy) return;
    try {
      await outbox.flush();
      const ended = await unsentEnds();
      set({ endPending: ended.size > 0 });
      const before = get().trip?.tripId;
      const [active, shared] = await Promise.all([
        tripService.fetchActiveTrip(),
        tripService.fetchSharedTrips(),
      ]);
      if (getCurrentUserId() !== userId) return;
      set({ shared });
      // Ignore the answer about our own trip if it changed while waiting.
      if (get().busy || get().trip?.tripId !== before) return;
      const trip = active && !ended.has(active.tripId) ? active : null;
      set({ trip, ...(before && !trip ? { notice: 'Your trip has ended.' } : {}) });
      await saveTrip(trip);
    } catch {
      // Still offline. Repeated on reconnect.
    }
  },

  openSheet: () => {
    set({ sheetOpen: true, error: null, viewers: null });
    tripService
      .fetchTripViewers()
      .then((viewers) => set({ viewers }))
      .catch((error: unknown) => set({ error: getApiErrorMessage(error) }));
  },

  closeSheet: () => set({ sheetOpen: false, error: null }),

  start: async () => {
    if (get().busy) return false;
    set({ busy: true, error: null, notice: null });
    try {
      if (!isOnline()) throw new Error("You're offline, so sharing has not started.");
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        throw new Error('Location permission is needed to share your trip. Sharing has not started.');
      }
      const fix = await getFreshFix(30_000, 15_000, true);
      if (!fix) {
        throw new Error('Could not get your location. Check that GPS is on. Sharing has not started.');
      }
      // A trip that ended offline must be closed before a new one can start.
      if ((await unsentEnds()).size > 0) await outbox.flushEnds();
      const trip = await tripService.startTrip(fix);
      await saveTrip(trip);
      set({ trip, busy: false, sheetOpen: false, endPending: false });
      return true;
    } catch (error) {
      set({ busy: false, error: getApiErrorMessage(error) });
      void get().reconcile();
      return false;
    }
  },

  extend: async () => {
    const { trip } = get();
    if (!trip || get().busy) return;
    set({ busy: true, error: null });
    try {
      const extended = await tripService.extendTrip(trip.tripId);
      set({ trip: extended, busy: false });
      await saveTrip(extended);
    } catch (error) {
      set({ busy: false, error: getApiErrorMessage(error) });
    }
  },

  end: async () => {
    const { trip } = get();
    const userId = getCurrentUserId();
    if (!trip || !userId) return;
    set({ busy: true, error: null });
    const end = { kind: 'trip' as const, id: trip.tripId, endedAt: new Date(serverNow()).toISOString() };
    try {
      let sent = false;
      if (isOnline()) {
        try {
          await tripService.endTrip(trip.tripId);
          sent = true;
        } catch (error) {
          sent = errorKind(error) === 'gone';
        }
      }
      // Sharing always stops on this phone, even if the server could not be told yet.
      if (!sent) await outbox.queueEnd(userId, end);
      set({ trip: null, busy: false, endPending: !sent });
      await saveTrip(null);
    } catch (error) {
      set({ busy: false, error: getApiErrorMessage(error) });
    }
  },

  applyUpdate: (trip) => {
    if (trip.ownerId === getCurrentUserId()) {
      if (get().trip?.tripId !== trip.tripId || get().busy) return;
      const extended = get().trip?.expiresAt !== trip.expiresAt;
      set({ trip });
      if (extended) void saveTrip(trip);
      return;
    }
    set((state) => {
      const known = state.shared.some((item) => item.ownerId === trip.ownerId);
      return {
        shared: known
          ? state.shared.map((item) => (item.ownerId === trip.ownerId ? trip : item))
          : [...state.shared, trip],
      };
    });
  },

  applyEnded: (tripId, reason) => {
    if (get().trip?.tripId === tripId && !get().busy) {
      set({ trip: null, notice: reason === 'expired' ? TIME_LIMIT_NOTICE : 'Your trip has ended.' });
      void saveTrip(null);
    }
    set((state) => ({ shared: state.shared.filter((trip) => trip.tripId !== tripId) }));
  },

  clearNotice: () => set({ notice: null }),

  reset: () => {
    listenersAttached = false;
    set({
      trip: null,
      shared: [],
      viewers: null,
      sheetOpen: false,
      busy: false,
      error: null,
      notice: null,
      endPending: false,
    });
  },
}));
