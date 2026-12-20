/** Map squares of 0.005 degrees (about 550 m). The backend uses the same formula. */
const CELLS_PER_DEGREE = 200;
const METERS_PER_DEGREE = 111_320;

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Cell {
  y: number;
  x: number;
}

function cellIndex(degrees: number): number {
  return Math.floor(degrees * CELLS_PER_DEGREE + 1e-7);
}

export function cellOf({ latitude, longitude }: Coordinates): Cell {
  return { y: cellIndex(latitude), x: cellIndex(longitude) };
}

export function cellKey({ y, x }: Cell): string {
  return `${y}:${x}`;
}

export function parseCellKey(key: string): Cell {
  const [y, x] = key.split(':').map(Number);
  return { y: y ?? 0, x: x ?? 0 };
}

/** East and north offsets in meters. Accurate enough for the short distances used here. */
function offset(from: Coordinates, to: Coordinates): { east: number; north: number } {
  const scale = Math.cos((from.latitude * Math.PI) / 180);
  return {
    east: (to.longitude - from.longitude) * METERS_PER_DEGREE * scale,
    north: (to.latitude - from.latitude) * METERS_PER_DEGREE,
  };
}

export function distanceMeters(from: Coordinates, to: Coordinates): number {
  const { east, north } = offset(from, to);
  return Math.hypot(east, north);
}

/** Compass direction in degrees, 0 to 360. */
export function bearingDegrees(from: Coordinates, to: Coordinates): number {
  const { east, north } = offset(from, to);
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

export function nearestPointInCell(from: Coordinates, { y, x }: Cell): Coordinates {
  const clamp = (value: number, index: number) =>
    Math.min((index + 1) / CELLS_PER_DEGREE, Math.max(index / CELLS_PER_DEGREE, value));
  return { latitude: clamp(from.latitude, y), longitude: clamp(from.longitude, x) };
}
