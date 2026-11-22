import { EmergencyContact, type EmergencyContactDocument } from '../../models/EmergencyContact.js';
import { ApiError } from '../../utils/ApiError.js';
import type { CreateContactInput, UpdateContactInput } from './contacts.schema.js';

export const MAX_CONTACTS = 5;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

async function assertPriorityAvailable(
  userId: string,
  priority: number,
  excludeId?: string,
): Promise<void> {
  const filter: Record<string, unknown> = { userId, priority };
  if (excludeId) filter._id = { $ne: excludeId };

  const existing = await EmergencyContact.findOne(filter).select('_id').lean();
  if (existing) {
    throw ApiError.conflict(`Priority ${priority} is already assigned to another contact`);
  }
}

async function nextAvailablePriority(userId: string): Promise<number> {
  const contacts = await EmergencyContact.find({ userId }).select('priority').lean();
  const used = new Set(contacts.map((contact) => contact.priority));
  for (let priority = 1; priority <= MAX_CONTACTS; priority += 1) {
    if (!used.has(priority)) return priority;
  }
  throw ApiError.conflict('You can save up to 5 emergency contacts');
}

export async function listContacts(userId: string): Promise<EmergencyContactDocument[]> {
  return EmergencyContact.find({ userId }).sort({ priority: 1, createdAt: 1 });
}

export async function createContact(
  userId: string,
  input: CreateContactInput,
): Promise<EmergencyContactDocument> {
  const count = await EmergencyContact.countDocuments({ userId });
  if (count >= MAX_CONTACTS) {
    throw ApiError.conflict(
      `You can save up to ${MAX_CONTACTS} emergency contacts. Delete one before adding another.`,
    );
  }

  const priority = input.priority ?? (await nextAvailablePriority(userId));
  await assertPriorityAvailable(userId, priority);

  try {
    return await EmergencyContact.create({
      userId,
      name: input.name,
      phone: input.phone,
      priority,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(`Priority ${priority} is already assigned to another contact`);
    }
    throw error;
  }
}

export async function updateContact(
  userId: string,
  contactId: string,
  input: UpdateContactInput,
): Promise<EmergencyContactDocument> {
  const contact = await EmergencyContact.findOne({ _id: contactId, userId });
  if (!contact) throw ApiError.notFound('Contact not found');

  if (input.priority !== undefined && input.priority !== contact.priority) {
    await assertPriorityAvailable(userId, input.priority, contactId);
  }

  if (input.name !== undefined) contact.name = input.name;
  if (input.phone !== undefined) contact.phone = input.phone;
  if (input.priority !== undefined) contact.priority = input.priority;

  try {
    return await contact.save();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('That priority is already assigned to another contact');
    }
    throw error;
  }
}

export async function deleteContact(userId: string, contactId: string): Promise<void> {
  const deleted = await EmergencyContact.findOneAndDelete({ _id: contactId, userId });
  if (!deleted) throw ApiError.notFound('Contact not found');
}
