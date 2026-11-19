/**
 * Integration Test: PostgreSQL Transactional Integrity Tests
 * Executes the 8 transactional integrity checks (rollback guaranteed)
 * to verify schema constraints, GiST exclusion, maintenance limits, and protections.
 */
import { describe, it, after } from 'node:test';
import assert from 'node:assert';
import { runPostgreSqlIntegrityTests } from '../../src/backend/database/scripts/test-integrity';
import { pingDatabase, closePool } from '../../src/backend/database/pool';

describe('PostgreSQL Transactional Integrity Checks', () => {
  after(async () => {
    await closePool();
  });

  it('should execute and pass all 8 database integrity checks in rollback transaction', async () => {
    const ping = await pingDatabase();
    if (!ping.ok) {
      assert.fail(
        `Base de données indisponible : impossible de valider les 8 contraintes d'intégrité (${ping.error ?? 'erreur inconnue'})`
      );
    }

    const results = await runPostgreSqlIntegrityTests();

    assert.strictEqual(results.length, 8, `Expected 8 integrity checks, but got ${results.length}`);

    const failed = results.filter((r) => !r.passed);
    if (failed.length > 0) {
      const details = failed
        .map((f) => `- ${f.name}: ${f.observedResult} (expected: ${f.expectedBehavior})`)
        .join('\n');
      assert.fail(`One or more integrity tests failed:\n${details}`);
    }

    for (const r of results) {
      assert.strictEqual(r.passed, true, `Check "${r.name}" failed: ${r.observedResult}`);
    }
  });
});
