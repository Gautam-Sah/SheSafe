import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { api } from '../services/api';
import { getCurrentUserId } from '../services/currentUser';
import { localStore } from '../storage/localStore';

const CHANNEL = 'sos';
const TOKEN_KEY = 'pushToken';
const REMOVAL_KEY = 'pushTokenRemoval';
const supported = Platform.OS === 'android';

interface PushState {
  /** Whether an SOS can reach this phone while SheSafe is closed. */
  status: 'unknown' | 'on' | 'blocked' | 'failed' | 'expoGo';
  busy: boolean;
  /** Asks for permission the first time, or whenever `ask` is set after a tap. */
  register: (ask?: boolean) => Promise<void>;
  forget: () => Promise<void>;
}

if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// One at a time, so that a logout cannot undo the sign-in that follows it.
let last: Promise<void> = Promise.resolve();
function inOrder(work: () => Promise<void>): Promise<void> {
  last = last.then(work).catch(() => undefined);
  return last;
}

/** Tells the server to stop alerting this phone. Kept for later if there is no internet. */
async function sendRemoval(): Promise<void> {
  const token = await localStore.get(REMOVAL_KEY);
  if (!token) return;
  await api.delete('/push/token', { data: { token } });
  await localStore.remove(REMOVAL_KEY);
}

async function getToken(): Promise<string> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

export const usePushStore = create<PushState>((set) => ({
  status: 'unknown',
  busy: false,

  register: (ask = false) =>
    inOrder(async () => {
      if (!supported || !getCurrentUserId()) return;
      if (isRunningInExpoGo()) {
        // Expo Go cannot receive push notifications, so trying again would never help.
        set({ status: 'expoGo' });
        return;
      }
      set({ busy: true });
      try {
        // Android only shows the permission question once a channel exists.
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: 'SOS alerts',
          description: 'When someone who trusts you needs help',
          importance: Notifications.AndroidImportance.MAX,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          // No sound here: Expo would look for a sound file, and Android already plays its own.
          vibrationPattern: [0, 500, 250, 500, 250, 500],
        });
        let permission = await Notifications.getPermissionsAsync();
        const firstTime = permission.status === Notifications.PermissionStatus.UNDETERMINED;
        if (!permission.granted && permission.canAskAgain && (ask || firstTime)) {
          permission = await Notifications.requestPermissionsAsync();
        }
        if (!permission.granted) {
          set({ status: 'blocked' });
          return;
        }
        const token = await getToken();
        const userId = getCurrentUserId();
        if (!userId) return;
        await localStore.set(TOKEN_KEY, token);
        await api.post('/push/token', { token });
        // Registering moved the phone to this account, so an older removal must not undo it.
        if ((await localStore.get(REMOVAL_KEY)) === token) await localStore.remove(REMOVAL_KEY);
        set({ status: 'on' });
      } catch (error) {
        console.warn('SOS alerts could not be set up:', error);
        set({ status: 'failed' });
      } finally {
        set({ busy: false });
      }
    }),

  forget: () =>
    inOrder(async () => {
      set({ status: 'unknown' });
      if (!supported) return;
      const token = await localStore.get(TOKEN_KEY);
      if (token) {
        await localStore.set(REMOVAL_KEY, token);
        await localStore.remove(TOKEN_KEY);
      }
      await sendRemoval();
    }),
}));
