import { env } from './env.config';

export interface RedisConfig {
  enabled: boolean;
  host: string;
  port: number;
  password?: string;
  defaultTtlSeconds: number;
}

export function getRedisConfig(): RedisConfig {
  return {
    enabled: env.REDIS_ENABLED,
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    defaultTtlSeconds: env.REDIS_TTL_SECONDS,
  };
}
