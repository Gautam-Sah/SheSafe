import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import type { NearbyQuery, StaticMapQuery } from './places.schema.js';
import { renderOpenStreetMap } from './osm-map.js';

export type FacilityType = 'police' | 'hospital';

export interface NearbyFacility {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  phone: string | null;
  openNow: boolean | null;
  mapsUri: string | null;
}

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  currentOpeningHours?: { openNow?: boolean };
  googleMapsUri?: string;
}

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.currentOpeningHours.openNow',
  'places.googleMapsUri',
].join(',');

function haversineMeters(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const earthRadius = 6_371_000;
  const deltaLat = toRadians(toLat - fromLat);
  const deltaLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(deltaLng / 2) ** 2;
  return Math.round(earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export async function findNearbyFacilities(
  type: FacilityType,
  query: NearbyQuery,
): Promise<NearbyFacility[]> {
  if (!env.GOOGLE_MAPS_API_KEY) {
    throw ApiError.serviceUnavailable(
      'Nearby facilities are not configured. Add GOOGLE_MAPS_API_KEY to the backend.',
    );
  }

  const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': env.GOOGLE_MAPS_API_KEY,
      'X-Goog-FieldMask': FIELD_MASK,
    },
    body: JSON.stringify({
      includedTypes: [type],
      maxResultCount: 10,
      rankPreference: 'DISTANCE',
      locationRestriction: {
        circle: {
          center: { latitude: query.latitude, longitude: query.longitude },
          radius: query.radius,
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);

  if (!response) {
    throw new ApiError(502, 'Could not reach the nearby places service');
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    // eslint-disable-next-line no-console
    console.error('Google Places error:', response.status, body.slice(0, 500));
    throw new ApiError(502, 'Nearby places service returned an error');
  }

  const data = (await response.json()) as { places?: GooglePlace[] };
  const places = data.places ?? [];

  return places
    .filter(
      (place) =>
        typeof place.location?.latitude === 'number' &&
        typeof place.location?.longitude === 'number',
    )
    .map((place) => {
      const latitude = place.location!.latitude!;
      const longitude = place.location!.longitude!;
      return {
        id: place.id ?? `${latitude},${longitude}`,
        name: place.displayName?.text ?? 'Emergency facility',
        address: place.formattedAddress ?? 'Address unavailable',
        latitude,
        longitude,
        distanceMeters: haversineMeters(query.latitude, query.longitude, latitude, longitude),
        phone: place.internationalPhoneNumber ?? place.nationalPhoneNumber ?? null,
        openNow: place.currentOpeningHours?.openNow ?? null,
        mapsUri: place.googleMapsUri ?? null,
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

let googleStaticMapsDisabled = false;

async function tryGoogleStaticMap(query: StaticMapQuery): Promise<Buffer | null> {
  const params = new URLSearchParams({
    center: `${query.latitude},${query.longitude}`,
    zoom: String(query.zoom),
    size: `${query.width}x${query.height}`,
    scale: '2',
    maptype: 'roadmap',
    key: env.GOOGLE_MAPS_API_KEY ?? '',
  });

  const markers: string[] = [
    `color:0xD90429|size:mid|${query.latitude},${query.longitude}`,
  ];
  if (query.points) {
    for (const point of query.points.split(';').slice(0, 10)) {
      markers.push(`color:0x0B1B3A|size:small|${point}`);
    }
  }
  markers.forEach((marker) => params.append('markers', marker));

  const response = await fetch(
    `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`,
    { signal: AbortSignal.timeout(10_000) },
  ).catch(() => null);

  if (!response) {
    // eslint-disable-next-line no-console
    console.error('Google Static Maps request failed; using OpenStreetMap fallback');
    return null;
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    // eslint-disable-next-line no-console
    console.error('Google Static Maps error:', response.status, body.slice(0, 300));
    if (
      body.includes('not activated') ||
      body.includes('not authorized') ||
      body.includes('enable this API')
    ) {
      googleStaticMapsDisabled = true;
    }
    return null;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/')) return null;

  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > 2_000_000) return null;
  return Buffer.from(arrayBuffer);
}

export async function fetchStaticMap(query: StaticMapQuery): Promise<Buffer> {
  if (env.GOOGLE_MAPS_API_KEY && !googleStaticMapsDisabled) {
    const googleImage = await tryGoogleStaticMap(query);
    if (googleImage) return googleImage;
  }

  return renderOpenStreetMap(query);
}
