import type { NetState } from './connection';
import { distanceMeters, type Coordinates } from './grid';

/**
 * A locked phone reports every 5 seconds even when standing still. Keeping every point would
 * push the route out of the history, so save at most every 10 seconds or so, and only movement or a 30 second gap.
 */
export function isWorthSaving(
  last: (Coordinates & { at: number }) | null,
  next: Coordinates & { at: number },
): boolean {
  if (!last) return true;
  const gap = next.at - last.at;
  return gap >= 30_000 || (gap >= 8_000 && distanceMeters(last, next) >= 10);
}

export const MAX_SPELL_CELLS = 20;
const MAX_ACCURACY_M = 100;
const MIN_SPELL_MS = 5_000;

/** A continuous stretch without a connection, and the squares it crossed. */
export interface Spell {
  startedAt: number;
  cells: string[];
  /** True if the phone claimed to have internet at some point, so the server may be to blame. */
  uncertain: boolean;
}

export interface Reading {
  cell: string;
  accuracy: number | null;
  net: NetState;
  /** Connection type when last online. While offline the phone cannot report one. */
  onMobileData: boolean;
  airplaneMode: boolean;
}

export function isUsable(reading: Reading): boolean {
  return (
    reading.onMobileData &&
    !reading.airplaneMode &&
    reading.accuracy !== null &&
    reading.accuracy <= MAX_ACCURACY_M
  );
}

export function extendSpell(spell: Spell | null, reading: Reading, now: number): Spell | null {
  if (reading.net === 'online') return spell;
  const base = spell ?? { startedAt: now, cells: [], uncertain: false };
  const uncertain = base.uncertain || reading.net === 'unreachable';
  const isNew = isUsable(reading) && !base.cells.includes(reading.cell);
  return { ...base, uncertain, cells: isNew ? [...base.cells, reading.cell] : base.cells };
}

/** Squares to report once the connection is back, or none if the spell is not good evidence. */
export function closeSpell(spell: Spell, now: number, serverUptimeMs: number): string[] {
  // Moving between Wi-Fi and mobile data also drops the connection for a moment.
  if (now - spell.startedAt < MIN_SPELL_MS) return [];
  // Very long spells usually mean mobile data is switched off or used up.
  if (spell.cells.length > MAX_SPELL_CELLS) return [];
  if (spell.uncertain && serverUptimeMs < now - spell.startedAt) return [];
  return spell.cells;
}
