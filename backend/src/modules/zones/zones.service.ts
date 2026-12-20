import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { TowerTile } from '../../models/TowerTile.js';
import { ZoneReport } from '../../models/ZoneReport.js';
import { BLOCK_SIZE, TILE_SIZE, cellRange, getBit } from './grid.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 30;
const MIN_REPORTERS = 3;
const MIN_OFFLINE_SHARE = 0.6;
const RADIUS_M = 25_000;

export const zonesQuerySchema = z.object({
  latitude: z.coerce.number().min(-85).max(85),
  longitude: z.coerce.number().min(-180).max(180),
});

export const zoneReportsSchema = z.object({
  reports: z
    .array(
      z.object({
        y: z.number().int().min(-18_000).max(18_000),
        x: z.number().int().min(-36_000).max(36_000),
        day: z.iso.date(),
        online: z.boolean(),
      }),
    )
    .min(1)
    .max(200),
});

/** Lets the server count different people per square without storing who they are. */
function reporterCode(userId: string, y: number, x: number): string {
  const secret = env.ZONE_REPORT_SECRET ?? `zone-reports:${env.JWT_SECRET}`;
  return createHmac('sha256', secret).update(`${userId}|${y}|${x}`).digest('hex');
}

export async function saveReports(
  userId: string,
  input: z.infer<typeof zoneReportsSchema>,
): Promise<number> {
  const now = Date.now();
  const valid = input.reports
    .map((report) => ({ ...report, on: new Date(`${report.day}T00:00:00.000Z`) }))
    // Allow one day ahead for time zones.
    .filter(({ on }) => on.getTime() <= now + DAY_MS && on.getTime() > now - WINDOW_DAYS * DAY_MS)
    .map((report) => ({ ...report, code: reporterCode(userId, report.y, report.x) }))
    // Sorting by code stops storage order from revealing the order squares were visited.
    .sort((a, b) => (a.code < b.code ? -1 : 1));
  if (valid.length === 0) return 0;

  await ZoneReport.bulkWrite(
    valid.map(({ code, y, x, on, online }) => ({
      updateOne: {
        filter: { _id: code },
        update: {
          $setOnInsert: { y, x },
          $max: {
            [online ? 'onlineOn' : 'offlineOn']: on,
            expiresAt: new Date(on.getTime() + WINDOW_DAYS * DAY_MS),
          },
        },
        upsert: true,
      },
    })),
  );
  return valid.length;
}

type Square = [y: number, x: number];

interface SquareTotals {
  _id: { y: number; x: number };
  offline: number;
  online: number;
  total: number;
}

export async function findZones(
  latitude: number,
  longitude: number,
): Promise<{ confirmed: Square[]; possible: Square[]; attribution: string | null }> {
  const box = cellRange(latitude, longitude, RADIUS_M);
  const since = new Date(Date.now() - WINDOW_DAYS * DAY_MS);
  const recent = (field: string) => ({ $cond: [{ $gt: [field, since] }, 1, 0] });
  const [rows, tiles] = await Promise.all([
    ZoneReport.aggregate<SquareTotals>([
      {
        $match: {
          y: { $gte: box.minY, $lte: box.maxY },
          x: { $gte: box.minX, $lte: box.maxX },
        },
      },
      { $project: { y: 1, x: 1, offline: recent('$offlineOn'), online: recent('$onlineOn') } },
      {
        $group: {
          _id: { y: '$y', x: '$x' },
          offline: { $sum: '$offline' },
          online: { $sum: '$online' },
          total: { $sum: { $max: ['$offline', '$online'] } },
        },
      },
    ]),
    TowerTile.find({
      ty: { $gte: Math.floor(box.minY / TILE_SIZE), $lte: Math.floor(box.maxY / TILE_SIZE) },
      tx: { $gte: Math.floor(box.minX / TILE_SIZE), $lte: Math.floor(box.maxX / TILE_SIZE) },
    }),
  ]);

  const confirmed: Square[] = [];
  const settled = new Set<string>();
  for (const { _id, offline, online, total } of rows) {
    const isConfirmed = offline >= MIN_REPORTERS && offline / total >= MIN_OFFLINE_SHARE;
    if (isConfirmed) confirmed.push([_id.y, _id.x]);
    if (isConfirmed || online >= MIN_REPORTERS) settled.add(`${_id.y}:${_id.x}`);
  }

  const possible: Square[] = [];
  for (const { ty, tx, covered, near } of tiles) {
    const firstY = Math.max(box.minY, ty * TILE_SIZE);
    const lastY = Math.min(box.maxY, (ty + 1) * TILE_SIZE - 1);
    const firstX = Math.max(box.minX, tx * TILE_SIZE);
    const lastX = Math.min(box.maxX, (tx + 1) * TILE_SIZE - 1);
    for (let y = firstY; y <= lastY; y += 1) {
      const row = y - ty * TILE_SIZE;
      for (let x = firstX; x <= lastX; x += 1) {
        const column = x - tx * TILE_SIZE;
        const block =
          Math.floor(row / BLOCK_SIZE) * (TILE_SIZE / BLOCK_SIZE) + Math.floor(column / BLOCK_SIZE);
        if (!getBit(near, block) || getBit(covered, row * TILE_SIZE + column)) continue;
        if (!settled.has(`${y}:${x}`)) possible.push([y, x]);
      }
    }
  }
  return {
    confirmed,
    possible,
    attribution: tiles.length > 0 ? 'Cell tower data: OpenCelliD, CC BY-SA' : null,
  };
}
