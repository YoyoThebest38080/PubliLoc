/**
 * =============================================================================
 * PubliLoc — Fabrique de Service de Notification (Notification Factory)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Instancie dynamiquement le fournisseur de notification adéquat selon
 * la configuration persistée en base dans la table `commune_config`.
 * =============================================================================
 */

import { INotificationSender } from './notification.interface';
import { logNotificationSender, LogNotificationSender } from './log.notification';
import { SmtpNotificationSender } from './smtp.notification';
import { decryptNotificationConfig } from '../../utils/encryption';
import { query } from '../../database/pool';
import { AppError } from '../../errors/app-error';
import { HttpStatus } from '../../errors/http-status';
import { logger } from '../../utils/logger';

export type SupportedNotificationProvider = 'log' | 'smtp';

/**
 * Instancie un fournisseur de notification spécifique selon son identifiant technique.
 * Lève une AppError explicite si le fournisseur n'est pas supporté.
 */
export function createNotificationSender(
  provider: string = 'log',
  config?: Record<string, unknown>,
): INotificationSender {
  const normalized = provider.trim().toLowerCase();

  switch (normalized) {
    case 'log':
      return new LogNotificationSender();

    case 'smtp': {
      const decryptedConfig = decryptNotificationConfig(config || {});
      return new SmtpNotificationSender(decryptedConfig);
    }

    default:
      throw new AppError(
        `Fournisseur de notification inconnu ou non supporté : "${provider}". Fournisseurs actuellement supportés : "log", "smtp".`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        'UNSUPPORTED_NOTIFICATION_PROVIDER',
      );
  }
}

/**
 * Récupère le fournisseur de notification actif.
 * Si aucun override n'est spécifié, lit la configuration depuis la base PostgreSQL (`commune_config`).
 * En cas d'indisponibilité temporaire de la base ou de valeur vide, utilise le repli par défaut 'log'.
 */
export async function getNotificationSender(
  providerOverride?: string,
  configOverride?: Record<string, unknown>,
): Promise<INotificationSender> {
  if (providerOverride && providerOverride.trim() !== '') {
    return createNotificationSender(providerOverride, configOverride);
  }

  try {
    const res = await query<{
      notification_provider: string | null;
      notification_config: Record<string, unknown> | null;
    }>(
      'SELECT notification_provider, notification_config FROM commune_config WHERE id = 1 LIMIT 1;',
    );

    const row = res.rows[0];
    const provider = row?.notification_provider || 'log';
    const config = row?.notification_config || {};

    return createNotificationSender(provider, config);
  } catch (err) {
    logger.warn('Impossible de lire la configuration de notification en base, repli sur "log"', {
      context: 'NotificationFactory.getNotificationSender',
      error: err instanceof Error ? err : new Error(String(err)),
    });
    return logNotificationSender;
  }
}
