import * as Network from 'expo-network';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { getClockOffset, setClockOffset } from '../lib/clock';
import {
  classifyNetwork,
  debounceNetwork,
  HOLD_MS,
  NO_NETWORK_HOLD_MS,
  type Debounced,
  type NetState,
} from '../lib/connection';
import { API_URL, TUNNEL_HEADERS } from '../services/api';
import { localStore } from '../storage/localStore';

const ONLINE_CHECK_MS = 20_000;
const OFFLINE_CHECK_MS = 8_000;
const PING_TIMEOUT_MS = 5_000;
const CLOCK_KEY = 'clockOffset';

interface NetworkStoreState {
  state: NetState;
  /** Whether the last working connection was mobile data rather than Wi-Fi. */
  onMobileData: boolean;
  serverUptimeMs: number;
}

export const useNetworkStore = create<NetworkStoreState>(() => ({
  state: 'online',
  onMobileData: false,
  serverUptimeMs: 0,
}));

export function isOnline(): boolean {
  return useNetworkStore.getState().state === 'online';
}

/** In the background the connection is not checked, so the only way to know is to try. */
export function canTryNetwork(): boolean {
  return isOnline() || AppState.currentState !== 'active';
}

let waitingPing: AbortController | null = null;

/** Returns the server uptime in milliseconds, or null if SheSafe did not answer. */
async function ping(): Promise<number | null> {
  const controller = new AbortController();
  waitingPing = controller;
  const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  const sentAt = Date.now();
  try {
    const response = await fetch(`${API_URL}/health`, {
      headers: TUNNEL_HEADERS,
      signal: controller.signal,
    });
    const body = (await response.json()) as {
      status?: string;
      timestamp?: string;
      uptimeSeconds?: number;
    };
    if (body.status !== 'ok') return null;
    const receivedAt = Date.now();
    const offset = Date.parse(body.timestamp ?? '') - (sentAt + receivedAt) / 2;
    if (Number.isFinite(offset)) {
      if (Math.abs(offset - getClockOffset()) > 5_000) {
        void localStore.set(CLOCK_KEY, String(offset)).catch(() => undefined);
      }
      setClockOffset(offset);
    }
    return (body.uptimeSeconds ?? 0) * 1000;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    waitingPing = null;
  }
}

let debounced: Debounced = { state: 'online', candidate: null, since: 0 };
let timer: ReturnType<typeof setTimeout> | null = null;
let checking = false;
let checkAgain = false;
let holdMs = HOLD_MS;
let started = false;

function schedule(delay: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void checkNetwork(), delay);
}

export async function checkNetwork(): Promise<void> {
  // In the background Android may block requests, which would look like lost internet.
  if (AppState.currentState !== 'active') return;
  if (checking) {
    checkAgain = true;
    return;
  }
  checking = true;
  try {
    const phone = await Network.getNetworkStateAsync().catch(() => null);
    // Neither mobile data nor Wi-Fi: no need to wait for the server to not answer.
    const noNetwork = phone?.type === Network.NetworkStateType.NONE;
    const uptime = noNetwork ? null : await ping();
    // The network changed while waiting, so this answer is out of date.
    if (checkAgain) return;
    holdMs = noNetwork ? NO_NETWORK_HOLD_MS : HOLD_MS;
    if (AppState.currentState !== 'active') return;
    const hasInternet = phone?.isConnected === true && phone.isInternetReachable !== false;
    debounced = debounceNetwork(
      debounced,
      classifyNetwork(hasInternet, uptime !== null),
      Date.now(),
      holdMs,
    );
    useNetworkStore.setState({
      state: debounced.state,
      ...(uptime !== null
        ? {
            serverUptimeMs: uptime,
            onMobileData: phone?.type === Network.NetworkStateType.CELLULAR,
          }
        : {}),
    });
  } finally {
    checking = false;
    const steady = debounced.state === 'online' ? ONLINE_CHECK_MS : OFFLINE_CHECK_MS;
    if (checkAgain) schedule(200);
    else schedule(debounced.candidate ? holdMs + 100 : steady);
    checkAgain = false;
  }
}

export async function startNetworkMonitor(): Promise<void> {
  if (started) return;
  started = true;
  Network.addNetworkStateListener(() => {
    if (checking) {
      checkAgain = true;
      waitingPing?.abort();
    } else {
      schedule(200);
    }
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void checkNetwork();
  });
  const saved = Number(await localStore.get(CLOCK_KEY).catch(() => null));
  if (saved && getClockOffset() === 0) setClockOffset(saved);
  void checkNetwork();
}
