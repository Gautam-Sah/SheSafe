import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ userId: 'u1' as string | null, saved: new Map<string, string>() }));
const server = vi.hoisted(() => ({ post: vi.fn(), delete: vi.fn() }));
const permission = vi.hoisted(() => ({ get: vi.fn(), ask: vi.fn() }));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
const expoGo = vi.hoisted(() => ({ running: false }));
vi.mock('expo', () => ({ isRunningInExpoGo: () => expoGo.running }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { eas: { projectId: 'p' } } } } }));
vi.mock('expo-notifications', () => ({
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getPermissionsAsync: permission.get,
  requestPermissionsAsync: permission.ask,
  getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[a]' }),
  AndroidImportance: { MAX: 7 },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  PermissionStatus: { UNDETERMINED: 'undetermined' },
}));
vi.mock('../src/services/api', () => ({ api: server }));
vi.mock('../src/services/currentUser', () => ({ getCurrentUserId: () => state.userId }));
vi.mock('../src/storage/localStore', () => ({
  localStore: {
    get: async (key: string) => state.saved.get(key) ?? null,
    set: async (key: string, value: string) => void state.saved.set(key, value),
    remove: async (key: string) => void state.saved.delete(key),
  },
}));

import { usePushStore } from '../src/store/pushStore';

const register = (ask?: boolean) => usePushStore.getState().register(ask);

beforeEach(() => {
  vi.clearAllMocks();
  expoGo.running = false;
  state.userId = 'u1';
  state.saved.clear();
  server.post.mockResolvedValue({});
  server.delete.mockResolvedValue({});
  permission.get.mockResolvedValue({ granted: true, status: 'granted', canAskAgain: true });
});

describe('SOS alerts on this phone', () => {
  it('registers the phone, and removes it on logout', async () => {
    await register();
    expect(usePushStore.getState().status).toBe('on');
    await usePushStore.getState().forget();
    expect(server.delete).toHaveBeenCalledWith('/push/token', {
      data: { token: 'ExponentPushToken[a]' },
    });
    expect(state.saved.size).toBe(0);
  });

  it('does not try in Expo Go, which cannot receive them', async () => {
    expoGo.running = true;
    await register();
    expect(usePushStore.getState().status).toBe('expoGo');
    expect(permission.get).not.toHaveBeenCalled();
    expect(server.post).not.toHaveBeenCalled();
  });

  it('asks for permission once, then only after a tap', async () => {
    permission.get.mockResolvedValue({ granted: false, status: 'denied', canAskAgain: true });
    permission.ask.mockResolvedValue({ granted: false });
    await register();
    expect(permission.ask).not.toHaveBeenCalled();
    expect(usePushStore.getState().status).toBe('blocked');
    await register(true);
    expect(permission.ask).toHaveBeenCalledOnce();
  });

  it('removes a phone later if it logged out without internet', async () => {
    await register();
    server.delete.mockRejectedValueOnce(new Error('offline'));
    await usePushStore.getState().forget();
    expect(state.saved.size).toBe(1);
    await usePushStore.getState().forget();
    expect(server.delete).toHaveBeenCalledTimes(2);
    expect(state.saved.size).toBe(0);
  });

  it('keeps alerts on when someone signs in again after logging out offline', async () => {
    await register();
    server.delete.mockRejectedValueOnce(new Error('offline'));
    await usePushStore.getState().forget();
    await register();
    expect(state.saved.has('pushTokenRemoval')).toBe(false);
    expect(usePushStore.getState().status).toBe('on');
  });
});
