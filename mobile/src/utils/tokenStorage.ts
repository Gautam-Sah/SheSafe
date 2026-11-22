import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Storage for the auth token.
 *
 * Native builds use expo-secure-store (encrypted keychain/keystore). The web
 * build has no secure-store implementation, so it falls back to localStorage.
 * localStorage is not encrypted: the web build is intended for development only.
 */
export const tokenStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    }
    return SecureStore.getItemAsync(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Storage can be unavailable in private browsing; the session stays in memory.
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore unavailable storage.
      }
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};
