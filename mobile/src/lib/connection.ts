/** Same as the server. */
const LOST_AFTER_MS = 20_000;

export type NetState = 'online' | 'offline' | 'unreachable';

/** "unreachable" means the phone claims to have internet but SheSafe did not answer. */
export function classifyNetwork(phoneHasInternet: boolean, serverAnswered: boolean): NetState {
  if (serverAnswered) return 'online';
  return phoneHasInternet ? 'unreachable' : 'offline';
}

export const HOLD_MS = 5_000;
/** With no mobile data or Wi-Fi the phone is certainly offline. Only allow for switching between them. */
export const NO_NETWORK_HOLD_MS = 1_000;

export interface Debounced {
  state: NetState;
  candidate: NetState | null;
  since: number;
}

/** A change only counts after it has held for the given time. */
export function debounceNetwork(
  current: Debounced,
  reading: NetState,
  now: number,
  holdMs = HOLD_MS,
): Debounced {
  if (reading === current.state) return { state: current.state, candidate: null, since: now };
  if (current.candidate !== reading) return { state: current.state, candidate: reading, since: now };
  if (now - current.since >= holdMs) return { state: reading, candidate: null, since: now };
  return current;
}

export interface LastSeen {
  lastSeenAt: string | null;
  lastLocationAt: string | null;
}

export interface PresenceText {
  state: 'live' | 'lost' | 'viewer-offline';
  title: string;
  detail: string;
}

export function formatClock(value: string, now: number): string {
  const date = new Date(value);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date(now).toDateString()) return time;
  return `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

export function formatAgo(value: string, now: number): string {
  const minutes = Math.floor(Math.max(0, now - Date.parse(value)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 === 0 ? `${hours} h ago` : `${hours} h ${minutes % 60} min ago`;
}

/** What a contact is told about how fresh the location is. Never guesses why contact was lost. */
export function describePresence(seen: LastSeen, now: number, viewerOnline: boolean): PresenceText {
  const { lastSeenAt, lastLocationAt } = seen;
  let detail = 'No location has been received yet.';
  if (lastLocationAt) {
    const locationIsOlder =
      lastSeenAt !== null && Date.parse(lastSeenAt) - Date.parse(lastLocationAt) > 60_000;
    detail = locationIsOlder
      ? `Location from ${formatClock(lastLocationAt, now)}. Last contact ${formatClock(lastSeenAt, now)}.`
      : `Last seen ${formatClock(lastLocationAt, now)} (${formatAgo(lastLocationAt, now)})`;
  } else if (lastSeenAt) {
    detail = `Last contact ${formatClock(lastSeenAt, now)}. No location was received.`;
  }

  if (!viewerOnline) {
    return { state: 'viewer-offline', title: "You're offline. This may be out of date.", detail };
  }
  if (lastSeenAt && now - Date.parse(lastSeenAt) < LOST_AFTER_MS) {
    return { state: 'live', title: 'Connected', detail };
  }
  return { state: 'lost', title: 'Connection lost', detail };
}
