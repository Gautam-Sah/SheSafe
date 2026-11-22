import bcrypt from 'bcryptjs';
import type { Types } from 'mongoose';
import { User, type UserDocument } from '../../models/User.js';
import { ApiError } from '../../utils/ApiError.js';
import { signAccessToken } from '../../utils/jwt.js';
import type { LoginInput, RegisterInput } from './auth.schema.js';

const BCRYPT_ROUNDS = 12;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

export async function registerUser(
  input: Omit<RegisterInput, 'confirmPassword'>,
): Promise<{ token: string; user: UserDocument }> {
  const existing = await User.findOne({ email: input.email }).lean();
  if (existing) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      phone: input.phone,
      passwordHash,
    });
    return { token: signAccessToken(user.id), user };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict('An account with this email already exists');
    }
    throw error;
  }
}

export async function loginUser(
  input: LoginInput,
): Promise<{ token: string; user: UserDocument }> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  if (!user) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  return { token: signAccessToken(user.id), user };
}

export async function getUserById(
  userId: string | Types.ObjectId,
): Promise<UserDocument> {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.unauthorized('Account no longer exists');
  }
  return user;
}
