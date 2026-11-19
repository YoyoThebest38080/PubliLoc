import { ICacheService } from './cache.interface';
import { getRedisConfig } from '../../config/redis.config';
import { logger } from '../../utils/logger';
import { memoryCacheService } from './memory-cache.service';

/**
 * Redis Cache Adapter.
 * Falls back transparently to MemoryCacheService if REDIS_ENABLED is false or Redis is not connected.
 */
export class RedisCacheService implements ICacheService {
  private isConnected = false;

  constructor() {
    const config = getRedisConfig();
    if (config.enabled) {
      logger.info('Redis cache configured. Ready for client connection.', {
        context: 'RedisCacheService',
        meta: { host: config.host, port: config.port },
      });
      // In subsequent phases, initialize ioredis client here
    }
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.isConnected) {
      return memoryCacheService.get<T>(key);
    }
    // Placeholder for redisClient.get(key)
    return null;
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (!this.isConnected) {
      return memoryCacheService.set<T>(key, value, ttlSeconds);
    }
    // Placeholder for redisClient.set(key, JSON.stringify(value), 'EX', ttlSeconds)
  }

  async del(key: string): Promise<void> {
    if (!this.isConnected) {
      return memoryCacheService.del(key);
    }
    // Placeholder for redisClient.del(key)
  }

  async has(key: string): Promise<boolean> {
    if (!this.isConnected) {
      return memoryCacheService.has(key);
    }
    return false;
  }

  async flush(): Promise<void> {
    if (!this.isConnected) {
      return memoryCacheService.flush();
    }
  }
}

export const defaultCacheService: ICacheService = new RedisCacheService();
