import sharp from 'sharp';
import { ApiError } from '../../utils/ApiError.js';
import type { StaticMapQuery } from './places.schema.js';

const TILE_SIZE = 256;
const MAX_CACHE_ENTRIES = 400;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const ATTRIBUTION = '© OpenStreetMap contributors';

interface CachedTile {
  buffer: Buffer;
  expiresAt: number;
}

const tileCache = new Map<string, CachedTile>();

function wrapX(x: number, tilesPerAxis: number): number {
  return ((x % tilesPerAxis) + tilesPerAxis) % tilesPerAxis;
}

function longitudeToPixels(longitude: number, zoom: number): number {
  return ((longitude + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

function latitudeToPixels(latitude: number, zoom: number): number {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return (
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * TILE_SIZE * 2 ** zoom
  );
}

async function loadTile(zoom: number, x: number, y: number): Promise<Buffer | null> {
  const tilesPerAxis = 2 ** zoom;
  if (y < 0 || y >= tilesPerAxis) return null;

  const wrappedX = wrapX(x, tilesPerAxis);
  const key = `${zoom}/${wrappedX}/${y}`;
  const cached = tileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.buffer;

  const response = await fetch(`https://tile.openstreetmap.org/${key}.png`, {
    headers: {
      Accept: 'image/png',
      'User-Agent': 'SheSafe/1.0 (emergency map preview)',
    },
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);

  if (!response?.ok) return null;

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > 500_000) return null;

  tileCache.set(key, { buffer, expiresAt: Date.now() + CACHE_TTL_MS });
  while (tileCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = tileCache.keys().next().value;
    if (oldestKey === undefined) break;
    tileCache.delete(oldestKey);
  }
  return buffer;
}

function markerSvg(query: StaticMapQuery): Buffer {
  const width = query.width;
  const height = query.height;
  const centerX = longitudeToPixels(query.longitude, query.zoom);
  const centerY = latitudeToPixels(query.latitude, query.zoom);
  const left = centerX - width / 2;
  const top = centerY - height / 2;

  const points = (query.points ?? '')
    .split(';')
    .filter(Boolean)
    .slice(0, 10)
    .map((point) => point.split(',').map(Number))
    .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng))
    .map(([lat, lng]) => ({
      x: longitudeToPixels(lng!, query.zoom) - left,
      y: latitudeToPixels(lat!, query.zoom) - top,
    }));

  const radius = query.width < 400 ? 5 : 6;
  const fontSize = query.width < 320 ? 8 : 10;
  const attributionWidth = Math.ceil(ATTRIBUTION.length * fontSize * 0.55) + 10;
  const attributionLeft = Math.max(0, width - attributionWidth - 4);
  const attributionTop = Math.max(0, height - fontSize - 10);

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      ${points
        .map(
          (point) =>
            `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${radius}" fill="#D90429" stroke="#ffffff" stroke-width="2"/>`,
        )
        .join('')}
      <circle cx="${(centerX - left).toFixed(1)}" cy="${(centerY - top).toFixed(1)}" r="${radius + 2}" fill="#0B1B3A" stroke="#ffffff" stroke-width="3"/>
      <rect x="${attributionLeft}" y="${attributionTop}" width="${attributionWidth}" height="${fontSize + 6}" fill="rgba(255,255,255,0.85)" rx="2"/>
      <text x="${width - 6}" y="${attributionTop + fontSize + 1}" text-anchor="end" font-family="sans-serif" font-size="${fontSize}" fill="#333333">${ATTRIBUTION}</text>
    </svg>`,
  );
}

/**
 * Key-free fallback used when Google Static Maps is unavailable. One image is
 * assembled from cached OpenStreetMap tiles so the mobile client still gets a
 * single authenticated PNG.
 */
export async function renderOpenStreetMap(query: StaticMapQuery): Promise<Buffer> {
  const zoom = Math.min(query.zoom, 19);
  const width = query.width;
  const height = query.height;
  const centerX = longitudeToPixels(query.longitude, zoom);
  const centerY = latitudeToPixels(query.latitude, zoom);
  const left = centerX - width / 2;
  const top = centerY - height / 2;

  const minTileX = Math.floor(left / TILE_SIZE);
  const maxTileX = Math.floor((left + width - 1) / TILE_SIZE);
  const minTileY = Math.floor(top / TILE_SIZE);
  const maxTileY = Math.floor((top + height - 1) / TILE_SIZE);

  const tileRequests: { x: number; y: number; left: number; top: number }[] = [];
  for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
    for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
      tileRequests.push({
        x: tileX,
        y: tileY,
        left: (tileX - minTileX) * TILE_SIZE,
        top: (tileY - minTileY) * TILE_SIZE,
      });
    }
  }

  const canvasWidth = (maxTileX - minTileX + 1) * TILE_SIZE;
  const canvasHeight = (maxTileY - minTileY + 1) * TILE_SIZE;
  const cropLeft = Math.round(left - minTileX * TILE_SIZE);
  const cropTop = Math.round(top - minTileY * TILE_SIZE);

  const results = await Promise.all(
    tileRequests.map(async (request) => ({
      ...request,
      buffer: await loadTile(zoom, request.x, request.y),
    })),
  );

  const tiles = results.filter(
    (result): result is typeof result & { buffer: Buffer } => result.buffer !== null,
  );
  if (tiles.length === 0) {
    throw new ApiError(502, 'Could not load the map. Check the backend internet connection.');
  }

  const base = await sharp({
    create: {
      width: canvasWidth,
      height: canvasHeight,
      channels: 4,
      background: { r: 232, g: 230, b: 226, alpha: 1 },
    },
  })
    .composite(tiles.map((tile) => ({ input: tile.buffer, left: tile.left, top: tile.top })))
    .png()
    .toBuffer();

  return sharp(base)
    .extract({ left: cropLeft, top: cropTop, width, height })
    .composite([{ input: markerSvg({ ...query, zoom }), left: 0, top: 0 }])
    .png()
    .toBuffer();
}
