import { randomUUID } from 'node:crypto';
import { TowerTile } from '../../models/TowerTile.js';
import {
  BLOCK_SIZE,
  CELLS_PER_DEGREE,
  METERS_PER_DEGREE,
  TILE_SIZE,
  cellIndex,
  cellRange,
  setBit,
} from './grid.js';

const DEFAULT_RANGE_M = 1_000;
const MIN_RANGE_M = 500;
const MAX_RANGE_M = 10_000;
const DATA_RADIUS_M = 30_000;
const BLOCKS_PER_TILE = TILE_SIZE / BLOCK_SIZE;
const BLOCK_DEGREES = BLOCK_SIZE / CELLS_PER_DEGREE;

interface Tile {
  ty: number;
  tx: number;
  covered: Uint8Array;
  near: Uint8Array;
}

/** Published ranges are often 0 or implausibly large, so they are kept within sane limits. */
export function usableRange(range: number): number {
  if (!Number.isFinite(range) || range <= 0) return DEFAULT_RANGE_M;
  return Math.min(MAX_RANGE_M, Math.max(MIN_RANGE_M, range));
}

/** Builds coverage tiles from towers without keeping every tower in memory. */
export class CoverageBuilder {
  private readonly tiles = new Map<string, Tile>();
  private readonly towerBlocks = new Set<string>();
  towers = 0;

  private tile(ty: number, tx: number): Tile {
    const key = `${ty}:${tx}`;
    let tile = this.tiles.get(key);
    if (!tile) {
      tile = {
        ty,
        tx,
        covered: new Uint8Array(Math.ceil(TILE_SIZE ** 2 / 8)),
        near: new Uint8Array(Math.ceil(BLOCKS_PER_TILE ** 2 / 8)),
      };
      this.tiles.set(key, tile);
    }
    return tile;
  }

  private cover(y: number, x: number): void {
    const ty = Math.floor(y / TILE_SIZE);
    const tx = Math.floor(x / TILE_SIZE);
    setBit(this.tile(ty, tx).covered, (y - ty * TILE_SIZE) * TILE_SIZE + (x - tx * TILE_SIZE));
  }

  addTower(latitude: number, longitude: number, range: number): void {
    this.towers += 1;
    const radius = usableRange(range);
    const box = cellRange(latitude, longitude, radius);
    const lngScale = Math.cos((latitude * Math.PI) / 180);
    for (let y = box.minY; y <= box.maxY; y += 1) {
      const dy = ((y + 0.5) / CELLS_PER_DEGREE - latitude) * METERS_PER_DEGREE;
      for (let x = box.minX; x <= box.maxX; x += 1) {
        const dx = ((x + 0.5) / CELLS_PER_DEGREE - longitude) * METERS_PER_DEGREE * lngScale;
        if (dx * dx + dy * dy <= radius * radius) this.cover(y, x);
      }
    }
    const y = cellIndex(latitude);
    const x = cellIndex(longitude);
    this.cover(y, x);
    this.towerBlocks.add(`${Math.floor(y / BLOCK_SIZE)}:${Math.floor(x / BLOCK_SIZE)}`);
  }

  finish(): Tile[] {
    const reachY = Math.ceil(DATA_RADIUS_M / (BLOCK_DEGREES * METERS_PER_DEGREE));
    for (const key of this.towerBlocks) {
      const [by, bx] = key.split(':').map(Number) as [number, number];
      const scale = Math.max(0.05, Math.cos((by * BLOCK_DEGREES * Math.PI) / 180));
      const reachX = Math.ceil(reachY / scale);
      for (let dy = -reachY; dy <= reachY; dy += 1) {
        for (let dx = -reachX; dx <= reachX; dx += 1) {
          const meters = Math.hypot(dy, dx * scale) * BLOCK_DEGREES * METERS_PER_DEGREE;
          if (meters > DATA_RADIUS_M) continue;
          const y = by + dy;
          const x = bx + dx;
          const ty = Math.floor(y / BLOCKS_PER_TILE);
          const tx = Math.floor(x / BLOCKS_PER_TILE);
          setBit(
            this.tile(ty, tx).near,
            (y - ty * BLOCKS_PER_TILE) * BLOCKS_PER_TILE + (x - tx * BLOCKS_PER_TILE),
          );
        }
      }
    }
    return [...this.tiles.values()];
  }
}

export interface TowerRow {
  mcc: number;
  latitude: number;
  longitude: number;
  range: number;
}

/** OpenCelliD columns: radio,mcc,net,area,cell,unit,lon,lat,range,samples,... */
export function parseTowerRow(line: string): TowerRow | null {
  const columns = line.split(',');
  if (columns.length < 9 || !columns[6] || !columns[7]) return null;
  const mcc = Number(columns[1]);
  const longitude = Number(columns[6]);
  const latitude = Number(columns[7]);
  if (!Number.isInteger(mcc) || mcc <= 0) return null;
  if (!(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) return null;
  return { mcc, latitude, longitude, range: Number(columns[8]) };
}

/** Replaces the stored coverage only after all new tiles are written. */
export async function saveCoverage(builder: CoverageBuilder): Promise<number> {
  if (builder.towers === 0) throw new Error('No towers matched; existing coverage was kept');
  const importId = randomUUID();
  const tiles = builder.finish();
  for (let start = 0; start < tiles.length; start += 500) {
    await TowerTile.bulkWrite(
      tiles.slice(start, start + 500).map(({ ty, tx, covered, near }) => ({
        replaceOne: {
          filter: { _id: `${ty}:${tx}` },
          replacement: {
            _id: `${ty}:${tx}`,
            ty,
            tx,
            covered: Buffer.from(covered),
            near: Buffer.from(near),
            importId,
          },
          upsert: true,
        },
      })),
    );
  }
  await TowerTile.deleteMany({ importId: { $ne: importId } });
  return tiles.length;
}
