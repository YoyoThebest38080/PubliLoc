import { env } from '../config/env.config';
import { RateLimitError } from '../errors/app-error';

interface RateLimitRecord {
  count: number;
  resetTime: number;
}

class InMemoryRateLimiter {
  private store: Map<string, RateLimitRecord> = new Map();

  check(
    identifier: string,
    limit = env.RATE_LIMIT_MAX_REQUESTS,
    windowMs = env.RATE_LIMIT_WINDOW_MS,
  ): {
    allowed: boolean;
    remaining: number;
    resetTime: number;
  } {
    const now = Date.now();
    const record = this.store.get(identifier);

    // Clean up or initialize
    if (!record || now > record.resetTime) {
      const resetTime = now + windowMs;
      this.store.set(identifier, { count: 1, resetTime });
      return { allowed: true, remaining: limit - 1, resetTime };
    }

    if (record.count >= limit) {
      return { allowed: false, remaining: 0, resetTime: record.resetTime };
    }

    record.count += 1;
    return { allowed: true, remaining: limit - record.count, resetTime: record.resetTime };
  }

  // Periodic cleanup of expired entries
  cleanup(): void {
    const now = Date.now();
    for (const [key, val] of this.store.entries()) {
      if (now > val.resetTime) {
        this.store.delete(key);
      }
    }
  }
}

export const rateLimiter = new InMemoryRateLimiter();

/**
 * Applies rate limiting to a request based on IP or client identifier.
 */
export function checkRateLimit(
  identifier: string,
  limit?: number,
  windowMs?: number,
): { limit: number; remaining: number; resetTime: number } {
  const max = limit ?? env.RATE_LIMIT_MAX_REQUESTS;
  const window = windowMs ?? env.RATE_LIMIT_WINDOW_MS;
  const result = rateLimiter.check(identifier, max, window);

  if (!result.allowed) {
    throw new RateLimitError(
      `Rate limit exceeded (${max} req/${window / 1000}s). Try again in ${Math.ceil((result.resetTime - Date.now()) / 1000)}s.`,
    );
  }

  return { limit: max, remaining: result.remaining, resetTime: result.resetTime };
}
