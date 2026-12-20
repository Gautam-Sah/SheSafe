import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { useAuthStore } from '../store/authStore';
import { useEmergencyStore } from '../store/emergencyStore';
import { isOnline, useNetworkStore } from '../store/networkStore';
import { usePushStore } from '../store/pushStore';
import { useTripStore } from '../store/tripStore';
import { useZoneStore } from '../store/zoneStore';
import { addFixListener, getFreshFix, setFeedMode, type FeedMode } from './locationFeed';
import { postHeartbeat, type HeartbeatReply } from './presence';
import { connectSocket } from './socket';

const HEARTBEAT_MS = 5_000;
const RETRY_MS = 15_000;
/** Android pauses timers and the socket when SheSafe is not on screen. */
const inBackground = () => AppState.currentState !== 'active';

function activeEmergencyId(): string | undefined {
  const { session } = useEmergencyStore.getState();
  return session?.status === 'active' ? session._id : undefined;
}

function applyReply(reply: HeartbeatReply): void {
  if (reply.emergencyActive === false) void useEmergencyStore.getState().reconcile();
  if (reply.tripActive === false) void useTripStore.getState().reconcile();
}

/** Tells the server this phone is still here, so that standing still does not look like silence. */
async function sendHeartbeat(): Promise<void> {
  if (!activeEmergencyId() && !useTripStore.getState().trip) return;
  const overHttp = inBackground();
  const socket = overHttp ? null : connectSocket();
  // Never queue a heartbeat: sent later, it would claim contact that did not happen.
  if (!overHttp && !socket?.connected) return;
  // Do not hold up the message for GPS. A late position goes out with the next one.
  const fix = await getFreshFix(30_000, 2_000);
  const emergencyId = activeEmergencyId();
  const tripId = useTripStore.getState().trip?.tripId;
  if (!emergencyId && !tripId) return;
  const payload = {
    emergencyId,
    tripId,
    fix: fix && {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy: fix.accuracy,
      recordedAt: fix.recordedAt,
    },
  };
  if (!socket) {
    await postHeartbeat(payload).then(applyReply, () => undefined);
    return;
  }
  if (!socket.connected) return;
  socket
    .timeout(10_000)
    .emit(
      'presence:heartbeat',
      payload,
      (error: Error | null, reply?: HeartbeatReply) => {
        if (!error && reply) applyReply(reply);
      },
    );
}

let lastBackgroundBeat = 0;

/** With timers paused, each new location takes over the job of the heartbeat timer. */
async function backgroundHeartbeat(): Promise<void> {
  const now = Date.now();
  // Locations do not arrive exactly on time, so leave some room.
  if (now - lastBackgroundBeat < HEARTBEAT_MS - 1_000) return;
  lastBackgroundBeat = now;
  await sendHeartbeat();
}

let appliedMode: FeedMode = 'off';

function wantedMode(): FeedMode {
  const sosTracking = Boolean(activeEmergencyId()) && useEmergencyStore.getState().tracking;
  if (sosTracking || useTripStore.getState().trip) return 'sharing';
  return AppState.currentState === 'active' ? 'watch' : 'off';
}

async function updateFeed(): Promise<void> {
  const mode = wantedMode();
  if (mode === appliedMode) return;
  // Android only lets sharing start from the screen. Returning to the app tries this again.
  if (mode === 'sharing' && inBackground()) return;
  appliedMode = mode;
  try {
    await setFeedMode(mode);
    if (mode !== 'off') useZoneStore.getState().setAvailable(true);
    if (mode === 'sharing') void sendHeartbeat();
  } catch {
    appliedMode = 'off';
    const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
    useZoneStore.getState().setAvailable(permission?.granted ?? false);
    if (activeEmergencyId() && useEmergencyStore.getState().tracking) {
      useEmergencyStore.getState().trackingFailed();
    }
  }
}

/** Asks for location permission from the Home screen, then starts watching for dead zones. */
export async function enableWarnings(): Promise<boolean> {
  const permission = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (permission?.granted) await updateFeed();
  return permission?.granted ?? false;
}

/** Runs everything that depends on location or connection while someone is signed in. */
export function startSharing(): () => void {
  appliedMode = 'off';
  void useEmergencyStore.getState().bootstrap();
  void useTripStore.getState().bootstrap();
  void usePushStore.getState().register();
  const loaded = useZoneStore.getState().load();

  const stopFixes = addFixListener(async (fix) => {
    const recorded = useEmergencyStore.getState().recordFix(fix);
    if (inBackground()) {
      // Dead zones are left out: the connection is not checked and a warning would go unseen.
      await Promise.all([recorded, backgroundHeartbeat()]);
      return;
    }
    void loaded
      .then(() => useZoneStore.getState().onFix(fix))
      .then((warnedNow) => {
        // With an SOS or trip running, contacts get the latest position before the signal goes.
        if (warnedNow) void sendHeartbeat();
      });
  });
  const stopEmergency = useEmergencyStore.subscribe(() => void updateFeed());
  const stopTrip = useTripStore.subscribe(() => void updateFeed());
  const stopNetwork = useNetworkStore.subscribe((next, previous) => {
    if (next.state === previous.state) return;
    void loaded.then(() => useZoneStore.getState().onNetworkChange(next.state));
    if (next.state !== 'online') return;
    void useEmergencyStore.getState().reconcile();
    void useTripStore.getState().reconcile();
    void useAuthStore.getState().refreshUser();
    if (usePushStore.getState().status === 'failed') void usePushStore.getState().register();
  });
  const appState = AppState.addEventListener('change', (state) => {
    void updateFeed();
    if (state !== 'active') return;
    void sendHeartbeat();
    // Notifications may have just been allowed in Android settings.
    if (usePushStore.getState().status === 'blocked') void usePushStore.getState().register();
  });
  const heartbeat = setInterval(() => void sendHeartbeat(), HEARTBEAT_MS);
  const timer = setInterval(() => {
    void updateFeed();
    // A request can fail while the connection itself looks fine, so do not wait for a change.
    if (!isOnline()) return;
    const { endPending, startUnconfirmed } = useEmergencyStore.getState();
    if (endPending || startUnconfirmed) void useEmergencyStore.getState().reconcile();
    if (useTripStore.getState().endPending) void useTripStore.getState().reconcile();
  }, RETRY_MS);
  void updateFeed();

  return () => {
    clearInterval(heartbeat);
    clearInterval(timer);
    appState.remove();
    stopFixes();
    stopEmergency();
    stopTrip();
    stopNetwork();
    appliedMode = 'off';
    void setFeedMode('off').catch(() => undefined);
  };
}
