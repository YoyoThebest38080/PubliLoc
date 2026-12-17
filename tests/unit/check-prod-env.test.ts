import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { formatProdEnvReport, validateProdEnv } from '../../scripts/check-prod-env';

function buildValidProdEnv(
  overrides: Record<string, string | undefined> = {}
): Record<string, string | undefined> {
  return {
    NODE_ENV: 'production',
    APP_URL: 'https://salles.mairie-exemple.fr',
    PGHOST: 'pg-prod.interne.local',
    PGPORT: '5432',
    PGDATABASE: 'publiloc_prod',
    PGUSER: 'publiloc_app',
    PGPASSWORD: 'Fictif-Pg-Password-2026-Strong!',
    PGSSL: 'true',
    JWT_SECRET: 'jwt-super-secret-prod-fictif-minimum-32-chars-ok',
    APP_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    CRON_SECRET: 'cron-secret-fictif-2026-very-strong-token',
    STORAGE_PROVIDER: 'local',
    LOCAL_STORAGE_DIR: '/var/lib/publiloc/documents',
    ...overrides,
  };
}

describe('scripts/check-prod-env', () => {
  it('valide une configuration de production complète (stockage local)', () => {
    const result = validateProdEnv(buildValidProdEnv());
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
  });

  it('valide une configuration de production complète (stockage GCS + socket Unix PostgreSQL)', () => {
    const result = validateProdEnv(
      buildValidProdEnv({
        PGHOST: '/cloudsql/projet-exemple:europe-west1:publiloc-pg',
        PGSSL: 'false',
        STORAGE_PROVIDER: 'gcs',
        LOCAL_STORAGE_DIR: undefined,
        GCS_BUCKET_NAME: 'publiloc-docs-prod',
        GCS_PROJECT_ID: 'commune-exemple-prod',
        APP_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
      })
    );
    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, []);
  });

  it('échoue si des variables obligatoires sont absentes', () => {
    const result = validateProdEnv({});
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('NODE_ENV')));
    assert.ok(result.errors.some((e) => e.includes('APP_URL')));
    assert.ok(result.errors.some((e) => e.includes('PGHOST')));
    assert.ok(result.errors.some((e) => e.includes('PGPASSWORD')));
    assert.ok(result.errors.some((e) => e.includes('JWT_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('APP_ENCRYPTION_KEY')));
    assert.ok(result.errors.some((e) => e.includes('CRON_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('STORAGE_PROVIDER')));
  });

  it('refuse les valeurs d’exemple connues issues de .env.example', () => {
    const result = validateProdEnv(
      buildValidProdEnv({
        APP_URL: 'MY_APP_URL',
        PGPASSWORD: 'change_me_in_production',
        GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
        APP_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        JWT_SECRET: 'change_me_jwt_secret_that_looks_long_enough_but_placeholder',
        CRON_SECRET: 'change_me_cron_secret_token',
      })
    );
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('APP_URL')));
    assert.ok(result.errors.some((e) => e.includes('PGPASSWORD')));
    assert.ok(result.errors.some((e) => e.includes('GEMINI_API_KEY')));
    assert.ok(result.errors.some((e) => e.includes('APP_ENCRYPTION_KEY')));
    assert.ok(result.errors.some((e) => e.includes('JWT_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('CRON_SECRET')));
  });

  it('refuse un APP_URL non HTTPS ou localhost, un PGSSL désactivé sur TCP et des clés trop courtes', () => {
    const result = validateProdEnv(
      buildValidProdEnv({
        APP_URL: 'http://salles.mairie-exemple.fr',
        PGSSL: 'false',
        JWT_SECRET: 'trop-court',
        APP_ENCRYPTION_KEY: 'cle-invalide',
        CRON_SECRET: 'court',
        STORAGE_PROVIDER: 'gcs',
        GCS_BUCKET_NAME: '',
        GCS_PROJECT_ID: '',
      })
    );
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('HTTPS')));
    assert.ok(result.errors.some((e) => e.includes('PGSSL')));
    assert.ok(result.errors.some((e) => e.includes('JWT_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('APP_ENCRYPTION_KEY')));
    assert.ok(result.errors.some((e) => e.includes('CRON_SECRET')));
    assert.ok(result.errors.some((e) => e.includes('GCS_BUCKET_NAME')));
    assert.ok(result.errors.some((e) => e.includes('GCS_PROJECT_ID')));
  });

  it('refuse ENABLE_QUICK_LOGIN=true en production', () => {
    const result = validateProdEnv(
      buildValidProdEnv({
        ENABLE_QUICK_LOGIN: 'true',
      })
    );
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('ENABLE_QUICK_LOGIN')));
  });

  it('n’affiche jamais les valeurs des secrets dans le rapport ni en sortie CLI', () => {
    const secretJwt = 'SECRET_JWT_ULTRA_CONFIDENTIEL_DO_NOT_LEAK_123456789';
    const secretEnc = '0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0';
    const secretCron = 'SECRET_CRON_DO_NOT_LEAK_987654321';
    const secretPg = 'change_me_in_production_SECRET_PG_XYZ';
    const secretGemini = 'MY_GEMINI_API_KEY_LEAK_GUARD';

    // Cas invalide contenant plusieurs secrets sensibles
    const invalidEnv = buildValidProdEnv({
      NODE_ENV: 'development',
      JWT_SECRET: 'too_short_SECRET_JWT_LEAK_GUARD',
      APP_ENCRYPTION_KEY: 'bad_SECRET_ENC_LEAK_GUARD',
      CRON_SECRET: 'bad_SECRET_CRON_LEAK_GUARD',
      PGPASSWORD: secretPg,
      GEMINI_API_KEY: secretGemini,
    });

    const report = formatProdEnvReport(validateProdEnv(invalidEnv));
    for (const sentinel of [
      'too_short_SECRET_JWT_LEAK_GUARD',
      'bad_SECRET_ENC_LEAK_GUARD',
      'bad_SECRET_CRON_LEAK_GUARD',
      secretPg,
      secretGemini,
    ]) {
      assert.equal(report.includes(sentinel), false, `Fuite détectée pour ${sentinel}`);
    }

    // Exécution réelle du script CLI en cas valide et invalide
    const scriptPath = path.resolve(process.cwd(), 'scripts/check-prod-env.ts');
    const validProc = spawnSync('npx', ['tsx', scriptPath], {
      env: {
        ...buildValidProdEnv({
          JWT_SECRET: secretJwt,
          APP_ENCRYPTION_KEY: secretEnc,
          CRON_SECRET: secretCron,
        }),
        PATH: process.env.PATH,
        NODE_ENV: 'production',
      },
      encoding: 'utf8',
    });

    assert.equal(validProc.status, 0);
    const validOutput = `${validProc.stdout}\n${validProc.stderr}`;
    assert.equal(validOutput.includes(secretJwt), false);
    assert.equal(validOutput.includes(secretEnc), false);
    assert.equal(validOutput.includes(secretCron), false);

    const invalidProc = spawnSync('npx', ['tsx', scriptPath], {
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'development',
        PGPASSWORD: secretPg,
      },
      encoding: 'utf8',
    });

    assert.notEqual(invalidProc.status, 0);
    const invalidOutput = `${invalidProc.stdout}\n${invalidProc.stderr}`;
    assert.equal(invalidOutput.includes(secretPg), false);
  });
});
