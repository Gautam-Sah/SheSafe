import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGINS: z.string().default('*'),
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  GOOGLE_PLACES_RADIUS_METERS: z.coerce.number().int().positive().max(50000).default(3000),
  /** Only needed if the Expo project requires an access token to send notifications. */
  EXPO_ACCESS_TOKEN: z.string().optional(),
  /** Keys the one-way codes in dead-zone reports. Derived from JWT_SECRET when empty. */
  ZONE_REPORT_SECRET: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(z.string().min(32).optional()),
  /** Mobile country codes to keep from cell tower files. India by default. */
  TOWER_MCCS: z
    .string()
    .regex(/^\d{3}(,\d{3})*$/)
    .default('404,405'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

export const env = parsed.data;

export const corsOrigins =
  env.CORS_ORIGINS === '*'
    ? true
    : env.CORS_ORIGINS.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
