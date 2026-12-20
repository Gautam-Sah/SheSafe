/** Map squares of 0.005 degrees (about 550 m). The mobile app uses the same formula. */
export const CELLS_PER_DEGREE = 200;
export const TILE_SIZE = 100;
export const BLOCK_SIZE = 10;
export const METERS_PER_DEGREE = 111_320;

export function cellIndex(degrees: number): number {
  // The small offset keeps values like 12.97 in the intended square despite rounding.
  return Math.floor(degrees * CELLS_PER_DEGREE + 1e-7);
}

/** Inclusive square ranges covering a circle. */
export function cellRange(latitude: number, longitude: number, meters: number) {
  const dLat = meters / METERS_PER_DEGREE;
  const dLng = dLat / Math.max(0.05, Math.cos((latitude * Math.PI) / 180));
  return {
    minY: cellIndex(latitude - dLat),
    maxY: cellIndex(latitude + dLat),
    minX: cellIndex(longitude - dLng),
    maxX: cellIndex(longitude + dLng),
  };
}

export function getBit(buffer: Uint8Array, index: number): boolean {
  return ((buffer[index >> 3] ?? 0) & (1 << (index & 7))) !== 0;
}

export function setBit(buffer: Uint8Array, index: number): void {
  buffer[index >> 3]! |= 1 << (index & 7);
}
