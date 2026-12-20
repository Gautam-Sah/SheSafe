import { beforeEach, expect, it, vi } from 'vitest';
import type { Fix } from '../src/services/locationFeed';

const env = vi.hoisted(() => ({ fix: null as unknown, saved: new Map<string, string>() }));
const vibrate = vi.hoisted(() => vi.fn());
const upload = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({ Vibration: { vibrate } }));
vi.mock('expo-network', () => ({ isAirplaneModeEnabledAsync: async () => false }));
vi.mock('../src/services/currentUser', () => ({ getCurrentUserId: () => 'u1' }));
vi.mock('../src/services/locationFeed', () => ({ getFreshFix: async () => env.fix }));
vi.mock('../src/services/zones', () => ({
  fetchZones: async () => ({ confirmed: [], possible: [], attribution: null }),
  uploadZoneReports: upload,
}));
vi.mock('../src/utils/errors', () => ({ errorKind: () => 'network' }));
vi.mock('../src/store/networkStore', () => ({
  useNetworkStore: { getState: () => ({ state: 'online', onMobileData: false, serverUptimeMs: 0 }) },
}));
vi.mock('../src/storage/localStore', () => ({
  localStore: {
    get: async (key: string) => env.saved.get(key) ?? null,
    set: async (key: string, value: string) => void env.saved.set(key, value),
    remove: async (key: string) => void env.saved.delete(key),
  },
}));

import { useZoneStore } from '../src/store/zoneStore';

const store = useZoneStore.getState;
// The marked square covers latitude 13.000 to 13.005.
const at = (latitude: number, accuracy = 10): Fix => ({
  latitude,
  longitude: 77.0025,
  accuracy,
  speed: 1,
  recordedAt: '2026-12-20T12:00:00.000Z',
  receivedAt: Date.now(),
});
const walk = async (...latitudes: number[]) => {
  const warnings = [];
  for (const latitude of latitudes) warnings.push(await store().onFix(at(latitude)));
  return warnings;
};

beforeEach(async () => {
  vi.clearAllMocks();
  env.saved.clear();
  store().reset();
  await store().load();
  env.fix = at(13.002);
});

it('warns when coming back to a marked place, but not while there or leaving', async () => {
  await store().markHere();
  expect(store().marked).toEqual(['2600:15400']);
  expect(await walk(13.002, 13.003, 12.999, 12.996, 12.992)).not.toContain(true);
  expect(await walk(12.994, 12.997)).toContain(true);
  expect(store().warning).toBe('confirmed');
  expect(vibrate).toHaveBeenCalledOnce();
});

it('still knows the place after the app restarts', async () => {
  await store().markHere();
  store().reset();
  expect(store().marked).toEqual([]);
  await store().load();
  expect(await walk(12.992, 12.997)).toContain(true);
});

it('stops warning after the mark is removed, and does not report it', async () => {
  await store().markHere();
  await store().unmark('2600:15400');
  expect(await walk(12.992, 12.997)).not.toContain(true);
  await store().onNetworkChange('online');
  expect(upload).not.toHaveBeenCalled();
});

it('reports the place only if the person helps with the map', async () => {
  await store().setContributing(false);
  await store().markHere();
  await store().onNetworkChange('online');
  expect(upload).not.toHaveBeenCalled();
  await store().setContributing(true);
  await store().markHere();
  await store().onNetworkChange('online');
  expect(upload).toHaveBeenCalledWith([expect.objectContaining({ y: 2600, x: 15400, online: false })]);
});

it('explains when the location is missing or too rough', async () => {
  env.fix = null;
  await store().markHere();
  expect(store().markError).toContain('GPS');
  env.fix = at(13.002, 400);
  await store().markHere();
  expect(store().markError).toContain('not exact enough');
  expect(store().marked).toEqual([]);
  expect(store().marking).toBe(false);
});
