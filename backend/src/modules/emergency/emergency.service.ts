import { EmergencyContact } from '../../models/EmergencyContact.js';
import {
  EmergencySession,
  type EmergencySessionDocument,
} from '../../models/EmergencySession.js';
import { LocationHistory, type LocationHistoryDocument } from '../../models/LocationHistory.js';
import { User } from '../../models/User.js';
import { emitToEmergency, emitToUser } from '../../sockets/io.js';
import { ApiError } from '../../utils/ApiError.js';
import type { CreateEmergencyInput, LocationUpdateInput } from './emergency.schema.js';
import {
  buildAlert,
  notifyEmergencyCreated,
  notifyEmergencyResolved,
  type EmergencyAlertPayload,
} from './emergency.notifications.js';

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
  const session = await EmergencySession.create({
    userId,
    status: 'active',
    startedAt: new Date(),
    lastLatitude: hasLocation ? input.latitude : null,
    lastLongitude: hasLocation ? input.longitude : null,
  });

  if (hasLocation) {
    await LocationHistory.create({
      emergencySessionId: session._id,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy ?? null,
      recordedAt: new Date(),
    });
  }

  await notifyEmergencyCreated(session);
  return session;
}

export async function resolveEmergency(
  userId: string,
  emergencyId: string,
): Promise<EmergencySessionDocument> {
  const session = await EmergencySession.findOne({ _id: emergencyId, userId });
  if (!session) throw ApiError.notFound('Emergency session not found');
  if (session.status !== 'active') {
    throw ApiError.conflict('This emergency session is already resolved');
  }

  session.status = 'resolved';
  session.resolvedAt = new Date();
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
