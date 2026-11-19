/**
 * Verification Script: Automated Test Suites Registration Check
 * Ensures all integration test files in tests/integration/ are explicitly
 * registered in package.json (either in 'test' or in 'test:integrity').
 * Prevents silent omissions when new integration tests are added.
 */
import fs from 'node:fs';
import path from 'node:path';

interface VerificationResult {
  valid: boolean;
  errors: string[];
  totalIntegrationTests: number;
  registeredInTest: number;
}

export function verifyTestSuitesRegistration(rootDir: string = process.cwd()): VerificationResult {
  const packageJsonPath = path.join(rootDir, 'package.json');
  const integrationDir = path.join(rootDir, 'tests', 'integration');

  if (!fs.existsSync(packageJsonPath)) {
    return {
      valid: false,
      errors: [`package.json introuvable au chemin : ${packageJsonPath}`],
      totalIntegrationTests: 0,
      registeredInTest: 0,
    };
  }

  if (!fs.existsSync(integrationDir)) {
    return {
      valid: false,
      errors: [`Répertoire tests/integration introuvable : ${integrationDir}`],
      totalIntegrationTests: 0,
      registeredInTest: 0,
    };
  }

  const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  const testScript: string = packageJson.scripts?.test || '';
  const testIntegrityScript: string = packageJson.scripts?.['test:integrity'] || '';

  const integrationFiles = fs
    .readdirSync(integrationDir)
    .filter((file) => file.endsWith('.test.ts'));

  const errors: string[] = [];
  let registeredInTestCount = 0;

  for (const file of integrationFiles) {
    const relativePath = `tests/integration/${file}`;

    // database-integrity.test.ts must stay isolated in test:integrity
    if (file === 'database-integrity.test.ts') {
      if (!testIntegrityScript.includes(relativePath)) {
        errors.push(
          `Le fichier isolé '${relativePath}' doit être référencé dans le script 'test:integrity' de package.json.`
        );
      }
      if (testScript.includes(relativePath)) {
        errors.push(
          `Le fichier isolé '${relativePath}' ne doit PAS être référencé dans le script 'test' standard de package.json afin de préserver son isolation transactionnelle.`
        );
      }
    } else {
      // All other integration tests must be registered in the test script
      if (!testScript.includes(relativePath)) {
        errors.push(
          `Suite d'intégration non enregistrée : '${relativePath}' existe sur le disque mais n'est pas référencée dans le script 'test' de package.json.`
        );
      } else {
        registeredInTestCount++;
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    totalIntegrationTests: integrationFiles.length,
    registeredInTest: registeredInTestCount,
  };
}

// Run CLI directly if invoked as main script
if (process.argv[1] && process.argv[1].endsWith('verify-test-suites.ts')) {
  const result = verifyTestSuitesRegistration();

  if (!result.valid) {
    console.error('❌ Erreur de complétude des suites de tests dans package.json :');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  } else {
    console.log(
      `✅ Complétude des suites de tests vérifiée avec succès : ${result.registeredInTest} suites d'intégration enregistrées dans 'test', 1 suite isolée dans 'test:integrity' (total : ${result.totalIntegrationTests}).`
    );
    process.exit(0);
  }
}
