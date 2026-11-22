import { z } from 'zod';

/** Phone numbers are stored as an optional leading "+" followed by digits. */
export function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.startsWith('+')
    ? `+${cleaned.slice(1).replace(/\+/g, '')}`
    : cleaned.replace(/\+/g, '');
}

/** Last 10 digits, used to compare numbers that differ by country code. */
export function phoneKey(phone: string): string {
  return normalizePhone(phone).replace(/\D/g, '').slice(-10);
}

export const phoneSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine((value) => /^\+?\d{8,15}$/.test(value), 'Enter a valid phone number');
