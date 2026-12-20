import { EmergencyContact } from '../../models/EmergencyContact.js';
import { EmergencySession } from '../../models/EmergencySession.js';
import { TripSession, type TripSessionDocument } from '../../models/TripSession.js';
import { User } from '../../models/User.js';
import { emitToUsers } from '../../sockets/io.js';
import { ApiError } from '../../utils/ApiError.js';
import { guardianUserIds, ownerIdsSharedWith } from '../contacts/guardians.js';
import { connectionOf, type Connection, type HeartbeatFix } from '../presence/connection.js';
import type { StartTripInput } from './trips.schema.js';

const HOUR_MS = 60 * 60 * 1000;
export const TRIP_DURATION_MS = 12 * HOUR_MS;
const EXTEND_WINDOW_MS = 31 * 60 * 1000; // The last 30 minutes, with a minute of slack.
const KEEP_SILENT_MS = 24 * HOUR_MS;

export interface TripView {
  tripId: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  startedAt: string;
  expiresAt: string;
  lastLatitude: number;
  lastLongitude: number;
  lastLocationAt: string;
  lastSeenAt: string;
  connection: Connection;
}

async function buildView(trip: TripSessionDocument): Promise<TripView | null> {
  const owner = await User.findById(trip.userId).select('name phone').lean();
  if (!owner) return null;
  return {
    tripId: trip.id,
    ownerId: trip.userId.toString(),
    ownerName: owner.name,
    ownerPhone: owner.phone,
    startedAt: trip.startedAt.toISOString(),
    expiresAt: trip.expiresAt.toISOString(),
    lastLatitude: trip.lastLatitude,
    lastLongitude: trip.lastLongitude,
    lastLocationAt: trip.lastLocationAt.toISOString(),
    lastSeenAt: trip.lastSeenAt.toISOString(),
    connection: connectionOf(trip.lastSeenAt),
  };
}

async function viewOrThrow(trip: TripSessionDocument): Promise<TripView> {
  const view = await buildView(trip);
  if (!view) throw ApiError.notFound('Trip not found');
  return view;
}

/**
 * Past the time limit, a trip stays visible only while its phone is silent, and only
 * until 24 hours after it was last seen.
 */
function isVisible(trip: TripSessionDocument, now = Date.now()): boolean {
  if (now < trip.expiresAt.getTime()) return true;
  const goneQuietBeforeLimit =
    connectionOf(trip.lastSeenAt, trip.expiresAt.getTime()) === 'lost';
  return goneQuietBeforeLimit && now < trip.lastSeenAt.getTime() + KEEP_SILENT_MS;
}

async function notifyTrip(trip: TripSessionDocument): Promise<void> {
  const view = await buildView(trip);
  if (!view) return;
  emitToUsers([view.ownerId, ...(await guardianUserIds(view.ownerId))], 'trip:updated', view);
}

async function removeTrip(trip: TripSessionDocument, reason: 'ended' | 'expired'): Promise<void> {
  await TripSession.deleteOne({ _id: trip._id });
  const ownerId = trip.userId.toString();
  emitToUsers([ownerId, ...(await guardianUserIds(ownerId))], 'trip:ended', {
    tripId: trip.id,
    reason,
  });
}

export async function startTrip(userId: string, input: StartTripInput): Promise<TripView> {
  const now = new Date();
  const existing = await TripSession.findOne({ userId });
  if (existing) {
    if (now < existing.expiresAt) throw ApiError.conflict('You are already sharing a trip');
    await removeTrip(existing, 'expired');
  }
  const trip = await TripSession.create({
    userId,
    startedAt: now,
    expiresAt: new Date(now.getTime() + TRIP_DURATION_MS),
    lastLatitude: input.latitude,
    lastLongitude: input.longitude,
    lastLocationAt: now,
    lastSeenAt: now,
  });
  await notifyTrip(trip);
  return viewOrThrow(trip);
}

export async function getActiveTrip(userId: string): Promise<TripView | null> {
  const trip = await TripSession.findOne({ userId });
  if (!trip) return null;
  if (Date.now() < trip.expiresAt.getTime()) return buildView(trip);
  // The phone is back after the time limit, so contacts no longer need its last location.
  await removeTrip(trip, 'expired');
  return null;
}

/** Each saved contact, and whether a SheSafe account will be able to see the trip. */
export async function listViewers(
  userId: string,
): Promise<{ name: string; phone: string; hasAccount: boolean }[]> {
  const contacts = await EmergencyContact.find({ userId }).sort({ priority: 1 }).lean();
  const users = await User.find({
    phone: { $in: contacts.map((contact) => contact.phone) },
    _id: { $ne: userId },
  })
    .select('phone')
    .lean();
  const phones = new Set(users.map((user) => user.phone));
  return contacts.map(({ name, phone }) => ({ name, phone, hasAccount: phones.has(phone) }));
}

export async function listSharedTrips(viewerId: string): Promise<TripView[]> {
  const ownerIds = await ownerIdsSharedWith(viewerId);
  if (ownerIds.length === 0) return [];
  // An SOS replaces the trip on the contact's screen until it is resolved.
  const inEmergency = await EmergencySession.distinct('userId', {
    userId: { $in: ownerIds },
    status: 'active',
  });
  const hidden = new Set(inEmergency.map(String));
  const trips = await TripSession.find({
    userId: { $in: ownerIds.filter((id) => !hidden.has(id)) },
  });
  const views = await Promise.all(trips.filter((trip) => isVisible(trip)).map(buildView));
  return views.filter((view): view is TripView => view !== null);
}

export async function getTripForViewer(viewerId: string, tripId: string): Promise<TripView> {
  const trip = await TripSession.findById(tripId);
  if (!trip || !isVisible(trip)) throw ApiError.notFound('Trip not found');
  const ownerId = trip.userId.toString();
  if (viewerId !== ownerId && !(await guardianUserIds(ownerId)).includes(viewerId)) {
    throw ApiError.notFound('Trip not found');
  }
  return viewOrThrow(trip);
}

export async function extendTrip(userId: string, tripId: string): Promise<TripView> {
  const now = Date.now();
  const trip = await TripSession.findOne({ _id: tripId, userId });
  if (!trip || now >= trip.expiresAt.getTime()) throw ApiError.notFound('Trip not found');
  if (trip.expiresAt.getTime() - now > EXTEND_WINDOW_MS) {
    throw ApiError.conflict('A trip can be extended during its last 30 minutes');
  }
  trip.expiresAt = new Date(trip.expiresAt.getTime() + TRIP_DURATION_MS);
  await trip.save();
  await notifyTrip(trip);
  return viewOrThrow(trip);
}

/** Safe to repeat: the phone resends this when it did not hear the first answer. */
export async function endTrip(userId: string, tripId: string): Promise<void> {
  const trip = await TripSession.findOne({ _id: tripId, userId });
  if (trip) await removeTrip(trip, 'ended');
}

/** Returns false when the trip is over, so the phone stops sharing. */
export async function recordHeartbeat(
  userId: string,
  tripId: string,
  fix: HeartbeatFix | null,
): Promise<boolean> {
  const trip = await TripSession.findOne({ _id: tripId, userId });
  if (!trip) return false;
  if (Date.now() >= trip.expiresAt.getTime()) {
    await removeTrip(trip, 'expired');
    return false;
  }
  if (fix) {
    await TripSession.updateOne(
      { _id: trip._id, lastLocationAt: { $lt: fix.recordedAt } },
      {
        $set: {
          lastLatitude: fix.latitude,
          lastLongitude: fix.longitude,
          lastLocationAt: fix.recordedAt,
        },
      },
    );
  }
  const updated = await TripSession.findOneAndUpdate(
    { _id: trip._id },
    { $set: { lastSeenAt: new Date(), lossNotified: false } },
    { returnDocument: 'after' },
  );
  if (!updated) return false;
  await notifyTrip(updated);
  return true;
}

export async function sweepTrips(silentBefore: Date, now = Date.now()): Promise<void> {
  const silent = { lossNotified: false, lastSeenAt: { $lt: silentBefore } };
  for (const { _id } of await TripSession.find(silent).select('_id').lean()) {
    const trip = await TripSession.findOneAndUpdate(
      { ...silent, _id },
      { $set: { lossNotified: true } },
      { returnDocument: 'after' },
    );
    if (trip) await notifyTrip(trip);
  }
  for (const trip of await TripSession.find({ expiresAt: { $lte: new Date(now) } })) {
    if (!isVisible(trip, now)) await removeTrip(trip, 'expired');
  }
}
