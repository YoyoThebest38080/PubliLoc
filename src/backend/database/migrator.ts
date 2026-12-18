import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getPool } from './pool';
import { logger } from '../utils/logger';

export interface MigrationRecord {
  id: number;
  version: string;
  name: string;
  checksum: string;
  executed_at: Date;
  execution_time_ms: number;
}

export interface MigrationResult {
  success: boolean;
  version: string;
  name: string;
  alreadyExecuted: boolean;
  durationMs: number;
  error?: string;
}

/**
 * Ensures the technical schema_migrations table exists before running migrations.
 */
export async function ensureMigrationTable(): Promise<void> {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      version VARCHAR(50) NOT NULL UNIQUE,
      name VARCHAR(255) NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      executed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      execution_time_ms INT NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_schema_migrations_version ON schema_migrations(version);
  `);
}

/**
 * Checks if a migration version has already been executed.
 */
export async function isMigrationExecuted(version: string): Promise<boolean> {
  const pool = getPool();
  const res = await pool.query<{ count: string }>(
    'SELECT COUNT(*) as count FROM schema_migrations WHERE version = $1',
    [version],
  );
  return parseInt(res.rows[0]?.count || '0', 10) > 0;
}

/**
 * Computes sha256 checksum of migration SQL string.
 */
export function computeChecksum(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Runs a specific SQL migration file transactionally.
 */
export async function runMigrationFile(
  filePath: string,
  version: string,
  name: string,
): Promise<MigrationResult> {
  const startTime = Date.now();
  await ensureMigrationTable();

  const executed = await isMigrationExecuted(version);
  if (executed) {
    logger.info(`Migration ${version} (${name}) already executed, skipping.`, {
      context: 'DatabaseMigrator',
      meta: { version, name },
    });
    return {
      success: true,
      version,
      name,
      alreadyExecuted: true,
      durationMs: Date.now() - startTime,
    };
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const checksum = computeChecksum(content);

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    logger.info(`Executing migration ${version}: ${name}...`, {
      context: 'DatabaseMigrator',
      meta: { version, name, checksum },
    });

    await client.query(content);

    const durationMs = Date.now() - startTime;
    await client.query(
      `INSERT INTO schema_migrations (version, name, checksum, execution_time_ms)
       VALUES ($1, $2, $3, $4)`,
      [version, name, checksum, durationMs],
    );

    await client.query('COMMIT');

    logger.info(`Migration ${version} (${name}) successfully completed in ${durationMs}ms`, {
      context: 'DatabaseMigrator',
      meta: { version, durationMs },
    });

    return {
      success: true,
      version,
      name,
      alreadyExecuted: false,
      durationMs,
    };
  } catch (error: unknown) {
    await client.query('ROLLBACK');
    const errMessage = error instanceof Error ? error.message : String(error);
    logger.error(`Migration ${version} (${name}) failed and rolled back`, {
      context: 'DatabaseMigrator',
      error: error instanceof Error ? error : new Error(errMessage),
      meta: { version, name },
    });
    return {
      success: false,
      version,
      name,
      alreadyExecuted: false,
      durationMs: Date.now() - startTime,
      error: errMessage,
    };
  } finally {
    client.release();
  }
}

/**
 * Runs 001_initial_schema.sql specifically.
 */
export async function runInitialMigration(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/001_initial_schema.sql',
  );
  return runMigrationFile(migrationPath, '001', '001_initial_schema');
}

/**
 * Runs 002_add_must_change_password.sql specifically.
 */
export async function runMigration002(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/002_add_must_change_password.sql',
  );
  return runMigrationFile(migrationPath, '002', '002_add_must_change_password');
}

/**
 * Runs 003_add_reservation_reference_sequence.sql specifically.
 */
export async function runMigration003(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/003_add_reservation_reference_sequence.sql',
  );
  return runMigrationFile(migrationPath, '003', '003_add_reservation_reference_sequence');
}

/**
 * Runs 004_add_invoice_reference_sequence.sql specifically.
 */
export async function runMigration004(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/004_add_invoice_reference_sequence.sql',
  );
  return runMigrationFile(migrationPath, '004', '004_add_invoice_reference_sequence');
}

/**
 * Runs 005_add_billing_payment_config.sql specifically.
 */
export async function runMigration005(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/005_add_billing_payment_config.sql',
  );
  return runMigrationFile(migrationPath, '005', '005_add_billing_payment_config');
}

/**
 * Runs 006_add_validation_formelle_method.sql specifically.
 */
export async function runMigration006(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/006_add_validation_formelle_method.sql',
  );
  return runMigrationFile(migrationPath, '006', '006_add_validation_formelle_method');
}

/**
 * Runs 007_add_notification_config.sql specifically.
 */
export async function runMigration007(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/007_add_notification_config.sql',
  );
  return runMigrationFile(migrationPath, '007', '007_add_notification_config');
}

/**
 * Runs 008_add_new_themes.sql specifically.
 */
export async function runMigration008(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/008_add_new_themes.sql',
  );
  return runMigrationFile(migrationPath, '008', '008_add_new_themes');
}

/**
 * Runs 009_sync_themes_and_custom_support.sql specifically.
 */
export async function runMigration009(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/009_sync_themes_and_custom_support.sql',
  );
  return runMigrationFile(migrationPath, '009', '009_sync_themes_and_custom_support');
}

/**
 * Runs 010_add_etats_des_lieux.sql specifically.
 */
export async function runMigration010(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/010_add_etats_des_lieux.sql',
  );
  return runMigrationFile(migrationPath, '010', '010_add_etats_des_lieux');
}

/**
 * Runs 011_add_rappel_j7_envoye_at.sql specifically.
 */
export async function runMigration011(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/011_add_rappel_j7_envoye_at.sql',
  );
  return runMigrationFile(migrationPath, '011', '011_add_rappel_j7_envoye_at');
}

/**
 * Runs 012_add_room_coordinates.sql specifically.
 */
export async function runMigration012(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/012_add_room_coordinates.sql',
  );
  return runMigrationFile(migrationPath, '012', '012_add_room_coordinates');
}

/**
 * Migration 013: Add dedicated OSM tile cache table.
 */
export async function runMigration013(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/013_add_osm_tile_cache.sql',
  );
  return runMigrationFile(migrationPath, '013', '013_add_osm_tile_cache');
}

/**
 * Migration 014: Support and optimize technical tasks.
 */
export async function runMigration014(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/014_support_technical_tasks.sql',
  );
  return runMigrationFile(migrationPath, '014', '014_support_technical_tasks');
}

/**
 * Migration 015: Add payment providers (PayPal, Stripe, Payplug, Adyen, Mollie).
 */
export async function runMigration015(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/015_add_payment_providers.sql',
  );
  return runMigrationFile(migrationPath, '015', '015_add_payment_providers');
}

/**
 * Migration 016: Add signature OTP sessions table.
 */
export async function runMigration016(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/016_add_signature_otp_sessions.sql',
  );
  return runMigrationFile(migrationPath, '016', '016_add_signature_otp_sessions');
}

/**
 * Migration 017: Add commune_config opening hours and legal pages.
 */
export async function runMigration017(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/017_add_commune_config_horaires_and_legal_pages.sql',
  );
  return runMigrationFile(migrationPath, '017', '017_add_commune_config_horaires_and_legal_pages');
}

/**
 * Migration 018: Add PDP providers catalogue (Chorus Pro, Seres, Pennylane, Tiime, Sellsy, Indy, Odoo).
 */
export async function runMigration018(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/018_add_pdp_providers.sql',
  );
  return runMigrationFile(migrationPath, '018', '018_add_pdp_providers');
}

/**
 * Migration 019: Add session revocations table (auth_revocations).
 */
export async function runMigration019(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/019_add_session_revocations.sql',
  );
  return runMigrationFile(migrationPath, '019', '019_add_session_revocations');
}

/**
 * Migration 020: Add user MFA columns (mfa_enabled, mfa_secret, mfa_backup_codes, mfa_enrolled_at).
 */
export async function runMigration020(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/020_add_user_mfa.sql',
  );
  return runMigrationFile(migrationPath, '020', '020_add_user_mfa');
}

/**
 * Migration 021: Add reservation series and recurring reservations.
 */
export async function runMigration021(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/021_add_reservation_series.sql',
  );
  return runMigrationFile(migrationPath, '021', '021_add_reservation_series');
}

/**
 * Migration 022: Add payfip transactions table.
 */
export async function runMigration022(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/022_add_payfip_transactions.sql',
  );
  return runMigrationFile(migrationPath, '022', '022_add_payfip_transactions');
}

/**
 * Migration 023: Add Chorus Pro transmissions table and invoice tracking columns.
 */
export async function runMigration023(): Promise<MigrationResult> {
  const migrationPath = path.resolve(
    process.cwd(),
    'src/backend/database/migrations/023_add_chorus_pro_transmissions.sql',
  );
  return runMigrationFile(migrationPath, '023', '023_add_chorus_pro_transmissions');
}

/**
 * Runs all database migrations in sequential order.
 */
export async function runAllMigrations(): Promise<MigrationResult[]> {
  const r1 = await runInitialMigration();
  const r2 = await runMigration002();
  const r3 = await runMigration003();
  const r4 = await runMigration004();
  const r5 = await runMigration005();
  const r6 = await runMigration006();
  const r7 = await runMigration007();
  const r8 = await runMigration008();
  const r9 = await runMigration009();
  const r10 = await runMigration010();
  const r11 = await runMigration011();
  const r12 = await runMigration012();
  const r13 = await runMigration013();
  const r14 = await runMigration014();
  const r15 = await runMigration015();
  const r16 = await runMigration016();
  const r17 = await runMigration017();
  const r18 = await runMigration018();
  const r19 = await runMigration019();
  const r20 = await runMigration020();
  const r21 = await runMigration021();
  const r22 = await runMigration022();
  const r23 = await runMigration023();
  return [
    r1,
    r2,
    r3,
    r4,
    r5,
    r6,
    r7,
    r8,
    r9,
    r10,
    r11,
    r12,
    r13,
    r14,
    r15,
    r16,
    r17,
    r18,
    r19,
    r20,
    r21,
    r22,
    r23,
  ];
}

/**
 * Verification helper to audit table counts, roles, themes, and configuration.
 */
export async function verifyDatabaseState(): Promise<{
  tablesCount: number;
  tables: string[];
  rolesCount: number;
  themesCount: number;
  hasCommuneConfig: boolean;
  activeThemeId: string | null;
}> {
  const pool = getPool();

  // Get all user tables in public schema except schema_migrations
  const tablesRes = await pool.query<{ table_name: string }>(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
      AND table_name != 'schema_migrations'
    ORDER BY table_name ASC
  `);

  const tables = tablesRes.rows.map(r => r.table_name);

  // Get roles count
  const rolesRes = await pool.query<{ count: string }>('SELECT COUNT(*) as count FROM roles');

  // Get themes count
  const themesRes = await pool.query<{ count: string }>('SELECT COUNT(*) as count FROM themes');

  // Get commune_config
  const configRes = await pool.query<{ id: number; active_theme_id: string }>(
    'SELECT id, active_theme_id FROM commune_config WHERE id = 1',
  );

  return {
    tablesCount: tables.length,
    tables,
    rolesCount: parseInt(rolesRes.rows[0]?.count || '0', 10),
    themesCount: parseInt(themesRes.rows[0]?.count || '0', 10),
    hasCommuneConfig: configRes.rows.length === 1,
    activeThemeId: configRes.rows[0]?.active_theme_id || null,
  };
}
