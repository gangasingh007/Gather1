import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:3000'),
  MONGODB_URI: z
    .string()
    .default('mongodb://localhost:27017/gather?replicaSet=rs0&directConnection=true'),
  REDIS_URL: z.string().optional().default(''),
  REDIS_HOST: z.string().default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_USERNAME: z.string().default('default'),
  REDIS_PASSWORD: z.string().optional().default(''),
  REDIS_TLS: z
    .enum(['true', 'false', ''])
    .optional()
    .default('')
    .transform((v) => v === 'true'),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('dev_access_secret_change_me_min_32_chars_long'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev_refresh_secret_change_me_min_32_chars_long'),
  QR_SIGNING_SECRET: z
    .string()
    .min(16)
    .default('dev_qr_signing_secret_change_me_min_32_chars'),

  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  HOLD_DURATION_SECONDS: z.coerce.number().int().positive().default(600),
  MAX_SEATS_PER_HOLD: z.coerce.number().int().positive().max(20).default(6),
  DEFAULT_CANCELLATION_CUTOFF_HOURS: z.coerce.number().int().min(0).default(24),

  RAZORPAY_KEY_ID: z.string().default('rzp_test_local_mock'),
  RAZORPAY_KEY_SECRET: z.string().default('rzp_test_secret_local_mock'),
  RAZORPAY_WEBHOOK_SECRET: z.string().default('rzp_webhook_secret_local_mock'),

  EMAIL_FROM: z.string().default('tickets@gather.local'),
  RESEND_API_KEY: z.string().optional().default(''),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),

  ADMIN_SEED_NAME: z.string().default('Gather Admin'),
  ADMIN_SEED_EMAIL: z.string().email().default('admin@gather.local'),
  ADMIN_SEED_PASSWORD: z.string().min(8).default('AdminGather123!'),
});

export const env = envSchema.parse(process.env);
export const isProd = env.NODE_ENV === 'production';
