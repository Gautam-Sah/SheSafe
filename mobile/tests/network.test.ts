import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ type: 'WIFI', changed: () => undefined as void }));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: vi.fn() },
}));
vi.mock('expo-network', () => ({
  NetworkStateType: { NONE: 'NONE', CELLULAR: 'CELLULAR' },
  getNetworkStateAsync: async () => ({
    type: phone.type,
    isConnected: phone.type !== 'NONE',
    isInternetReachable: phone.type !== 'NONE',
  }),
  addNetworkStateListener: (listener: () => void) => {
    phone.changed = listener;
  },
}));
vi.mock('../src/services/api', () => ({
  API_URL: 'http://test',
  TUNNEL_HEADERS: { 'ngrok-skip-browser-warning': '1' },
}));
vi.mock('../src/storage/localStore', () => ({
  localStore: { get: async () => null, set: async () => undefined },
}));

const request = vi.fn();
const healthy = async () => new Response(JSON.stringify({ status: 'ok', uptimeSeconds: 1 }));
/** Like a lost connection: no answer until the request is cancelled. */
const silent = (_url: string, { signal }: { signal: AbortSignal }) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
  });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('fetch', request);
  request.mockReset().mockImplementation(healthy);
  phone.type = 'WIFI';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function start() {
  const store = await import('../src/store/networkStore');
  await store.startNetworkMonitor();
  await vi.advanceTimersByTimeAsync(100);
  return () => store.useNetworkStore.getState().state;
}
function switchTo(type: string) {
  phone.type = type;
  request.mockImplementation(type === 'NONE' ? silent : healthy);
  phone.changed();
}

it('asks ngrok for the real answer instead of its warning page', async () => {
  await start();
  expect(request).toHaveBeenCalledWith(
    'http://test/health',
    expect.objectContaining({ headers: { 'ngrok-skip-browser-warning': '1' } }),
  );
});

it('is offline within 2 seconds of losing both mobile data and Wi-Fi', async () => {
  const state = await start();
  switchTo('NONE');
  await vi.advanceTimersByTimeAsync(2_000);
  expect(state()).toBe('offline');
});

it('is just as quick when a check was already waiting for the server', async () => {
  const state = await start();
  request.mockImplementation(silent);
  await vi.advanceTimersByTimeAsync(20_000);
  switchTo('NONE');
  await vi.advanceTimersByTimeAsync(2_000);
  expect(state()).toBe('offline');
});

it('stays online when switching from Wi-Fi to mobile data', async () => {
  const state = await start();
  switchTo('NONE');
  await vi.advanceTimersByTimeAsync(700);
  switchTo('CELLULAR');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(state()).toBe('online');
});

it('recovers after the network returns', async () => {
  const state = await start();
  switchTo('NONE');
  await vi.advanceTimersByTimeAsync(2_000);
  switchTo('CELLULAR');
  await vi.advanceTimersByTimeAsync(6_000);
  expect(state()).toBe('online');
});
