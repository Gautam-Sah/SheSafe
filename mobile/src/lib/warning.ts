import {
  bearingDegrees,
  cellKey,
  cellOf,
  distanceMeters,
  nearestPointInCell,
  parseCellKey,
  type Cell,
  type Coordinates,
} from './grid';

const MIN_DISTANCE_M = 500;
const MAX_DISTANCE_M = 3_000;
const WARN_SECONDS = 60;
const MIN_MOVE_M = 15;
const MAX_ANGLE = 60;
export const REPEAT_AFTER_MS = 2 * 60 * 60 * 1000;

export type ZoneLevel = 'confirmed' | 'possible';

export interface Zone {
  level: ZoneLevel;
  cells: Cell[];
}

/** Joins touching squares, including corners, into zones. */
export function groupCells(keys: string[], level: ZoneLevel): Zone[] {
  const remaining = new Set(keys);
  const zones: Zone[] = [];
  for (const key of keys) {
    if (!remaining.delete(key)) continue;
    const cells: Cell[] = [];
    const queue = [parseCellKey(key)];
    while (queue.length > 0) {
      const cell = queue.pop()!;
      cells.push(cell);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const neighbour = { y: cell.y + dy, x: cell.x + dx };
          if (remaining.delete(cellKey(neighbour))) queue.push(neighbour);
        }
      }
    }
    zones.push({ level, cells });
  }
  return zones;
}

export interface WarningInput {
  position: Coordinates;
  previous: Coordinates | null;
  /** Meters per second, when the phone knows it. */
  speed: number | null;
  zones: Zone[];
  /** When each square was last part of a warning. */
  warned: Record<string, number>;
  now: number;
}

/** The zone to warn about, or null. Confirmed zones win over possible ones. */
export function findWarning(input: WarningInput): Zone | null {
  const { position, previous, zones, warned, now } = input;
  if (!previous || distanceMeters(previous, position) < MIN_MOVE_M) return null;
  const heading = bearingDegrees(previous, position);
  const reach = Math.min(
    MAX_DISTANCE_M,
    Math.max(MIN_DISTANCE_M, (input.speed ?? 0) * WARN_SECONDS),
  );
  const here = cellKey(cellOf(position));

  let best: { zone: Zone; distance: number } | null = null;
  for (const zone of zones) {
    let distance = Infinity;
    let target: Coordinates = position;
    for (const cell of zone.cells) {
      const point = nearestPointInCell(position, cell);
      const meters = distanceMeters(position, point);
      if (meters < distance) {
        distance = meters;
        target = point;
      }
    }
    if (distance > reach) continue;
    if (zone.cells.some((cell) => cellKey(cell) === here)) continue;
    const turn = Math.abs(((bearingDegrees(position, target) - heading + 540) % 360) - 180);
    if (distance > 0 && turn > MAX_ANGLE) continue;
    if (zone.cells.some((cell) => now - (warned[cellKey(cell)] ?? -Infinity) < REPEAT_AFTER_MS)) {
      continue;
    }
    const better =
      !best ||
      (zone.level === 'confirmed' && best.zone.level === 'possible') ||
      (zone.level === best.zone.level && distance < best.distance);
    if (better) best = { zone, distance };
  }
  return best?.zone ?? null;
}
