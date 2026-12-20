import { beforeEach, describe, expect, it, vi } from 'vitest';

const never = () => new Promise<never>(() => undefined);

const location = vi.hoisted(() => ({
  Accuracy: { High: 4, Balanced: 3 },
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  getLastKnownPositionAsync: vi.fn(),
  watchPositionAsync: vi.fn(),
}));
const server = vi.hoisted(() => ({
  createEmergency: vi.fn(),
  fetchActiveEmergency: vi.fn(),
  fetchSharedActiveEmergencies: vi.fn(),
  fetchLocationHistory: vi.fn(),
  resolveEmergency: vi.fn(),
}));
const outbox = vi.hoisted(() => ({
  pending: vi.fn(),
  addPoint: vi.fn(),
  flush: vi.fn(),
  flushEnds: vi.fn(),
  queueEnd: vi.fn(),
}));

vi.mock('expo-location', () => location);
vi.mock('expo-task-manager', () => ({ defineTask: vi.fn() }));
vi.mock('../src/services/emergency', () => server);
vi.mock('../src/services/outbox', () => ({ outbox }));
vi.mock('../src/services/socket', () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn(),
  joinEmergencyRoom: vi.fn(),
  leaveEmergencyRoom: vi.fn(),
}));
vi.mock('../src/services/currentUser', () => ({ getCurrentUserId: () => 'u1' }));
vi.mock('../src/storage/localStore', () => ({
  localStore: { get: vi.fn(), set: vi.fn(), remove: vi.fn() },
}));
vi.mock('../src/store/networkStore', () => ({ isOnline: () => true, canTryNetwork: () => true }));

import { forgetLocation } from '../src/services/locationFeed';
import { useEmergencyStore } from '../src/store/emergencyStore';

const position = { coords: { latitude: 27.7, longitude: 85.3, accuracy: 8, speed: 0 } };
const session = {
  _id: 's1',
  status: 'active',
  startedAt: '2026-12-20T12:00:00.000Z',
  lastLatitude: null,
  lastLongitude: null,
  lastLocationAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  forgetLocation();
  useEmergencyStore.getState().reset();
  server.createEmergency.mockResolvedValue(session);
  server.fetchLocationHistory.mockResolvedValue([]);
  outbox.pending.mockResolvedValue({ ends: [], points: 0 });
  location.getForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
  location.getLastKnownPositionAsync.mockResolvedValue(null);
  location.getCurrentPositionAsync.mockImplementation(never);
});

const start = () => useEmergencyStore.getState().startSOS();

describe('starting an SOS', () => {
  it('alerts contacts even if GPS never answers', async () => {
    location.getLastKnownPositionAsync.mockImplementation(never);
    await start();
    expect(server.createEmergency).toHaveBeenCalledWith(null);
    expect(useEmergencyStore.getState().session?._id).toBe('s1');
  });

  it('alerts contacts while the permission question is still open', async () => {
    location.getForegroundPermissionsAsync.mockResolvedValue({ granted: false });
    location.requestForegroundPermissionsAsync.mockImplementation(never);
    location.getLastKnownPositionAsync.mockRejectedValue(new Error('denied'));
    await start();
    expect(server.createEmergency).toHaveBeenCalledWith(null);
  });

  it('sends a recent position with the alert when the phone has one', async () => {
    location.getLastKnownPositionAsync.mockResolvedValue(position);
    await start();
    expect(server.createEmergency).toHaveBeenCalledWith({
      latitude: 27.7,
      longitude: 85.3,
      accuracy: 8,
    });
  });

  it('adds the GPS position to the running SOS when it arrives later', async () => {
    let answer: (value: typeof position) => void = () => undefined;
    location.getCurrentPositionAsync.mockImplementation(
      () => new Promise((resolve) => { answer = resolve; }),
    );
    await start();
    await vi.waitFor(() => expect(location.getCurrentPositionAsync).toHaveBeenCalled());
    expect(outbox.addPoint).not.toHaveBeenCalled();
    answer(position);
    await vi.waitFor(() =>
      expect(outbox.addPoint).toHaveBeenCalledWith(
        expect.objectContaining({ sessionId: 's1', latitude: 27.7, longitude: 85.3 }),
      ),
    );
  });

  it('does not add a late GPS position after the SOS has ended', async () => {
    let answer: (value: typeof position) => void = () => undefined;
    location.getCurrentPositionAsync.mockImplementation(
      () => new Promise((resolve) => { answer = resolve; }),
    );
    await start();
    await vi.waitFor(() => expect(location.getCurrentPositionAsync).toHaveBeenCalled());
    useEmergencyStore.getState().applyResolved('s1');
    answer(position);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(outbox.addPoint).not.toHaveBeenCalled();
  });
});
