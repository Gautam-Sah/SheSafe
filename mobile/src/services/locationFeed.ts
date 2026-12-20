import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { serverNow } from '../lib/clock';
import { useFeedStore } from '../store/feedStore';

export interface Fix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed: number | null;
  recordedAt: string;
  /** Phone time when it arrived, used only to judge its age. */
  receivedAt: number;
}

/** "sharing" is used during an SOS or trip. "watch" is lighter, for dead-zone warnings. */
export type FeedMode = 'off' | 'watch' | 'sharing';

const SHARING_TASK = 'shesafe-sharing';

type FixListener = (fix: Fix) => void | Promise<void>;
const listeners = new Set<FixListener>();
let subscription: Location.LocationSubscription | null = null;
let mode: FeedMode = 'off';
let wanted: FeedMode = 'off';
let changing: Promise<void> | null = null;
let latest: Fix | null = null;

function publish(position: Location.LocationObject, ageMs = 0): Fix {
  const { latitude, longitude, accuracy, speed } = position.coords;
  latest = {
    latitude,
    longitude,
    accuracy: accuracy ?? null,
    speed: speed !== null && speed >= 0 ? speed : null,
    recordedAt: new Date(serverNow() - ageMs).toISOString(),
    receivedAt: Date.now() - ageMs,
  };
  return latest;
}

async function deliver(fix: Fix): Promise<void> {
  await Promise.allSettled([...listeners].map(async (listener) => listener(fix)));
}

// Android keeps this going with the screen off. It must be defined as soon as the app loads.
TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(
  SHARING_TASK,
  async ({ data, error }) => {
    const locations = data?.locations ?? [];
    const newest = locations.at(-1);
    if (error || !newest) return;
    // Waiting for the uploads keeps the phone awake until they are done.
    const fixes = locations.map((item) => publish(item, newest.timestamp - item.timestamp));
    for (const fix of fixes) await deliver(fix);
  },
);

// Unknown at first: the task may be left over from before the app was restarted.
let taskMayRun = true;

async function stopTask(): Promise<void> {
  if (!taskMayRun) return;
  const started = await Location.hasStartedLocationUpdatesAsync(SHARING_TASK).catch(() => false);
  if (started) await Location.stopLocationUpdatesAsync(SHARING_TASK);
  taskMayRun = false;
}

/** Shares with an ongoing notification, so Android allows it while the phone is locked. */
async function startTask(): Promise<boolean> {
  try {
    taskMayRun = true;
    await Location.startLocationUpdatesAsync(SHARING_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 5_000,
      // Report even when standing still: each report also tells contacts this phone is reachable.
      distanceInterval: 0,
      foregroundService: {
        notificationTitle: 'Sharing your location',
        notificationBody: 'Your trusted contacts can see where you are. Open SheSafe to stop.',
        notificationColor: '#E4002B',
        killServiceOnDestroy: true,
      },
    });
    return true;
  } catch (error) {
    console.warn('Background sharing could not start:', error);
    await stopTask().catch(() => undefined);
    return false;
  }
}

/** The result, or null if it fails or takes too long. */
async function withinTime<T>(request: Promise<T>, timeoutMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  const result = await Promise.race([request.catch(() => null), timeout]);
  clearTimeout(timer);
  return result;
}

export function addFixListener(listener: FixListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function applyMode(): Promise<void> {
  while (mode !== wanted) {
    const target = wanted;
    subscription?.remove();
    subscription = null;
    mode = 'off';
    await stopTask();
    if (target === 'off') continue;
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) throw new Error('Location permission is off');
    if (target === 'sharing') {
      // Android starts the task without any error when location is off, and then sends nothing.
      if (!(await Location.hasServicesEnabledAsync())) throw new Error('Location is off');
      const backgroundReady = await startTask();
      useFeedStore.setState({ backgroundReady });
      if (backgroundReady) {
        mode = target;
        continue;
      }
    }
    subscription = await Location.watchPositionAsync(
      target === 'sharing'
        ? {
            accuracy: Location.Accuracy.High,
            timeInterval: 10_000,
            distanceInterval: 10,
            mayShowUserSettingsDialog: false,
          }
        : {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 15_000,
            distanceInterval: 50,
            mayShowUserSettingsDialog: false,
          },
      (position) => {
        void deliver(publish(position));
      },
    );
    mode = target;
  }
}

/** Switches the single shared GPS watcher. Rejects if tracking could not start. */
export async function setFeedMode(next: FeedMode): Promise<void> {
  wanted = next;
  // Wait for a change in progress; it also picks up the mode just requested.
  if (!changing) {
    changing = applyMode()
      .catch((error) => {
        wanted = 'off';
        throw error;
      })
      .finally(() => {
        changing = null;
      });
  }
  return changing;
}

/**
 * The latest position, asking GPS again if it is too old. Null if GPS does not answer in time.
 * Only pass mayPrompt after a tap: automatic calls repeat, and Android's "turn on location"
 * dialog would keep covering the SOS button.
 */
export async function getFreshFix(
  maxAgeMs = 30_000,
  timeoutMs = 10_000,
  mayPrompt = false,
): Promise<Fix | null> {
  if (latest && Date.now() - latest.receivedAt <= maxAgeMs) return latest;
  const request = Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
    mayShowUserSettingsDialog: mayPrompt,
  });
  return withinTime(request.then(publish), timeoutMs);
}

/**
 * A position the phone already has, for the first SOS alert. Never waits for GPS or asks for
 * permission: null means the alert must go out without a location.
 */
export async function getKnownPosition(
  maxAgeMs = 30_000,
  timeoutMs = 1_000,
): Promise<{ latitude: number; longitude: number; accuracy?: number } | null> {
  let known: { latitude: number; longitude: number; accuracy: number | null } | null = null;
  if (latest && Date.now() - latest.receivedAt <= maxAgeMs) {
    known = latest;
  } else {
    const request = Location.getLastKnownPositionAsync({ maxAge: maxAgeMs });
    known = (await withinTime(request, timeoutMs))?.coords ?? null;
  }
  if (!known) return null;
  const { latitude, longitude, accuracy } = known;
  return { latitude, longitude, accuracy: accuracy ?? undefined };
}

export function forgetLocation(): void {
  latest = null;
}
