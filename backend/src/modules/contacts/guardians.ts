import { EmergencyContact } from '../../models/EmergencyContact.js';
import { User } from '../../models/User.js';

/** Accounts whose phone matches one of the owner's contacts: the people allowed to see them. */
export async function guardianUserIds(ownerId: string): Promise<string[]> {
  const contacts = await EmergencyContact.find({ userId: ownerId }).select('phone').lean();
  if (contacts.length === 0) return [];
  const users = await User.find({
    phone: { $in: contacts.map((contact) => contact.phone) },
    _id: { $ne: ownerId },
  })
    .select('_id')
    .lean();
  return users.map((user) => user._id.toString());
}

/** Owners who saved the viewer's phone as a contact. */
export async function ownerIdsSharedWith(viewerId: string): Promise<string[]> {
  const viewer = await User.findById(viewerId).select('phone').lean();
  if (!viewer) return [];
  const contacts = await EmergencyContact.find({ phone: viewer.phone, userId: { $ne: viewerId } })
    .select('userId')
    .lean();
  return contacts.map((contact) => contact.userId.toString());
}
