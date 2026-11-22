import { create } from 'zustand';
import type { RingtoneId } from '../constants/ringtones';

export type FakeCallStatus = 'idle' | 'scheduled' | 'incoming' | 'active';
export type FakeCallOutcome = 'declined' | 'ended' | null;

export interface FakeCallConfig {
  callerName: string;
  photoUri: string | null;
  delaySeconds: number;
  ringtoneId: RingtoneId;
}

export const DELAY_OPTIONS = [
  { seconds: 5, label: '5 sec' },
  { seconds: 15, label: '15 sec' },
  { seconds: 30, label: '30 sec' },
  { seconds: 60, label: '1 min' },
  { seconds: 300, label: '5 min' },
];

export const DEFAULT_FAKE_CALL_CONFIG: FakeCallConfig = {
  callerName: 'Mom',
  photoUri: null,
  delaySeconds: 15,
  ringtoneId: 'classic',
};

interface FakeCallState {
  config: FakeCallConfig;
  status: FakeCallStatus;
  scheduledAt: number | null;
  callStartedAt: number | null;
  lastOutcome: FakeCallOutcome;
  setConfig: (patch: Partial<FakeCallConfig>) => void;
  schedule: () => void;
  startIncoming: () => void;
  cancelSchedule: () => void;
  acceptCall: () => void;
  declineCall: () => void;
  endCall: () => void;
  dismissOutcome: () => void;
  reset: () => void;
}

let pendingTimer: ReturnType<typeof setTimeout> | null = null;

function clearPendingTimer() {
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
}

export const useFakeCallStore = create<FakeCallState>((set, get) => ({
  config: DEFAULT_FAKE_CALL_CONFIG,
  status: 'idle',
  scheduledAt: null,
  callStartedAt: null,
  lastOutcome: null,

  setConfig: (patch) => {
    set((state) => ({ config: { ...state.config, ...patch } }));
  },

  schedule: () => {
    clearPendingTimer();
    const { config } = get();
    const delayMs = Math.max(1, config.delaySeconds) * 1000;
    pendingTimer = setTimeout(() => {
      pendingTimer = null;
      set({ status: 'incoming', scheduledAt: null });
    }, delayMs);
    set({
      status: 'scheduled',
      scheduledAt: Date.now() + delayMs,
      lastOutcome: null,
    });
  },

  startIncoming: () => {
    clearPendingTimer();
    set({ status: 'incoming', scheduledAt: null, lastOutcome: null });
  },

  cancelSchedule: () => {
    clearPendingTimer();
    set({ status: 'idle', scheduledAt: null });
  },

  acceptCall: () => {
    clearPendingTimer();
    set({ status: 'active', callStartedAt: Date.now(), scheduledAt: null });
  },

  declineCall: () => {
    clearPendingTimer();
    set({ status: 'idle', callStartedAt: null, lastOutcome: 'declined' });
  },

  endCall: () => {
    clearPendingTimer();
    set({ status: 'idle', callStartedAt: null, lastOutcome: 'ended' });
  },

  dismissOutcome: () => set({ lastOutcome: null }),

  reset: () => {
    clearPendingTimer();
    set({
      config: DEFAULT_FAKE_CALL_CONFIG,
      status: 'idle',
      scheduledAt: null,
      callStartedAt: null,
      lastOutcome: null,
    });
  },
}));
