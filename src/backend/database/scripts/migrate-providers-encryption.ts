/**
 * =============================================================================
 * PubliLoc — Script de Migration Idempotent : Chiffrement au Repos des Secrets
 * des Prestataires de Paiement (payment_providers) et Plateformes PDP (pdp_providers)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 *
 * Actions :
 * 1. Vérification stricte et préalable de APP_ENCRYPTION_KEY (échec explicite
 *    ENCRYPTION_KEY_MISSING / ENCRYPTION_KEY_INVALID si absente ou mal formée ;
 *    aucun stockage ou contournement silencieux en clair).
 * 2. Parcours de toutes les lignes de `payment_providers` et `pdp_providers`.
 * 3. Chiffrement AES-256-GCM (préfixe enc:v1:) uniquement des champs sensibles
 *    encore stockés en clair, en préservant la lisibilité des champs non secrets.
 * 4. Mise à jour en base et traçabilité sécurisée dans `audit_logs`.
 * 5. Idempotence stricte : les valeurs déjà préfixées par enc:v1: ou les
 *    configurations vides / sans secret ne sont jamais re-chiffrées ni réécrites.
 * =============================================================================
 */

import { query, closePool } from '../pool';
import { getEncryptionKey } from '../../utils/encryption';
import { logger } from '../../utils/logger';
import {
  SENSITIVE_FIELDS_BY_PROVIDER as PAYMENT_SENSITIVE_FIELDS,
  hasUnencryptedSensitiveFields as hasUnencryptedPaymentFields,
  encryptSensitiveConfiguration as encryptPaymentConfig,
} from '../../modules/payment-providers/payment-providers.types';
import {
  SENSITIVE_FIELDS_BY_PROVIDER as PDP_SENSITIVE_FIELDS,
  hasUnencryptedSensitiveFields as hasUnencryptedPdpFields,
  encryptSensitiveConfiguration as encryptPdpConfig,
} from '../../modules/pdp-providers/pdp-providers.types';

export interface ProviderRowToMigrate {
  id: string;
  code: string;
  libelle: string;
  configuration: Record<string, unknown> | null;
}

export interface MigratedProviderDetail {
  table: 'payment_providers' | 'pdp_providers';
  id: string;
  code: string;
  status: 'migrated' | 'already_encrypted' | 'no_secrets';
}

export interface ProvidersEncryptionMigrationResult {
  paymentProvidersScanned: number;
  paymentProvidersMigrated: number;
  pdpProvidersScanned: number;
  pdpProvidersMigrated: number;
  alreadyEncryptedCount: number;
  emptyOrNoSecretsCount: number;
  details: MigratedProviderDetail[];
}

export type MigrationQueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<{ rows: T[] }>;

export interface MigrateProvidersEncryptionOptions {
  keyOverride?: string | Buffer;
  queryFn?: MigrationQueryFn;
}

function buildSanitizedAuditConfig(
  config: Record<string, unknown>,
  sensitiveKeys: string[],
): Record<string, unknown> {
  const sanitized = { ...config };
  for (const key of sensitiveKeys) {
    if (typeof sanitized[key] === 'string' && (sanitized[key] as string).length > 0) {
      sanitized[key] = '***[MASQUÉ]***';
    }
  }
  return sanitized;
}

export async function migrateProvidersEncryption(
  options?: MigrateProvidersEncryptionOptions,
): Promise<ProvidersEncryptionMigrationResult> {
  const execQuery: MigrationQueryFn =
    options?.queryFn ||
    (<T = Record<string, unknown>>(text: string, params?: unknown[]) =>
      query(text, params) as unknown as Promise<{ rows: T[] }>);

  logger.info(
    'Démarrage de la migration de chiffrement au repos (payment_providers & pdp_providers)...',
    { context: 'migrateProvidersEncryption' },
  );

  // 1. Stratégie explicite : exiger une clé maîtresse valide dès le départ
  const masterKey = getEncryptionKey(options?.keyOverride);

  const result: ProvidersEncryptionMigrationResult = {
    paymentProvidersScanned: 0,
    paymentProvidersMigrated: 0,
    pdpProvidersScanned: 0,
    pdpProvidersMigrated: 0,
    alreadyEncryptedCount: 0,
    emptyOrNoSecretsCount: 0,
    details: [],
  };

  // 2. Parcours des prestataires de paiement
  const paymentRes = await execQuery<ProviderRowToMigrate>(
    'SELECT id, code, libelle, configuration FROM payment_providers ORDER BY code ASC;',
  );
  result.paymentProvidersScanned = paymentRes.rows.length;

  for (const row of paymentRes.rows) {
    const config =
      row.configuration &&
      typeof row.configuration === 'object' &&
      !Array.isArray(row.configuration)
        ? { ...row.configuration }
        : {};
    const sensitiveKeys = PAYMENT_SENSITIVE_FIELDS[row.code] || [];
    const hasAnyConfiguredSecret = sensitiveKeys.some(
      k => typeof config[k] === 'string' && (config[k] as string).trim() !== '',
    );

    if (!hasAnyConfiguredSecret) {
      result.emptyOrNoSecretsCount++;
      result.details.push({
        table: 'payment_providers',
        id: row.id,
        code: row.code,
        status: 'no_secrets',
      });
      continue;
    }

    if (!hasUnencryptedPaymentFields(row.code, config)) {
      result.alreadyEncryptedCount++;
      result.details.push({
        table: 'payment_providers',
        id: row.id,
        code: row.code,
        status: 'already_encrypted',
      });
      continue;
    }

    const updatedConfig = encryptPaymentConfig(row.code, config, masterKey);
    await execQuery(
      'UPDATE payment_providers SET configuration = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2;',
      [JSON.stringify(updatedConfig), row.id],
    );

    result.paymentProvidersMigrated++;
    result.details.push({
      table: 'payment_providers',
      id: row.id,
      code: row.code,
      status: 'migrated',
    });

    try {
      await execQuery(
        `INSERT INTO audit_logs (
           action, entite_type, entite_id, user_id, details, ip_address, user_agent
         ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
        [
          'ACTION_SYSTEME',
          'CONFIGURATION',
          row.id,
          null,
          JSON.stringify({
            action: 'MIGRATE_PAYMENT_PROVIDER_ENCRYPTION',
            status: 'SUCCESS',
            providerCode: row.code,
            newFormat: 'enc:v1',
            sanitizedConfig: buildSanitizedAuditConfig(updatedConfig, sensitiveKeys),
          }),
          '127.0.0.1',
          'Migration CLI (migrate-providers-encryption)',
        ],
      );
    } catch (auditErr) {
      logger.warn('Avertissement : échec non-bloquant de l’audit log de migration paiement', {
        context: 'migrateProvidersEncryption',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }
  }

  // 3. Parcours des plateformes PDP / PPF
  const pdpRes = await execQuery<ProviderRowToMigrate>(
    'SELECT id, code, libelle, configuration FROM pdp_providers ORDER BY code ASC;',
  );
  result.pdpProvidersScanned = pdpRes.rows.length;

  for (const row of pdpRes.rows) {
    const config =
      row.configuration &&
      typeof row.configuration === 'object' &&
      !Array.isArray(row.configuration)
        ? { ...row.configuration }
        : {};
    const sensitiveKeys = PDP_SENSITIVE_FIELDS[row.code] || [];
    const hasAnyConfiguredSecret = sensitiveKeys.some(
      k => typeof config[k] === 'string' && (config[k] as string).trim() !== '',
    );

    if (!hasAnyConfiguredSecret) {
      result.emptyOrNoSecretsCount++;
      result.details.push({
        table: 'pdp_providers',
        id: row.id,
        code: row.code,
        status: 'no_secrets',
      });
      continue;
    }

    if (!hasUnencryptedPdpFields(row.code, config)) {
      result.alreadyEncryptedCount++;
      result.details.push({
        table: 'pdp_providers',
        id: row.id,
        code: row.code,
        status: 'already_encrypted',
      });
      continue;
    }

    const updatedConfig = encryptPdpConfig(row.code, config, masterKey);
    await execQuery(
      'UPDATE pdp_providers SET configuration = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2;',
      [JSON.stringify(updatedConfig), row.id],
    );

    result.pdpProvidersMigrated++;
    result.details.push({
      table: 'pdp_providers',
      id: row.id,
      code: row.code,
      status: 'migrated',
    });

    try {
      await execQuery(
        `INSERT INTO audit_logs (
           action, entite_type, entite_id, user_id, details, ip_address, user_agent
         ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
        [
          'ACTION_SYSTEME',
          'CONFIGURATION',
          row.id,
          null,
          JSON.stringify({
            action: 'MIGRATE_PDP_PROVIDER_ENCRYPTION',
            status: 'SUCCESS',
            providerCode: row.code,
            newFormat: 'enc:v1',
            sanitizedConfig: buildSanitizedAuditConfig(updatedConfig, sensitiveKeys),
          }),
          '127.0.0.1',
          'Migration CLI (migrate-providers-encryption)',
        ],
      );
    } catch (auditErr) {
      logger.warn('Avertissement : échec non-bloquant de l’audit log de migration PDP', {
        context: 'migrateProvidersEncryption',
        error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
      });
    }
  }

  logger.info('Migration de chiffrement au repos des prestataires terminée', {
    context: 'migrateProvidersEncryption',
    meta: {
      paymentProvidersScanned: result.paymentProvidersScanned,
      paymentProvidersMigrated: result.paymentProvidersMigrated,
      pdpProvidersScanned: result.pdpProvidersScanned,
      pdpProvidersMigrated: result.pdpProvidersMigrated,
      alreadyEncryptedCount: result.alreadyEncryptedCount,
      emptyOrNoSecretsCount: result.emptyOrNoSecretsCount,
    },
  });

  return result;
}

// Exécution directe en ligne de commande
if (process.argv[1] && process.argv[1].endsWith('migrate-providers-encryption.ts')) {
  migrateProvidersEncryption()
    .then(res => {
      console.log(
        `[PubliLoc Migration] Terminé : ${res.paymentProvidersMigrated}/${res.paymentProvidersScanned} payment_providers migré(s), ` +
          `${res.pdpProvidersMigrated}/${res.pdpProvidersScanned} pdp_providers migré(s), ` +
          `${res.alreadyEncryptedCount} déjà chiffré(s).`,
      );
      process.exit(0);
    })
    .catch(err => {
      console.error('[PubliLoc Migration Error]', err);
      process.exit(1);
    })
    .finally(async () => {
      await closePool();
    });
}
