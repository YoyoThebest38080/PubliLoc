/**
 * =============================================================================
 * PubliLoc — Script de Migration : Chiffrement du Mot de Passe SMTP au Repos
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 *
 * Ce script permet de migrer les installations existantes dont le mot de passe
 * SMTP serait actuellement stocké en clair dans la colonne JSONB `commune_config.notification_config`.
 *
 * Actions :
 * 1. Vérification de la disponibilité de la clé maîtresse APP_ENCRYPTION_KEY
 * 2. Lecture de la ligne unique commune_config (id = 1)
 * 3. Chiffrement AES-256-GCM si un mot de passe en clair non préfixé par enc:v1: est détecté
 * 4. Mise à jour transactionnelle et traçabilité dans audit_logs
 * 5. Idempotence : ne modifie rien si déjà chiffré ou si aucun mot de passe n'est configuré
 * =============================================================================
 */

import { query, closePool } from '../pool';
import { encryptSecret, isEncrypted } from '../../utils/encryption';
import { logger } from '../../utils/logger';

export interface MigrationResult {
  migrated: boolean;
  message: string;
  previousFormat?: 'plaintext' | 'already_encrypted' | 'none';
}

export async function migrateSmtpPasswordEncryption(): Promise<MigrationResult> {
  logger.info('Démarrage de la vérification/migration du mot de passe SMTP au repos...', {
    context: 'migrateSmtpPasswordEncryption',
  });

  const res = await query<{
    id: number;
    notification_provider: string | null;
    notification_config: Record<string, unknown> | null;
  }>(
    'SELECT id, notification_provider, notification_config FROM commune_config WHERE id = 1 LIMIT 1;',
  );

  if (res.rows.length === 0) {
    const msg = 'Ligne commune_config introuvable (id = 1). Aucune migration effectuée.';
    logger.warn(msg, { context: 'migrateSmtpPasswordEncryption' });
    return { migrated: false, message: msg, previousFormat: 'none' };
  }

  const row = res.rows[0];
  const config =
    row.notification_config &&
    typeof row.notification_config === 'object' &&
    !Array.isArray(row.notification_config)
      ? { ...row.notification_config }
      : {};

  const rawPassword =
    typeof config.password === 'string'
      ? config.password.trim()
      : typeof config.pass === 'string'
        ? config.pass.trim()
        : undefined;

  if (!rawPassword) {
    const msg =
      'Aucun mot de passe SMTP configuré dans commune_config.notification_config. Aucune action requise.';
    logger.info(msg, { context: 'migrateSmtpPasswordEncryption' });
    return { migrated: false, message: msg, previousFormat: 'none' };
  }

  if (isEncrypted(rawPassword)) {
    const msg =
      'Le mot de passe SMTP est déjà chiffré au repos au format enc:v1:. Aucune modification nécessaire.';
    logger.info(msg, { context: 'migrateSmtpPasswordEncryption' });
    return { migrated: false, message: msg, previousFormat: 'already_encrypted' };
  }

  // Chiffrement du mot de passe en clair détecté
  const encryptedPassword = encryptSecret(rawPassword);
  const updatedConfig: Record<string, unknown> = {
    ...config,
    password: encryptedPassword,
  };
  if ('pass' in updatedConfig) {
    delete updatedConfig.pass;
  }

  await query(
    'UPDATE commune_config SET notification_config = $1, updated_at = CURRENT_TIMESTAMP WHERE id = 1;',
    [JSON.stringify(updatedConfig)],
  );

  // Enregistrement dans les logs d'audit
  try {
    await query(
      `INSERT INTO audit_logs (
         action, entite_type, entite_id, user_id, details, ip_address, user_agent
       ) VALUES ($1, $2, $3, $4, $5, $6, $7);`,
      [
        'ACTION_SYSTEME',
        'CONFIGURATION',
        '1',
        null,
        JSON.stringify({
          action: 'MIGRATE_SMTP_PASSWORD_ENCRYPTION',
          status: 'SUCCESS',
          reason: 'Chiffrement préventif du mot de passe SMTP au repos avec AES-256-GCM',
          previousFormat: 'plaintext',
          newFormat: 'enc:v1',
          sanitizedConfig: {
            ...updatedConfig,
            password: '***[MASQUÉ]***',
          },
        }),
        '127.0.0.1',
        'Migration CLI (migrate-smtp-password-encryption)',
      ],
    );
  } catch (auditErr) {
    logger.warn('Avertissement : échec non-bloquant de l’audit log de migration', {
      context: 'migrateSmtpPasswordEncryption',
      error: auditErr instanceof Error ? auditErr : new Error(String(auditErr)),
    });
  }

  const successMsg =
    'Succès : le mot de passe SMTP a été chiffré au repos avec succès (AES-256-GCM).';
  logger.info(successMsg, { context: 'migrateSmtpPasswordEncryption' });

  return {
    migrated: true,
    message: successMsg,
    previousFormat: 'plaintext',
  };
}

// Exécution directe en ligne de commande
if (process.argv[1] && process.argv[1].endsWith('migrate-smtp-password-encryption.ts')) {
  migrateSmtpPasswordEncryption()
    .then(result => {
      console.log(`[PubliLoc Migration] ${result.message}`);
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
