import bcrypt from 'bcryptjs';
import { Device } from '../../models/Device.js';
import { EmergencyContact } from '../../models/EmergencyContact.js';
import { EmergencySession } from '../../models/EmergencySession.js';
import { LocationHistory } from '../../models/LocationHistory.js';
import { PushToken } from '../../models/PushToken.js';
import { TripSession } from '../../models/TripSession.js';
import { User, type UserDocument } from '../../models/User.js';
import { ApiError } from '../../utils/ApiError.js';
import type { ChangePasswordInput, UpdateProfileInput } from './users.schema.js';

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<UserDocument> {
  if (input.email) {
    const existing = await User.findOne({ email: input.email, _id: { $ne: userId } }).lean();
    if (existing) {
      throw ApiError.conflict('An account with this email already exists');
    }
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: input },
    { new: true, runValidators: true },
  );
  if (!user) throw ApiError.notFound('Account not found');
  return user;
}

export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw ApiError.notFound('Account not found');

  const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw ApiError.badRequest('Current password is incorrect');
  }

  user.passwordHash = await bcrypt.hash(input.newPassword, 12);
  await user.save();
}

export async function deleteAccount(userId: string): Promise<void> {
  const sessions = await EmergencySession.find({ userId }).select('_id').lean();
  const sessionIds = sessions.map((session) => session._id);

  if (sessionIds.length > 0) {
    await LocationHistory.deleteMany({ emergencySessionId: { $in: sessionIds } });
  }
  await Promise.all([
    EmergencySession.deleteMany({ userId }),
    EmergencyContact.deleteMany({ userId }),
    Device.deleteMany({ userId }),
    TripSession.deleteMany({ userId }),
    PushToken.deleteMany({ userId }),
  ]);

  const deleted = await User.findByIdAndDelete(userId);
  if (!deleted) throw ApiError.notFound('Account not found');
}
