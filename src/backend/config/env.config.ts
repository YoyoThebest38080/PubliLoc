import { z } from 'zod';
import crypto from 'node:crypto';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('PubliLoc'),
  APP_PORT: z.coerce.number().default(3000),

  // Database PostgreSQL
  PGHOST: z.string().default(process.env.PGHOST || process.env.SQL_HOST || 'localhost'),
  PGPORT: z.coerce.number().default(5432),
  PGDATABASE: z.string().default(process.env.PGDATABASE || process.env.SQL_DB_NAME || 'publiloc'),
  PGUSER: z.string().default(process.env.PGUSER || process.env.SQL_USER || 'publiloc_user'),
  PGPASSWORD: z.string().default(process.env.PGPASSWORD || process.env.SQL_PASSWORD || 'change_me_in_production'),
  PGSSL: z
    .string()
    .default('false')
    .transform(val => val === 'true' || val === '1'),
  PGPOOL_MAX: z.coerce.number().default(10),
  PG_CONNECTION_TIMEOUT_MS: z.coerce.number().default(15000),

  // Optional Redis Cache
  REDIS_ENABLED: z
    .string()
    .default('false')
    .transform(val => val === 'true' || val === '1'),
  REDIS_HOST: z.string().default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().default(''),
  REDIS_TTL_SECONDS: z.coerce.number().default(300),

  // Background Queues
  QUEUE_ENABLED: z
    .string()
    .default('false')
    .transform(val => val === 'true' || val === '1'),
  QUEUE_CONCURRENCY: z.coerce.number().default(5),

  // Authentication & Security
  JWT_SECRET: z
    .string({ error: 'JWT_SECRET est obligatoire' })
    .min(32, 'JWT_SECRET doit comporter au moins 32 caractères'),
  JWT_EXPIRES_IN: z.string().default('7d'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(100),

  // Logging
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  LOG_FORMAT: z.enum(['json', 'pretty']).default('json'),
});

export type EnvConfig = z.infer<typeof envSchema>;
export { envSchema };

export function loadEnvConfig(customEnv: NodeJS.ProcessEnv = process.env): EnvConfig {
  const envToParse = { ...customEnv };
  const currentEnv = envToParse.NODE_ENV ?? process.env.NODE_ENV;

  if (currentEnv === 'test') {
    if (!envToParse.JWT_SECRET || envToParse.JWT_SECRET.length < 32) {
      envToParse.JWT_SECRET = crypto.randomBytes(32).toString('hex');
    }
  }

  const result = envSchema.safeParse(envToParse);
  if (!result.success) {
    const errorDetails = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join(', ');
    console.error('Configuration des variables d’environnement invalide :', errorDetails);
    throw new Error(`Démarrage de l'application impossible - Configuration d'environnement invalide : ${errorDetails}`);
  }
  return result.data;
}

export const env = loadEnvConfig();

export const isProduction = (): boolean => env.NODE_ENV === 'production';
export const isDevelopment = (): boolean => env.NODE_ENV === 'development';
export const isTest = (): boolean => env.NODE_ENV === 'test';
