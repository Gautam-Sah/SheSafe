import { EmergencyContact } from '../../models/EmergencyContact.js';
import {
  EmergencySession,
  type EmergencySessionDocument,
} from '../../models/EmergencySession.js';
import { LocationHistory, type LocationHistoryDocument } from '../../models/LocationHistory.js';
import { User } from '../../models/User.js';
import { emitToEmergency, emitToUser } from '../../sockets/io.js';
import { ApiError } from '../../utils/ApiError.js';
import { FUTURE_TOLERANCE_MS, type HeartbeatFix } from '../presence/connection.js';
import {
  offlinePointSchema,
  type CreateEmergencyInput,
  type LocationBatchInput,
  type LocationUpdateInput,
  type ResolveEmergencyInput,
} from './emergency.schema.js';
import {
  buildAlert,
  notifyEmergencyCreated,
  notifyEmergencyPresence,
  notifyEmergencyResolved,
  type EmergencyAlertPayload,
} from './emergency.notifications.js';

const END_TOLERANCE_MS = 5_000;

export interface EmergencyOwnerView {
  _id: string;
  name: string;
  phone: string;
}

async function isAuthorizedViewer(viewerId: string, ownerId: string): Promise<boolean> {
  if (viewerId === ownerId) return true;
  const viewer = await User.findById(viewerId).select('phone').lean();
  if (!viewer) return false;
  const match = await EmergencyContact.exists({ userId: ownerId, phone: viewer.phone });
  return match !== null;
}

export async function getActiveEmergency(
  userId: string,
): Promise<EmergencySessionDocument | null> {
  return EmergencySession.findOne({ userId, status: 'active' }).sort({ startedAt: -1 });
}

export async function getSharedActiveEmergencies(
  viewerId: string,
): Promise<EmergencyAlertPayload[]> {
  const viewer = await User.findById(viewerId).select('phone').lean();
  if (!viewer) return [];

  const contacts = await EmergencyContact.find({ phone: viewer.phone })
    .select('userId')
    .lean();
  if (contacts.length === 0) return [];

  const sessions = await EmergencySession.find({
    userId: { $in: contacts.map((contact) => contact.userId) },
    status: 'active',
  })
    .sort({ startedAt: -1 })
    .limit(20);

  const alerts = await Promise.all(sessions.map((session) => buildAlert(session)));
  return alerts.filter((alert): alert is EmergencyAlertPayload => alert !== null);
}

export async function createEmergency(
  userId: string,
  input: CreateEmergencyInput,
): Promise<EmergencySessionDocument> {
  const existing = await EmergencySession.findOne({ userId, status: 'active' });
  if (existing) {
    throw ApiError.conflict('An emergency session is already active');
  }

  const hasLocation = input.latitude !== undefined && input.longitude !== undefined;
  const startedAt = new Date();
  const session = await EmergencySession.create({
    userId,
    status: 'active',
    startedAt,
    lastSeenAt: startedAt,
    lastLocationAt: hasLocation ? startedAt : null,
    lastLatitude: hasLocation ? input.latitude : null,
    lastLongitude: hasLocation ? input.longitude : null,
  });

  if (hasLocation) {
    await LocationHistory.create({
      emergencySessionId: session._id,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy ?? null,
      recordedAt: startedAt,
    });
  }

  await notifyEmergencyCreated(session);
  return session;
}

export async function resolveEmergency(
  userId: string,
  emergencyId: string,
  input: ResolveEmergencyInput = {},
): Promise<EmergencySessionDocument> {
  const session = await EmergencySession.findOne({ _id: emergencyId, userId });
  if (!session) throw ApiError.notFound('Emergency session not found');
  if (session.status !== 'active') {
    throw ApiError.conflict('This emergency session is already resolved');
  }

  session.status = 'resolved';
  // An SOS ended offline arrives later with its real end time, kept within the session.
  const now = Date.now();
  const requested = input.resolvedAt?.getTime() ?? now;
  session.resolvedAt = new Date(Math.min(now, Math.max(session.startedAt.getTime(), requested)));
  await session.save();
  await notifyEmergencyResolved(session);
  return session;
}

export async function getEmergencyForViewer(
  viewerId: string,
  emergencyId: string,
): Promise<{ session: EmergencySessionDocument; owner: EmergencyOwnerView }> {
  const session = await EmergencySession.findById(emergencyId);
  if (!session) throw ApiError.notFound('Emergency session not found');

  const authorized = await isAuthorizedViewer(viewerId, session.userId.toString());
  if (!authorized) throw ApiError.notFound('Emergency session not found');

  const owner = await User.findById(session.userId).select('name phone').lean();
  if (!owner) throw ApiError.notFound('Emergency session not found');

  return {
    session,
    owner: { _id: owner._id.toString(), name: owner.name, phone: owner.phone },
  };
}

/**
 * Marks the phone as seen and moves the last location forward. A location recorded
 * before the stored one is ignored, so late uploads never replace a newer position.
 */
async function touchSession(
  emergencyId: string,
  userId: string,
  fix: HeartbeatFix | null,
): Promise<EmergencySessionDocument | null> {
  const active = { _id: emergencyId, userId, status: 'active' as const };
  if (fix) {
    await EmergencySession.updateOne(
      { ...active, $or: [{ lastLocationAt: null }, { lastLocationAt: { $lt: fix.recordedAt } }] },
      {
        $set: {
          lastLatitude: fix.latitude,
          lastLongitude: fix.longitude,
          lastLocationAt: fix.recordedAt,
        },
      },
    );
  }
  return EmergencySession.findOneAndUpdate(
    active,
    { $set: { lastSeenAt: new Date(), lossNotified: false } },
    { returnDocument: 'after' },
  );
}

/** Returns false when the session is not active, so the phone can stop sharing. */
export async function recordHeartbeat(
  userId: string,
  emergencyId: string,
  fix: HeartbeatFix | null,
): Promise<boolean> {
  const session = await touchSession(emergencyId, userId, fix);
  if (!session) return false;
  await notifyEmergencyPresence(session);
  return true;
}

/** Stores points recorded while the phone was offline. Invalid points are skipped. */
export async function recordLocationBatch(
  userId: string,
  input: LocationBatchInput,
): Promise<{ accepted: number; duplicates: number; rejected: number }> {
  const session = await EmergencySession.findOne({ _id: input.emergencySessionId, userId });
  if (!session) throw ApiError.notFound('Emergency session not found');

  // After the SOS ended, points recorded before its end are still accepted: the "ended" notice
  // may arrive first. The margin covers small differences between the phone and server clocks.
  const earliest = session.startedAt.getTime();
  const latest = session.resolvedAt
    ? session.resolvedAt.getTime() + END_TOLERANCE_MS
    : Date.now() + FUTURE_TOLERANCE_MS;
  const points = input.points.flatMap((raw) => {
    const parsed = offlinePointSchema.safeParse(raw);
    if (!parsed.success) return [];
    const time = parsed.data.recordedAt.getTime();
    return time >= earliest && time <= latest ? [parsed.data] : [];
  });
  const rejected = input.points.length - points.length;

  let accepted = 0;
  if (points.length > 0) {
    const result = await LocationHistory.bulkWrite(
      points.map((point) => ({
        updateOne: {
          filter: { emergencySessionId: session._id, clientPointId: point.id },
          update: {
            $setOnInsert: {
              latitude: point.latitude,
              longitude: point.longitude,
              accuracy: point.accuracy ?? null,
              recordedAt: point.recordedAt,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    accepted = result.upsertedCount;
  }

  const newest = points.reduce<(typeof points)[number] | null>(
    (best, point) => (!best || point.recordedAt > best.recordedAt ? point : best),
    null,
  );
  const updated = await touchSession(session.id, userId, newest);
  if (updated) {
    await notifyEmergencyPresence(updated);
    if (newest && updated.lastLocationAt?.getTime() === newest.recordedAt.getTime()) {
      const payload = {
        emergencyId: updated.id,
        latitude: newest.latitude,
        longitude: newest.longitude,
        accuracy: newest.accuracy ?? null,
        recordedAt: newest.recordedAt.toISOString(),
        status: updated.status,
      };
      emitToEmergency(updated.id, 'emergency:location-updated', payload);
      emitToUser(userId, 'emergency:location-updated', payload);
    }
  }
  return { accepted, duplicates: points.length - accepted, rejected };
}

/** Announces each session once when its phone has been silent for too long. */
export async function sweepEmergencies(silentBefore: Date): Promise<void> {
  const filter = { status: 'active' as const, lossNotified: false, lastSeenAt: { $lt: silentBefore } };
  for (const { _id } of await EmergencySession.find(filter).select('_id').lean()) {
    const session = await EmergencySession.findOneAndUpdate(
      { ...filter, _id },
      { $set: { lossNotified: true } },
      { returnDocument: 'after' },
    );
    if (session) await notifyEmergencyPresence(session);
  }
}

export async function recordLocation(
  userId: string,
  input: LocationUpdateInput,
): Promise<{ session: EmergencySessionDocument; location: LocationHistoryDocument }> {
  const session = await EmergencySession.findOne({
    _id: input.emergencySessionId,
    userId,
  });
  if (!session) throw ApiError.notFound('Emergency session not found');
  if (session.status !== 'active') {
    throw ApiError.conflict('Location updates are only accepted for an active emergency');
  }

  const recordedAt = new Date();
  session.lastLatitude = input.latitude;
  session.lastLongitude = input.longitude;
  session.lastLocationAt = recordedAt;
  session.lastSeenAt = recordedAt;
  session.lossNotified = false;
  await session.save();

  const location = await LocationHistory.create({
    emergencySessionId: session._id,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracy: input.accuracy ?? null,
    recordedAt,
  });

  const payload = {
    emergencyId: session.id,
    latitude: location.latitude,
    longitude: location.longitude,
    accuracy: location.accuracy,
    recordedAt: location.recordedAt.toISOString(),
    status: session.status,
  };
  emitToEmergency(session.id, 'emergency:location-updated', payload);
  emitToUser(userId, 'emergency:location-updated', payload);

  return { session, location };
}

export async function getLocationHistory(
  viewerId: string,
  emergencyId: string,
): Promise<LocationHistoryDocument[]> {
  const session = await EmergencySession.findById(emergencyId).select('userId');
  if (!session) throw ApiError.notFound('Emergency session not found');

  const authorized = await isAuthorizedViewer(viewerId, session.userId.toString());
  if (!authorized) throw ApiError.notFound('Emergency session not found');

  const history = await LocationHistory.find({ emergencySessionId: session._id })
    .sort({ recordedAt: -1 })
    .limit(1000);
  return history.reverse();
}

export async function canJoinEmergencyRoom(
  userId: string,
  emergencyId: string,
): Promise<boolean> {
  const session = await EmergencySession.findById(emergencyId).select('userId');
  if (!session) return false;
  return isAuthorizedViewer(userId, session.userId.toString());
}
