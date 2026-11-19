/**
 * Unit Test: HealthService
 * Uses a mock repository to verify service business logic in isolation.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { HealthService } from '../../src/backend/modules/health/health.service';
import { IHealthRepository } from '../../src/backend/modules/health/health.repository';

describe('HealthService Unit Tests', () => {
  it('should return healthy status when database is reachable', async () => {
    const mockRepo: IHealthRepository = {
      checkDatabaseHealth: async () => ({ ok: true, latencyMs: 5 }),
    };

    const service = new HealthService(mockRepo);
    const result = await service.checkHealth('test-correlation-id');

    assert.strictEqual(result.status, 'healthy');
    assert.strictEqual(result.services.api.status, 'up');
    assert.strictEqual(result.services.database.status, 'up');
    assert.strictEqual(result.services.database.latencyMs, 5);
    assert.ok(result.system.nodeVersion);
  });

  it('should return degraded status when database is unreachable during boot', async () => {
    const mockRepo: IHealthRepository = {
      checkDatabaseHealth: async () => ({ ok: false, error: 'Connection refused' }),
    };

    const service = new HealthService(mockRepo);
    const result = await service.checkHealth('test-correlation-id');

    assert.strictEqual(result.status, 'degraded');
    assert.strictEqual(result.services.database.status, 'unreachable');
    assert.strictEqual(result.services.database.error, 'Connection refused');
  });

  it('should return degraded status when database is reachable but core tables are inaccessible', async () => {
    const mockRepo: IHealthRepository = {
      checkDatabaseHealth: async () => ({
        ok: true,
        latencyMs: 12,
        tablesAccessible: false,
        error: 'Table commune_config inaccessible: relation "commune_config" does not exist',
      }),
    };

    const service = new HealthService(mockRepo);
    const result = await service.checkHealth('test-correlation-id');

    assert.strictEqual(result.status, 'degraded');
    assert.strictEqual(result.services.database.status, 'degraded');
    assert.strictEqual(
      result.services.database.error,
      'Table commune_config inaccessible: relation "commune_config" does not exist',
    );
  });
});
