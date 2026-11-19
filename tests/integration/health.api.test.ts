/**
 * Integration Test: Health API Endpoint
 * Verifies that the HealthController interacts with NextRequest and produces standard envelopes.
 */
import { describe, it, after } from 'node:test';
import assert from 'node:assert';
import { NextRequest } from 'next/server';
import { healthController } from '../../src/backend/modules/health/health.controller';
import { CORRELATION_HEADER } from '../../src/backend/middlewares/correlation.middleware';
import { closePool } from '../../src/backend/database/pool';

describe('Health API Integration Tests', () => {
  after(async () => {
    await closePool();
  });
  it('should process request and attach correlation header in response', async () => {
    const req = new NextRequest('http://localhost:3000/api/health', {
      headers: {
        'x-correlation-id': 'custom-cid-12345',
      },
    });

    const response = await healthController.getHealth(req);
    assert.strictEqual(response.headers.get(CORRELATION_HEADER), 'custom-cid-12345');

    const body = await response.json();
    assert.strictEqual(body.success, true);
    assert.ok(body.data);
    assert.ok(body.data.services.api);
    assert.strictEqual(body.data.services.api.status, 'up');
  });

  it('should generate a correlation ID if missing from request', async () => {
    const req = new NextRequest('http://localhost:3000/api/health');
    const response = await healthController.getHealth(req);

    const correlationId = response.headers.get(CORRELATION_HEADER);
    assert.ok(correlationId);
    assert.strictEqual(typeof correlationId, 'string');
    assert.ok(correlationId.length > 0);
  });
});
