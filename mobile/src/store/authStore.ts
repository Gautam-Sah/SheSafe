import { create } from 'zustand';
import { endsKey } from '../lib/outbox';
import * as authService from '../services/auth';
import type { RegisterPayload, UpdateProfilePayload } from '../services/auth';
import { setAuthToken, setUnauthorizedHandler } from '../services/api';
import { setCurrentUserId } from '../services/currentUser';
import { forgetLocation } from '../services/locationFeed';
import { outbox } from '../services/outbox';
import { localStore } from '../storage/localStore';
import type { User } from '../types';
import { errorKind } from '../utils/errors';
import { tokenStorage } from '../utils/tokenStorage';
import { useContactsStore } from './contactsStore';
import { useEmergencyStore } from './emergencyStore';
import { useFakeCallStore } from './fakeCallStore';
import { isOnline } from './networkStore';
import { usePushStore } from './pushStore';
import { useTripStore } from './tripStore';
import { useZoneStore } from './zoneStore';

const TOKEN_KEY = 'shesafe.auth.token';
const PROFILE_KEY = 'profile';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  token: string | null;
  user: User | null;
  hydrate: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Locations or "ended" notices that logging out now would lose. */
  hasUnsentData: () => Promise<boolean>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** Data waiting to be sent is kept unless the person chose to leave the account. */
  clearSession: (options?: { discardUnsent?: boolean }) => Promise<void>;
}

async function persistToken(token: string | null): Promise<void> {
  if (token) {
    await tokenStorage.setItem(TOKEN_KEY, token);
  } else {
    await tokenStorage.removeItem(TOKEN_KEY);
  }
}

async function cacheProfile(user: User | null): Promise<void> {
  try {
    if (user) await localStore.set(PROFILE_KEY, JSON.stringify(user));
    else await localStore.remove(PROFILE_KEY);
  } catch {
    // Without the cache, only opening the app offline is affected.
  }
}

async function cachedProfile(): Promise<User | null> {
  try {
    const saved = await localStore.get(PROFILE_KEY);
    return saved ? (JSON.parse(saved) as User) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'loading',
  token: null,
  user: null,

  hydrate: async () => {
    try {
      const token = await tokenStorage.getItem(TOKEN_KEY);
      if (!token) {
        // Finishes a logout that happened without internet.
        void usePushStore.getState().forget();
        set({ status: 'unauthenticated', token: null, user: null });
        return;
      }
      setAuthToken(token);
      const cached = await cachedProfile();
      if (cached) {
        // Open straight away, with or without internet. A rejected login is handled below.
        setCurrentUserId(cached._id);
        set({ status: 'authenticated', token, user: cached });
        void get().refreshUser();
        return;
      }
      const user = await authService.fetchMe();
      setCurrentUserId(user._id);
      await cacheProfile(user);
      set({ status: 'authenticated', token, user });
    } catch (error) {
      setAuthToken(null);
      // Only a rejected login is deleted. After a connection problem it still works next time.
      if (errorKind(error) === 'auth') await persistToken(null).catch(() => undefined);
      set({ status: 'unauthenticated', token: null, user: null });
    }
  },

  refreshUser: async () => {
    const userId = get().user?._id;
    try {
      const user = await authService.fetchMe();
      if (get().user?._id !== userId || user._id !== userId) return;
      set({ user });
      await cacheProfile(user);
    } catch {
      // A 401 signs the person out through the handler below; anything else can wait.
    }
  },

  hasUnsentData: async () => {
    const userId = get().user?._id;
    if (!userId) return false;
    // A trip running without internet cannot be ended for contacts until later.
    if (useTripStore.getState().trip && !isOnline()) return true;
    const { points, ends } = await outbox.pending(userId);
    return points > 0 || ends.length > 0;
  },

  login: async (email, password) => {
    const { token, user } = await authService.login({ email, password });
    setAuthToken(token);
    setCurrentUserId(user._id);
    await persistToken(token);
    await cacheProfile(user);
    set({ status: 'authenticated', token, user });
  },

  register: async (payload) => {
    const { token, user } = await authService.register(payload);
    setAuthToken(token);
    setCurrentUserId(user._id);
    await persistToken(token);
    await cacheProfile(user);
    set({ status: 'authenticated', token, user });
  },

  logout: async () => {
    await useTripStore.getState().end();
    try {
      await authService.logout();
    } catch {
      // The local session is cleared even if the server is unreachable.
    }
    await get().clearSession({ discardUnsent: true });
  },

  updateProfile: async (payload) => {
    const user = await authService.updateProfile(payload);
    set({ user });
    await cacheProfile(user);
  },

  deleteAccount: async () => {
    const userId = get().user?._id;
    await authService.deleteAccount();
    if (userId) await localStore.remove(endsKey(userId)).catch(() => undefined);
    await get().clearSession({ discardUnsent: true });
  },

  clearSession: async ({ discardUnsent = false } = {}) => {
    const userId = get().user?._id;
    setAuthToken(null);
    setCurrentUserId(null);
    forgetLocation();
    await persistToken(null).catch(() => undefined);
    await cacheProfile(null);
    if (discardUnsent && userId) await localStore.clearUser(userId).catch(() => undefined);
    void usePushStore.getState().forget();
    useContactsStore.getState().reset();
    useFakeCallStore.getState().reset();
    useEmergencyStore.getState().reset();
    useTripStore.getState().reset();
    useZoneStore.getState().reset();
    set({ status: 'unauthenticated', token: null, user: null });
  },
}));

// A 401 from any protected request logs the user out locally.
setUnauthorizedHandler(() => {
  const state = useAuthStore.getState();
  if (state.status === 'authenticated') {
    void state.clearSession();
  }
});
