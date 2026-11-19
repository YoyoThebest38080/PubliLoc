import { env } from '../config/env.config';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogPayload {
  timestamp: string;
  level: LogLevel;
  message: string;
  correlationId?: string;
  context?: string;
  meta?: Record<string, unknown>;
  error?: {
    name: string;
    message: string;
    stack?: string;
  };
}

const LOG_LEVELS_SEVERITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

class Logger {
  private minLevelSeverity: number;

  constructor() {
    this.minLevelSeverity = LOG_LEVELS_SEVERITY[env.LOG_LEVEL] ?? 1;
  }

  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVELS_SEVERITY[level] >= this.minLevelSeverity;
  }

  private sanitize(data: unknown): unknown {
    if (!data || typeof data !== 'object') {
      return data;
    }
    const sanitized = { ...(data as Record<string, unknown>) };
    const sensitiveKeys = ['password', 'token', 'authorization', 'secret', 'key'];
    for (const k of Object.keys(sanitized)) {
      if (sensitiveKeys.some(s => k.toLowerCase().includes(s))) {
        sanitized[k] = '***REDACTED***';
      }
    }
    return sanitized;
  }

  private log(
    level: LogLevel,
    message: string,
    options?: {
      correlationId?: string;
      context?: string;
      meta?: Record<string, unknown>;
      error?: Error;
    },
  ): void {
    if (!this.shouldLog(level)) return;

    const payload: LogPayload = {
      timestamp: new Date().toISOString(),
      level,
      message,
      correlationId: options?.correlationId,
      context: options?.context,
      meta: options?.meta ? (this.sanitize(options.meta) as Record<string, unknown>) : undefined,
    };

    if (options?.error) {
      payload.error = {
        name: options.error.name,
        message: options.error.message,
        stack: env.NODE_ENV !== 'production' ? options.error.stack : undefined,
      };
    }

    if (env.LOG_FORMAT === 'json') {
      console.log(JSON.stringify(payload));
    } else {
      const prefix = `[${payload.timestamp}] [${level.toUpperCase()}]${payload.context ? ` [${payload.context}]` : ''}${payload.correlationId ? ` (corrId:${payload.correlationId})` : ''}:`;
      console.log(prefix, message, payload.meta || '', payload.error || '');
    }
  }

  debug(
    message: string,
    options?: { correlationId?: string; context?: string; meta?: Record<string, unknown> },
  ): void {
    this.log('debug', message, options);
  }

  info(
    message: string,
    options?: { correlationId?: string; context?: string; meta?: Record<string, unknown> },
  ): void {
    this.log('info', message, options);
  }

  warn(
    message: string,
    options?: {
      correlationId?: string;
      context?: string;
      meta?: Record<string, unknown>;
      error?: Error;
    },
  ): void {
    this.log('warn', message, options);
  }

  error(
    message: string,
    options?: {
      correlationId?: string;
      context?: string;
      meta?: Record<string, unknown>;
      error?: Error;
    },
  ): void {
    this.log('error', message, options);
  }
}

export const logger = new Logger();
