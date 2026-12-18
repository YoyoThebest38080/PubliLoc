/**
 * Unit Test: Automated Integration Test Suites Registration Check
 * Ensures no test in tests/integration/ is omitted from package.json scripts.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { verifyTestSuitesRegistration } from '../../scripts/verify-test-suites';

describe('Test Suites Registration & Completeness', () => {
  it('should ensure all integration test files are explicitly registered in package.json', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const result = verifyTestSuitesRegistration(rootDir);

    if (!result.valid) {
      assert.fail(
        `Des suites d'intégration ne sont pas enregistrées dans package.json :\n${result.errors.join(
          '\n',
        )}`,
      );
    }

    assert.strictEqual(result.valid, true);
    assert.ok(
      result.registeredInTest >= 19,
      `Au moins 19 suites d'intégration doivent être enregistrées dans 'test' (trouvé : ${result.registeredInTest})`,
    );
    assert.strictEqual(
      result.totalIntegrationTests,
      result.registeredInTest + 1,
      'Le nombre total de suites doit correspondre aux suites enregistrées dans test + 1 isolée (database-integrity.test.ts)',
    );
  });
});
