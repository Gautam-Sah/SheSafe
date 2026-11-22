import { EmergencyContact } from '../../models/EmergencyContact.js';
import type { EmergencySessionDocument } from '../../models/EmergencySession.js';
import { User } from '../../models/User.js';
import { emitToEmergency, emitToUser } from '../../sockets/io.js';

export interface EmergencyAlertPayload {
  emergencyId: string;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  status: string;
  startedAt: string;
  lastLatitude: number | null;
  lastLongitude: number | null;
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
  };
}

/** Alerts connected users whose account phone matches one of the owner's contacts. */
export async function notifyEmergencyCreated(session: EmergencySessionDocument): Promise<void> {
  const alert = await buildAlert(session);
  if (!alert) return;

  emitToUser(alert.ownerId, 'emergency:created', alert);

  const contacts = await EmergencyContact.find({ userId: session.userId }).select('phone').lean();
  if (contacts.length === 0) return;

  const guardianUsers = await User.find({
    phone: { $in: contacts.map((contact) => contact.phone) },
    _id: { $ne: session.userId },
  })
    .select('_id')
    .lean();

  for (const guardian of guardianUsers) {
    emitToUser(guardian._id.toString(), 'emergency:alert', alert);
  }
}

export async function notifyEmergencyResolved(session: EmergencySessionDocument): Promise<void> {
  const payload = {
    emergencyId: session.id,
    status: session.status,
    resolvedAt: session.resolvedAt?.toISOString() ?? null,
  };
  emitToUser(session.userId.toString(), 'emergency:resolved', payload);
  emitToEmergency(session.id, 'emergency:resolved', payload);
}
