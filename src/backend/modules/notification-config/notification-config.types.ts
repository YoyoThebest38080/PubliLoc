/**
 * =============================================================================
 * PubliLoc — Module Configuration Notifications (Types & DTOs)
 *
 * Conception, Architecture & Réalisation : LTechnologie & Conseil
 * Conformité : Table commune_config (Migration 007)
 * Paramètres gérés :
 * - notification_provider (ex: 'log')
 * - notification_config (JSONB souple pour paramètres de connexion)
 * =============================================================================
 */

/**
 * Entité brute lue depuis la table singleton `commune_config`
 */
export interface NotificationConfigEntity {
  id: number;
  notification_provider: string;
  notification_config: Record<string, unknown>;
  updated_at: Date;
  updated_by_user_id?: string | null;
}

/**
 * DTO retourné par l'API pour les clients et l'interface d'administration
 */
export interface NotificationConfigDto {
  provider: string;
  configuration: Record<string, unknown>;
  notificationProvider: string;
  notificationConfig: Record<string, unknown>;
  notification_provider: string;
  notification_config: Record<string, unknown>;
  supportedProviders: string[];
  updatedAt: string;
}

/**
 * Entrée de mise à jour (PATCH /api/notification-config)
 */
export interface UpdateNotificationConfigInput {
  provider?: string;
  configuration?: Record<string, unknown>;
  notification_provider?: string;
  notification_config?: Record<string, unknown>;
  notificationProvider?: string;
  notificationConfig?: Record<string, unknown>;
}

/**
 * Entrée pour le test d'envoi de notification (POST /api/notification-config/test)
 */
export interface TestNotificationInput {
  to?: string;
  subject?: string;
  text?: string;
}

/**
 * Convertit une entité base de données en DTO API complet
 */
export function mapEntityToNotificationConfigDto(
  entity: NotificationConfigEntity,
  supportedProviders: string[] = ['log', 'smtp'],
): NotificationConfigDto {
  const config =
    entity.notification_config &&
    typeof entity.notification_config === 'object' &&
    !Array.isArray(entity.notification_config)
      ? { ...entity.notification_config }
      : {};

  // Sécurité : Non-divulgation du mot de passe / secret en lecture
  const hasPassword = Boolean(config.password || config.pass);
  if ('password' in config) {
    delete config.password;
  }
  if ('pass' in config) {
    delete config.pass;
  }
  if (hasPassword) {
    config.hasPassword = true;
  }

  const provider = entity.notification_provider || 'log';

  return {
    provider,
    configuration: config,
    notificationProvider: provider,
    notificationConfig: config,
    notification_provider: provider,
    notification_config: config,
    supportedProviders,
    updatedAt:
      entity.updated_at instanceof Date
        ? entity.updated_at.toISOString()
        : String(entity.updated_at),
  };
}
