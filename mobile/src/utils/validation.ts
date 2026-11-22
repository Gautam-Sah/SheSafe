const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?\d{8,15}$/;

export function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.startsWith('+')
    ? `+${cleaned.slice(1).replace(/\+/g, '')}`
    : cleaned.replace(/\+/g, '');
}

export function validateName(name: string): string | undefined {
  const value = name.trim();
  if (value.length < 2) return 'Name must be at least 2 characters';
  if (value.length > 80) return 'Name is too long';
  return undefined;
}

export function validateEmail(email: string): string | undefined {
  const value = email.trim();
  if (!value) return 'Email is required';
  if (!EMAIL_PATTERN.test(value)) return 'Enter a valid email address';
  return undefined;
}

export function validatePhone(phone: string): string | undefined {
  const value = normalizePhone(phone);
  if (!value) return 'Phone number is required';
  if (!PHONE_PATTERN.test(value)) return 'Enter a valid phone number (8-15 digits)';
  return undefined;
}

export function validatePassword(password: string): string | undefined {
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (!/[A-Za-z]/.test(password)) return 'Password must contain a letter';
  if (!/\d/.test(password)) return 'Password must contain a number';
  return undefined;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
): string | undefined {
  if (!confirmPassword) return 'Confirm your password';
  if (password !== confirmPassword) return 'Passwords do not match';
  return undefined;
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}
