import { runAllMigrations, verifyDatabaseState } from '../migrator';
import { runPostgreSqlIntegrityTests } from './test-integrity';
import { closePool, pingDatabase } from '../pool';
import { env } from '../../config/env.config';

async function main() {
  console.log('--- PUBLILOC DATABASE MIGRATION CLI ---');
  console.log(`Environment: ${env.NODE_ENV}`);
  console.log(`Target host: ${env.PGHOST}:${env.PGPORT}`);
  console.log(`Target database: ${env.PGDATABASE}`);

  // 1. Ping database
  console.log('\n[1/4] Checking PostgreSQL connection...');
  const ping = await pingDatabase();
  if (!ping.ok) {
    console.error(`PostgreSQL connection failed: ${ping.error}`);
    console.error('Please configure valid PG credentials or provision the database instance.');
    process.exit(1);
  }
  console.log(`Connection successful (latency: ${ping.latencyMs}ms)`);

  // 2. Execute migrations
  console.log('\n[2/4] Executing database migrations sequentially...');
  const results = await runAllMigrations();
  for (const r of results) {
    if (!r.success) {
      console.error(`Migration ${r.version} (${r.name}) failed: ${r.error}`);
      process.exit(1);
    }
    console.log(
      `  ✓ Migration ${r.version} (${r.name}): OK (Already executed: ${r.alreadyExecuted}, duration: ${r.durationMs}ms)`,
    );
  }

  // 3. Verify state
  console.log('\n[3/4] Verifying created database state...');
  const state = await verifyDatabaseState();
  console.log(
    `Business tables created: ${state.tablesCount} (Expected: >= 28, currently: 30 with billing & payment config)`,
  );
  console.log(`Roles: ${state.rolesCount} (Expected: 3)`);
  console.log(`Themes: ${state.themesCount} (Expected: 8)`);
  console.log(
    `Commune config initialized: ${state.hasCommuneConfig} (Active theme: ${state.activeThemeId})`,
  );

  // 4. Run integrity tests
  console.log('\n[4/4] Running isolated integrity tests (transactional with rollback)...');
  const tests = await runPostgreSqlIntegrityTests();
  let allPassed = true;
  for (const t of tests) {
    const status = t.passed ? 'PASS' : 'FAIL';
    console.log(`  [${status}] ${t.name} -> ${t.observedResult}`);
    if (!t.passed) allPassed = false;
  }

  await closePool();

  if (allPassed && state.tablesCount >= 28) {
    console.log('\nSUCCESS: Database migration and integrity checks fully validated.');
    process.exit(0);
  } else {
    console.error('\nFAILURE: One or more validation checks failed.');
    process.exit(1);
  }
}

main().catch(async err => {
  console.error('Unhandled migration error:', err);
  await closePool();
  process.exit(1);
});
