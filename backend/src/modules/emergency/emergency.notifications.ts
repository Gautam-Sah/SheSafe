import type { EmergencySessionDocument } from '../../models/EmergencySession.js';
import { User } from '../../models/User.js';
import { emitToEmergency, emitToUser, emitToUsers } from '../../sockets/io.js';
import { guardianUserIds } from '../contacts/guardians.js';
import { sendPush } from '../push/push.service.js';
import { connectionOf, type Connection } from '../presence/connection.js';

export interface EmergencyAlertPayload {
  emergencyId: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  status: string;
  startedAt: string;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastLocationAt: string | null;
  lastSeenAt: string | null;
  connection: Connection;
}

export async function buildAlert(
  session: EmergencySessionDocument,
): Promise<EmergencyAlertPayload | null> {
  const owner = await User.findById(session.userId).select('name phone').lean();
  if (!owner) return null;
  return {
    emergencyId: session.id,
    ownerId: session.userId.toString(),
    ownerName: owner.name,
    ownerPhone: owner.phone,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    lastLatitude: session.lastLatitude,
    lastLongitude: session.lastLongitude,
    lastLocationAt: session.lastLocationAt?.toISOString() ?? null,
    lastSeenAt: session.lastSeenAt?.toISOString() ?? null,
    connection: connectionOf(session.lastSeenAt),
  };
}

/** Alerts every account whose phone matches one of the owner's contacts, even with SheSafe closed. */
export async function notifyEmergencyCreated(session: EmergencySessionDocument): Promise<void> {
  const alert = await buildAlert(session);
  if (!alert) return;

  emitToUser(alert.ownerId, 'emergency:created', alert);

  const guardians = await guardianUserIds(alert.ownerId);
  emitToUsers(guardians, 'emergency:alert', alert);
  void sendPush(guardians, {
    title: `${alert.ownerName} needs help`,
    body: 'They started an SOS. Tap to see their location.',
    data: { emergencyId: alert.emergencyId },
  });
}

/** Tells the owner and every contact how fresh the last known location is. */
export async function notifyEmergencyPresence(session: EmergencySessionDocument): Promise<void> {
  const ownerId = session.userId.toString();
  emitToUsers([ownerId, ...(await guardianUserIds(ownerId))], 'emergency:presence', {
    emergencyId: session.id,
    lastLatitude: session.lastLatitude,
    lastLongitude: session.lastLongitude,
    lastLocationAt: session.lastLocationAt?.toISOString() ?? null,
    lastSeenAt: session.lastSeenAt?.toISOString() ?? null,
    connection: connectionOf(session.lastSeenAt),
  });
}

export async function notifyEmergencyResolved(session: EmergencySessionDocument): Promise<void> {
  const payload = {
    emergencyId: session.id,
    status: session.status,
    resolvedAt: session.resolvedAt?.toISOString() ?? null,
  };
  const ownerId = session.userId.toString();
  // Contacts who never opened the live view also need to see that it ended.
  const guardians = await guardianUserIds(ownerId);
  emitToUsers([ownerId, ...guardians], 'emergency:resolved', payload);
  emitToEmergency(session.id, 'emergency:resolved', payload);
  const owner = await User.findById(ownerId).select('name').lean();
  if (!owner) return;
  void sendPush(guardians, {
    title: `${owner.name}'s SOS has ended`,
    body: 'It was ended from their phone.',
    data: { emergencyId: session.id },
  });
}
