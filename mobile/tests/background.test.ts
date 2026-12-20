import { beforeEach, describe, expect, it, vi } from 'vitest';

type Task = (body: { data: unknown; error: null }) => Promise<void>;
const native = vi.hoisted(() => ({
  app: { currentState: 'active', listeners: [] as ((state: string) => void)[] },
  task: null as Task | null,
  running: false,
  servicesOn: true,
  refuse: false,
}));
const server = vi.hoisted(() => ({ post: vi.fn(), delete: vi.fn() }));
const outbox = vi.hoisted(() => ({
  pending: vi.fn(),
  addPoint: vi.fn(),
  flush: vi.fn(),
}));
const watch = vi.hoisted(() => vi.fn());
const onZoneFix = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return native.app.currentState;
    },
    addEventListener: (_event: string, listener: (state: string) => void) => {
      native.app.listeners.push(listener);
      return { remove: () => undefined };
    },
  },
}));
vi.mock('expo-task-manager', () => ({
  defineTask: (_name: string, task: Task) => {
    native.task = task;
  },
}));
vi.mock('expo-location', () => ({
  Accuracy: { High: 4, Balanced: 3 },
  getForegroundPermissionsAsync: async () => ({ granted: true }),
  hasServicesEnabledAsync: async () => native.servicesOn,
  hasStartedLocationUpdatesAsync: async () => native.running,
  startLocationUpdatesAsync: async () => {
    if (native.refuse) throw new Error('not allowed');
    native.running = true;
  },
  stopLocationUpdatesAsync: async () => {
    native.running = false;
  },
  watchPositionAsync: watch,
  getCurrentPositionAsync: () => new Promise(() => undefined),
}));
vi.mock('../src/services/api', () => ({ api: server }));
vi.mock('../src/services/outbox', () => ({ outbox }));
vi.mock('../src/services/currentUser', () => ({ getCurrentUserId: () => 'u1' }));
vi.mock('../src/services/socket', () => ({
  connectSocket: () => null,
  disconnectSocket: vi.fn(),
  joinEmergencyRoom: vi.fn(),
  leaveEmergencyRoom: vi.fn(),
}));
vi.mock('../src/services/emergency', () => ({
  fetchActiveEmergency: vi.fn(async () => null),
  fetchSharedActiveEmergencies: vi.fn(async () => []),
}));
vi.mock('../src/services/trips', () => ({
  fetchActiveTrip: vi.fn(async () => null),
  fetchSharedTrips: vi.fn(async () => []),
}));
vi.mock('../src/storage/localStore', () => ({
  localStore: { get: vi.fn(async () => null), set: vi.fn(), remove: vi.fn() },
}));
vi.mock('../src/store/authStore', () => ({ useAuthStore: { getState: () => ({}) } }));
vi.mock('../src/store/pushStore', () => ({
  usePushStore: { getState: () => ({ status: 'on', register: vi.fn() }) },
}));
vi.mock('../src/store/networkStore', () => ({
  // Frozen at "offline", as it would be if the signal dropped just before locking the phone.
  isOnline: () => false,
  canTryNetwork: () => native.app.currentState !== 'active',
  useNetworkStore: { subscribe: () => () => undefined },
}));
vi.mock('../src/store/zoneStore', () => ({
  useZoneStore: {
    getState: () => ({ load: async () => undefined, setAvailable: vi.fn(), onFix: onZoneFix }),
  },
}));

import { startSharing } from '../src/services/sharing';
import { useEmergencyStore } from '../src/store/emergencyStore';
import { useFeedStore } from '../src/store/feedStore';
import type { EmergencySession } from '../src/types';

const session = {
  _id: 's1',
  status: 'active',
  startedAt: '2026-12-20T12:00:00.000Z',
  lastLatitude: null,
  lastLongitude: null,
  lastLocationAt: null,
} as EmergencySession;
const at = (latitude: number, timestamp: number) => ({
  coords: { latitude, longitude: 77, accuracy: 5, speed: 0 },
  timestamp,
});
const setApp = (state: string) => {
  native.app.currentState = state;
  for (const listener of native.app.listeners) listener(state);
};
const locate = (...locations: object[]) => native.task!({ data: { locations }, error: null });

let stop: () => void = () => undefined;

beforeEach(async () => {
  stop();
  // Let the previous watcher stop, or it would simply be kept.
  await new Promise((resolve) => setTimeout(resolve, 20));
  vi.clearAllMocks();
  native.app.listeners = [];
  native.app.currentState = 'active';
  native.running = false;
  native.servicesOn = true;
  native.refuse = false;
  watch.mockResolvedValue({ remove: vi.fn() });
  server.post.mockResolvedValue({ data: { emergencyActive: true } });
  outbox.pending.mockResolvedValue({ ends: [], points: 0 });
  useEmergencyStore.getState().reset();
  stop = startSharing();
  await vi.waitFor(() => expect(watch).toHaveBeenCalled());
});

const beginSos = () => useEmergencyStore.setState({ session, tracking: true });

describe('sharing with the phone locked', () => {
  it('uploads locations and stays in contact without timers or a socket', async () => {
    beginSos();
    await vi.waitFor(() => expect(native.running).toBe(true));
    setApp('background');
    expect(native.running).toBe(true);

    await locate(at(12, 1_000), at(12.001, 11_000));
    expect(outbox.addPoint).toHaveBeenCalledTimes(2);
    const [first, second] = outbox.addPoint.mock.calls.map(([point]) => Date.parse(point.recordedAt));
    expect(second! - first!).toBeGreaterThanOrEqual(9_900);
    expect(outbox.flush).toHaveBeenCalled();
    expect(server.post).toHaveBeenCalledWith(
      '/presence',
      expect.objectContaining({ emergencyId: 's1', fix: expect.objectContaining({ longitude: 77 }) }),
    );
    expect(onZoneFix).not.toHaveBeenCalled();
  });

  it('stops sharing as soon as the SOS ends', async () => {
    beginSos();
    await vi.waitFor(() => expect(native.running).toBe(true));
    setApp('background');
    useEmergencyStore.getState().applyResolved('s1');
    await vi.waitFor(() => expect(native.running).toBe(false));
  });

  it('says so and still shares on screen if the phone refuses background sharing', async () => {
    native.refuse = true;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const before = watch.mock.calls.length;
    beginSos();
    await vi.waitFor(() => expect(watch.mock.calls.length).toBeGreaterThan(before));
    expect(useFeedStore.getState().backgroundReady).toBe(false);
  });

  it('reports a problem when location is switched off', async () => {
    native.servicesOn = false;
    beginSos();
    await vi.waitFor(() => expect(useEmergencyStore.getState().trackingError).toContain('GPS'));
    expect(native.running).toBe(false);
  });
});
