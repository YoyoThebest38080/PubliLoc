/**
 * Unit Test: Environment and Configuration
 * Verifies that the Zod schema properly validates defaults and environment variables.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { env, envSchema, loadEnvConfig, isDevelopment } from '../../src/backend/config/env.config';
import { getDatabaseConfig } from '../../src/backend/config/database.config';

describe('Environment & Database Configuration', () => {
  it('should load default environment variables cleanly', () => {
    assert.ok(env.APP_NAME);
    assert.strictEqual(typeof env.APP_PORT, 'number');
    assert.ok(['development', 'test', 'production'].includes(env.NODE_ENV));
  });

  it('should enforce JWT_SECRET requirement with minimum 32 characters in active env', () => {
    assert.ok(env.JWT_SECRET);
    assert.ok(
      env.JWT_SECRET.length >= 32,
      `JWT_SECRET must be >= 32 chars, got ${env.JWT_SECRET.length}`,
    );
  });

  it('should generate an ephemeral in-memory JWT_SECRET when NODE_ENV is test and JWT_SECRET is absent or short', () => {
    const configWithoutSecret = loadEnvConfig({
      ...process.env,
      NODE_ENV: 'test',
      JWT_SECRET: undefined,
    });
    assert.ok(configWithoutSecret.JWT_SECRET);
    assert.strictEqual(typeof configWithoutSecret.JWT_SECRET, 'string');
    assert.ok(configWithoutSecret.JWT_SECRET.length >= 32);

    const configWithShortSecret = loadEnvConfig({
      ...process.env,
      NODE_ENV: 'test',
      JWT_SECRET: 'trop-court-10ch',
    });
    assert.ok(configWithShortSecret.JWT_SECRET);
    assert.ok(configWithShortSecret.JWT_SECRET.length >= 32);
    assert.notStrictEqual(configWithShortSecret.JWT_SECRET, 'trop-court-10ch');
  });

  it('should strictly throw an error when JWT_SECRET is absent or shorter than 32 characters in development and production', () => {
    for (const envMode of ['development', 'production'] as const) {
      // 1. Cas : JWT_SECRET absent
      assert.throws(
        () => loadEnvConfig({ ...process.env, NODE_ENV: envMode, JWT_SECRET: undefined }),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.match(err.message, /Configuration d'environnement invalide/i);
          assert.match(err.message, /JWT_SECRET/i);
          return true;
        },
        `loadEnvConfig() doit lever une exception bloquante si JWT_SECRET est absent en mode ${envMode}`,
      );

      // 2. Cas : JWT_SECRET trop court (< 32 caractères)
      assert.throws(
        () => loadEnvConfig({ ...process.env, NODE_ENV: envMode, JWT_SECRET: 'court-8ch' }),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.match(err.message, /Configuration d'environnement invalide/i);
          assert.match(err.message, /JWT_SECRET doit comporter au moins 32 caractères/i);
          return true;
        },
        `loadEnvConfig() doit lever une exception bloquante si JWT_SECRET fait moins de 32 caractères en mode ${envMode}`,
      );
    }
  });

  it('should format database config according to PG standards', () => {
    const dbConfig = getDatabaseConfig();
    assert.ok(dbConfig.host);
    assert.strictEqual(typeof dbConfig.port, 'number');
    assert.ok(dbConfig.database);
    assert.strictEqual(typeof dbConfig.max, 'number');
    assert.strictEqual(typeof dbConfig.connectionTimeoutMillis, 'number');
  });

  it('should identify environment mode', () => {
    assert.strictEqual(typeof isDevelopment(), 'boolean');
  });
});
