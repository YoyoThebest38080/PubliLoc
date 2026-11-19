import { IHealthRepository, healthRepository } from './health.repository';
import { HealthCheckResponse } from './health.types';
import { env } from '../../config/env.config';
import { logger } from '../../utils/logger';

export class HealthService {
  constructor(private repository: IHealthRepository = healthRepository) {}

  async checkHealth(correlationId?: string): Promise<HealthCheckResponse> {
    const startTime = Date.now();
    const dbResult = await this.repository.checkDatabaseHealth();

    // Mark degraded if database is unreachable or critical tables are inaccessible
    const isHealthy = dbResult.ok && (dbResult.tablesAccessible ?? true);
    const overallStatus: HealthCheckResponse['status'] = isHealthy ? 'healthy' : 'degraded';

    const memory = process.memoryUsage();
    const bytesToMb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 100) / 100;

    const response: HealthCheckResponse = {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      environment: env.NODE_ENV,
      version: '0.1.0',
      services: {
        api: {
          status: 'up',
        },
        database: {
          status: !dbResult.ok
            ? 'unreachable'
            : dbResult.tablesAccessible === false
              ? 'degraded'
              : 'up',
          latencyMs: dbResult.latencyMs,
          type: 'PostgreSQL',
          error: dbResult.error,
        },
        cache: {
          status: 'ready',
          type: env.REDIS_ENABLED ? 'Redis' : 'In-Memory (fallback)',
        },
        queue: {
          status: 'ready',
          type: env.QUEUE_ENABLED ? 'Worker Queue' : 'In-Process (fallback)',
        },
      },
      system: {
        nodeVersion: process.version,
        memoryUsageMb: {
          rss: bytesToMb(memory.rss),
          heapTotal: bytesToMb(memory.heapTotal),
          heapUsed: bytesToMb(memory.heapUsed),
        },
      },
    };

    logger.info(`Health check completed with status: ${overallStatus}`, {
      correlationId,
      context: 'HealthService',
      meta: {
        durationMs: Date.now() - startTime,
        dbStatus: response.services.database.status,
      },
    });

    return response;
  }
}

export const healthService = new HealthService();
