import * as Network from 'expo-network';
import { Vibration } from 'react-native';
import { create } from 'zustand';
import type { NetState } from '../lib/connection';
import { cellKey, cellOf, distanceMeters, parseCellKey, type Coordinates } from '../lib/grid';
import { closeSpell, extendSpell, isUsable, type Spell } from '../lib/recorder';
import { findWarning, groupCells, REPEAT_AFTER_MS, type Zone, type ZoneLevel } from '../lib/warning';
import { getCurrentUserId } from '../services/currentUser';
import { getFreshFix, type Fix } from '../services/locationFeed';
import { fetchZones, uploadZoneReports, type ZoneData, type ZoneReport } from '../services/zones';
import { localStore } from '../storage/localStore';
import { errorKind } from '../utils/errors';
import { useNetworkStore } from './networkStore';

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_MS = 7 * DAY_MS;
const REFRESH_DISTANCE_M = 10_000;
const PERSONAL_DAYS = 30;
const UPLOAD_EVERY_MS = 10 * 60 * 1000;
const MAX_REPORTS = 200;
/** Detecting a lost connection can take this long, so a spell is assumed to start earlier. */
const DETECTION_LAG_MS = 30_000;
const WARNED_RADIUS_M = 5_000;
const MIN_MOVE_M = 15;
const MAX_MARK_ACCURACY_M = 100;

interface ZoneCache extends ZoneData {
  center: Coordinates;
  fetchedAt: number;
}

interface SavedReport extends ZoneReport {
  sent: boolean;
}

interface ZoneState {
  /** False when location permission is off, which turns warnings off too. */
  available: boolean;
  contributing: boolean;
  attribution: string | null;
  warning: ZoneLevel | null;
  /** Squares this person marked as having no network. They stay until removed. */
  marked: string[];
  /** The square the phone was last in. */
  here: string | null;
  marking: boolean;
  markError: string | null;
  load: () => Promise<void>;
  setAvailable: (available: boolean) => void;
  setContributing: (contributing: boolean) => Promise<void>;
  /** Resolves to true when this position caused a new warning. */
  onFix: (fix: Fix) => Promise<boolean>;
  onNetworkChange: (state: NetState) => Promise<void>;
  dismissWarning: () => void;
  markHere: () => Promise<void>;
  unmark: (key: string) => Promise<void>;
  clearMarks: () => Promise<void>;
  reset: () => void;
}

// Working data that no screen shows.
let cache: ZoneCache | null = null;
let personal: Record<string, string[]> = {};
let reports: SavedReport[] = [];
let warned: Record<string, number> = {};
let spell: Spell | null = null;
let zones: Zone[] = [];
let anchor: Coordinates | null = null;
let lastUpload = 0;
let fetching = false;

function clearWorkingData(): void {
  cache = null;
  personal = {};
  reports = [];
  warned = {};
  spell = null;
  zones = [];
  anchor = null;
  lastUpload = 0;
}

// Kept after logout, so that a privacy choice is not silently undone.
const contributeKey = (userId: string) => `contribute:${userId}`;

async function read<T>(name: string, fallback: T): Promise<T> {
  const userId = getCurrentUserId();
  if (!userId) return fallback;
  try {
    const saved = await localStore.get(`${userId}:zones:${name}`);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function write(name: string, value: unknown): Promise<void> {
  const userId = getCurrentUserId();
  if (!userId) return;
  await localStore.set(`${userId}:zones:${name}`, JSON.stringify(value)).catch(() => undefined);
}

function localDay(time = Date.now()): string {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function rebuildZones(): void {
  const oldest = localDay(Date.now() - PERSONAL_DAYS * DAY_MS);
  const lostHereBefore = Object.entries(personal)
    .filter(([, days]) => days.filter((day) => day >= oldest).length >= 2)
    .map(([key]) => key);
  const fresh = cache && Date.now() - cache.fetchedAt < CACHE_MS ? cache : null;
  const toKeys = (cells: [number, number][] = []) => cells.map(([y, x]) => cellKey({ y, x }));
  const confirmed = [...new Set([...toKeys(fresh?.confirmed), ...lostHereBefore, ...useZoneStore.getState().marked])];
  zones = [
    ...groupCells(confirmed, 'confirmed'),
    ...groupCells(toKeys(fresh?.possible), 'possible'),
  ];
}

async function refreshZones(position: Coordinates): Promise<void> {
  const usable =
    cache &&
    Date.now() - cache.fetchedAt < CACHE_MS &&
    distanceMeters(cache.center, position) < REFRESH_DISTANCE_M;
  if (usable || fetching || useNetworkStore.getState().state !== 'online') return;
  fetching = true;
  const userId = getCurrentUserId();
  try {
    // Rounded to about 1 km: the server does not need the exact position.
    const center = {
      latitude: Math.round(position.latitude * 100) / 100,
      longitude: Math.round(position.longitude * 100) / 100,
    };
    const data = await fetchZones(center.latitude, center.longitude);
    if (getCurrentUserId() !== userId) return;
    cache = { ...data, center, fetchedAt: Date.now() };
    rebuildZones();
    useZoneStore.setState({ attribution: data.attribution });
    await write('cache', cache);
  } catch {
    // Tried again with a later position.
  } finally {
    fetching = false;
  }
}

function addReport(key: string, online: boolean): boolean {
  const { y, x } = parseCellKey(key);
  const day = localDay();
  const known = reports.some(
    (item) => item.y === y && item.x === x && item.day === day && item.online === online,
  );
  if (!known) reports.push({ y, x, day, online, sent: false });
  return !known;
}

async function uploadReports(): Promise<void> {
  const userId = getCurrentUserId();
  const unsent = reports.filter((item) => !item.sent).slice(0, MAX_REPORTS);
  if (!userId || unsent.length === 0) return;
  lastUpload = Date.now();
  try {
    await uploadZoneReports(unsent.map(({ y, x, day, online }) => ({ y, x, day, online })));
  } catch (error) {
    if (errorKind(error) !== 'gone') return;
  }
  if (getCurrentUserId() !== userId) return;
  for (const item of unsent) item.sent = true;
  // Sent reports are only kept for the day, to avoid sending them twice.
  const today = localDay();
  reports = reports.filter((item) => !item.sent || item.day === today);
  await write('reports', reports);
}

async function recordConnection(fix: Fix): Promise<void> {
  const { state: net, onMobileData } = useNetworkStore.getState();
  const reading = { cell: cellKey(cellOf(fix)), accuracy: fix.accuracy, net, onMobileData };
  if (net === 'online') {
    if (!useZoneStore.getState().contributing) return;
    if (!isUsable({ ...reading, airplaneMode: false }) || !addReport(reading.cell, true)) return;
    await write('reports', reports);
    if (Date.now() - lastUpload > UPLOAD_EVERY_MS) await uploadReports();
    return;
  }
  const airplaneMode = await Network.isAirplaneModeEnabledAsync().catch(() => false);
  // The connection may have come back while waiting for that answer.
  if (useNetworkStore.getState().state === 'online') return;
  spell = extendSpell(spell, { ...reading, airplaneMode }, Date.now() - DETECTION_LAG_MS);
  await write('spell', spell);
}

async function finishSpell(): Promise<void> {
  if (!spell) return;
  const cells = closeSpell(spell, Date.now(), useNetworkStore.getState().serverUptimeMs);
  spell = null;
  const today = localDay();
  const oldest = localDay(Date.now() - PERSONAL_DAYS * DAY_MS);
  for (const key of cells) {
    const days = (personal[key] ?? []).filter((day) => day >= oldest && day !== today);
    personal[key] = [...days, today];
    if (useZoneStore.getState().contributing) addReport(key, false);
  }
  rebuildZones();
  await Promise.all([
    write('spell', null),
    write('personal', personal),
    write('reports', reports),
  ]);
}

export const useZoneStore = create<ZoneState>((set, get) => ({
  available: true,
  contributing: true,
  attribution: null,
  warning: null,
  marked: [],
  here: null,
  marking: false,
  markError: null,

  load: async () => {
    const userId = getCurrentUserId();
    if (!userId) return;
    const [savedCache, savedPersonal, savedReports, savedWarned, savedSpell, marked, choice] =
      await Promise.all([
        read<ZoneCache | null>('cache', null),
        read<Record<string, string[]>>('personal', {}),
        read<SavedReport[]>('reports', []),
        read<Record<string, number>>('warned', {}),
        read<Spell | null>('spell', null),
        read<string[]>('marked', []),
        localStore.get(contributeKey(userId)).catch(() => null),
      ]);
    if (getCurrentUserId() !== userId) return;
    cache = savedCache;
    personal = savedPersonal;
    reports = savedReports;
    warned = savedWarned;
    spell = savedSpell;
    set({ marked });
    rebuildZones();
    set({ contributing: choice !== 'no', attribution: cache?.attribution ?? null });
  },

  setAvailable: (available) => {
    if (get().available !== available) set({ available });
  },

  setContributing: async (contributing) => {
    const userId = getCurrentUserId();
    if (!userId) return;
    set({ contributing });
    if (!contributing) {
      reports = [];
      await write('reports', reports);
    }
    await localStore.set(contributeKey(userId), contributing ? 'yes' : 'no').catch(() => undefined);
  },

  onFix: async (fix) => {
    const here = cellKey(cellOf(fix));
    if (get().here !== here) set({ here });
    await recordConnection(fix);
    void refreshZones(fix);

    const previous = anchor;
    if (!anchor || distanceMeters(anchor, fix) >= MIN_MOVE_M) {
      anchor = { latitude: fix.latitude, longitude: fix.longitude };
    }
    if (useNetworkStore.getState().state !== 'online') return false;
    const now = Date.now();
    const zone = findWarning({ position: fix, previous, speed: fix.speed, zones, warned, now });
    if (!zone) return false;

    warned = Object.fromEntries(
      Object.entries(warned).filter(([, time]) => now - time < REPEAT_AFTER_MS),
    );
    for (const cell of zone.cells) {
      const corner = { latitude: cell.y / 200, longitude: cell.x / 200 };
      if (distanceMeters(fix, corner) < WARNED_RADIUS_M) warned[cellKey(cell)] = now;
    }
    set({ warning: zone.level });
    Vibration.vibrate([0, 400, 200, 400]);
    await write('warned', warned);
    return true;
  },

  onNetworkChange: async (state) => {
    if (state !== 'online') {
      // Someone standing still gets no new position, so ask for one.
      const fix = await getFreshFix(60_000);
      if (fix) await recordConnection(fix);
      return;
    }
    await finishSpell();
    await uploadReports();
  },

  dismissWarning: () => set({ warning: null }),

  markHere: async () => {
    const userId = getCurrentUserId();
    if (!userId || get().marking) return;
    set({ marking: true, markError: null });
    const fix = await getFreshFix(15_000, 10_000, true);
    if (getCurrentUserId() !== userId) return;
    if (!fix || (fix.accuracy ?? Infinity) > MAX_MARK_ACCURACY_M) {
      set({
        marking: false,
        markError: fix
          ? 'Your location is not exact enough yet. Move near a window or outside and try again.'
          : 'Could not get your location. Check that GPS is on and try again.',
      });
      return;
    }
    const key = cellKey(cellOf(fix));
    const marked = [...new Set([...get().marked, key])];
    set({ marked, here: key, marking: false });
    // A warning given here earlier must not silence the next one.
    delete warned[key];
    if (get().contributing) addReport(key, false);
    rebuildZones();
    await Promise.all([
      write('marked', marked),
      write('warned', warned),
      write('reports', reports),
    ]);
  },

  unmark: async (key) => {
    const marked = get().marked.filter((item) => item !== key);
    set({ marked, markError: null });
    // A report that was already sent cannot be taken back: the server does not know whose it is.
    const { y, x } = parseCellKey(key);
    reports = reports.filter((item) => item.sent || item.online || item.y !== y || item.x !== x);
    rebuildZones();
    await Promise.all([write('marked', marked), write('reports', reports)]);
  },

  clearMarks: async () => {
    for (const key of get().marked) await get().unmark(key);
  },

  reset: () => {
    clearWorkingData();
    set({
      contributing: true,
      attribution: null,
      warning: null,
      marked: [],
      here: null,
      marking: false,
      markError: null,
    });
  },
}));
