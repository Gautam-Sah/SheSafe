import { create } from 'zustand';
import * as authService from '../services/auth';
import type { RegisterPayload, UpdateProfilePayload } from '../services/auth';
import { setAuthToken, setUnauthorizedHandler } from '../services/api';
import type { User } from '../types';
import { tokenStorage } from '../utils/tokenStorage';
import { useContactsStore } from './contactsStore';
import { useEmergencyStore } from './emergencyStore';
import { useFakeCallStore } from './fakeCallStore';

const TOKEN_KEY = 'shesafe.auth.token';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  token: string | null;
  user: User | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearSession: () => Promise<void>;
}

async function persistToken(token: string | null): Promise<void> {
  if (token) {
    await tokenStorage.setItem(TOKEN_KEY, token);
  } else {
    await tokenStorage.removeItem(TOKEN_KEY);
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
        set({ status: 'unauthenticated', token: null, user: null });
        return;
      }
      setAuthToken(token);
      const user = await authService.fetchMe();
      set({ status: 'authenticated', token, user });
    } catch {
      setAuthToken(null);
      await persistToken(null).catch(() => undefined);
      set({ status: 'unauthenticated', token: null, user: null });
    }
  },

  login: async (email, password) => {
    const { token, user } = await authService.login({ email, password });
    setAuthToken(token);
    await persistToken(token);
    set({ status: 'authenticated', token, user });
  },

  register: async (payload) => {
    const { token, user } = await authService.register(payload);
    setAuthToken(token);
    await persistToken(token);
    set({ status: 'authenticated', token, user });
  },

  logout: async () => {
    try {
      await authService.logout();
    } catch {
      // The local session is cleared even if the server is unreachable.
    }
    await get().clearSession();
  },

  updateProfile: async (payload) => {
    const user = await authService.updateProfile(payload);
    set({ user });
  },

  deleteAccount: async () => {
    await authService.deleteAccount();
    await get().clearSession();
  },

  clearSession: async () => {
    setAuthToken(null);
    await persistToken(null).catch(() => undefined);
    useContactsStore.getState().reset();
    useFakeCallStore.getState().reset();
    useEmergencyStore.getState().reset();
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
