import { ICacheService } from './cache.interface';
import { logger } from '../../utils/logger';

interface CacheEntry<T> {
  value: T;
  expiresAt: number | null;
}

export class MemoryCacheService implements ICacheService {
  private cache = new Map<string, CacheEntry<unknown>>();

  async get<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    return entry.value as T;
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.cache.set(key, { value, expiresAt });
  }

  async del(key: string): Promise<void> {
    this.cache.delete(key);
  }

  async has(key: string): Promise<boolean> {
    const val = await this.get(key);
    return val !== null;
  }

  async flush(): Promise<void> {
    this.cache.clear();
    logger.info('In-memory cache flushed', { context: 'CacheService' });
  }
}

export const memoryCacheService = new MemoryCacheService();
